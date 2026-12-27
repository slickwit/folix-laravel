<?php

namespace App\Services;

use App\Models\Client;
use App\Models\CounterSale;
use App\Models\CounterSaleItem;
use App\Models\CounterSalePayment;
use App\Models\InventoryMovement;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

final class CounterCheckoutService
{
    public const SLIP_TITLE = 'ORDER / ACKNOWLEDGMENT SLIP';

    public const EOPT_NOTICE = 'THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.';

    public const EOPT_SUB_NOTICE = 'Supplementary order / acknowledgment slip only. Not an official BIR Sales or Service Invoice.';

    /**
     * @var list<string>
     */
    public const STATUS_FILTERS = ['all', CounterSale::STATUS_COMPLETED, CounterSale::STATUS_VOIDED];

    /**
     * @var array<string, string>
     */
    public const METHOD_LABELS = [
        CounterSalePayment::METHOD_CASH => 'Cash',
        CounterSalePayment::METHOD_GCASH => 'GCash',
        CounterSalePayment::METHOD_CARD => 'Card',
        CounterSalePayment::METHOD_BANK_TRANSFER => 'Bank Transfer',
        CounterSalePayment::METHOD_HMO => 'HMO / Payer',
    ];

    public function __construct(
        private InventoryLedgerService $ledger,
        private DiscountCalculatorService $discounts,
        private ModuleAccessService $modules,
        private OrganizationContext $context,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function checkout(
        Organization $organization,
        array $data,
        User $actor,
        bool $allowNegativeStock = false,
    ): CounterSale {
        $rawKey = $data['idempotency_key'] ?? null;
        $idempotencyKey = is_string($rawKey) && trim($rawKey) !== '' ? trim($rawKey) : null;

        try {
            return $this->context->run($organization->id, function () use ($organization, $data, $actor, $allowNegativeStock, $idempotencyKey): CounterSale {
                return DB::transaction(function () use ($organization, $data, $actor, $allowNegativeStock, $idempotencyKey): CounterSale {
                    // Lock org row to serialize sequential slip numbers and idempotency checks.
                    $lockedOrg = Organization::query()->whereKey($organization->id)->lockForUpdate()->firstOrFail();

                    if ($idempotencyKey !== null) {
                        $existing = CounterSale::query()
                            ->where('idempotency_key', $idempotencyKey)
                            ->first();

                        if ($existing instanceof CounterSale) {
                            return $this->loadSaleRelations($existing);
                        }
                    }

                    $clientId = $this->cleanNullable($data['client_id'] ?? null);
                    if ($clientId !== null) {
                        $clientExists = Client::query()->whereKey($clientId)->exists();
                        if (! $clientExists) {
                            throw ValidationException::withMessages([
                                'client_id' => 'Selected client does not belong to this organization.',
                            ]);
                        }
                    }

                    $rawItems = $data['items'] ?? null;
                    if (! is_array($rawItems) || $rawItems === []) {
                        throw ValidationException::withMessages([
                            'items' => 'Add at least one item to complete checkout.',
                        ]);
                    }

                    $resolvedItems = [];
                    $seenServiceRecordIds = [];
                    $retailGrossCentavos = 0;
                    $serviceSettlementCentavos = 0;
                    /** @var array<string, Product> $productsById */
                    $productsById = [];
                    /** @var array<string, ServiceRecord> $recordsById */
                    $recordsById = [];

                    foreach ($rawItems as $index => $rawItem) {
                        if (! is_array($rawItem)) {
                            throw ValidationException::withMessages([
                                "items.{$index}" => 'Invalid cart item payload.',
                            ]);
                        }

                        $itemType = is_string($rawItem['item_type'] ?? null) ? $rawItem['item_type'] : '';

                        if ($itemType === CounterSaleItem::TYPE_PRODUCT) {
                            $productId = $this->cleanNullable($rawItem['product_id'] ?? null);
                            if ($productId === null) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.product_id" => 'Select a valid product.',
                                ]);
                            }

                            $product = Product::query()->whereKey($productId)->first();
                            if (! $product instanceof Product || ! $product->is_active) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.product_id" => 'This product is unavailable or inactive.',
                                ]);
                            }

                            $qty = (int) ($rawItem['quantity'] ?? 0);
                            if ($qty < 1) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.quantity" => 'Quantity must be at least 1.',
                                ]);
                            }

                            $unitPrice = max(0, $product->selling_price_centavos);
                            $lineTotal = $unitPrice * $qty;
                            $retailGrossCentavos += $lineTotal;
                            $productsById[$product->id] = $product;

                            $resolvedItems[] = [
                                'item_type' => CounterSaleItem::TYPE_PRODUCT,
                                'product_id' => $product->id,
                                'service_record_id' => null,
                                'description' => $product->name,
                                'sku_snapshot' => $product->sku,
                                'unit_snapshot' => $product->unit,
                                'quantity' => $qty,
                                'unit_price_centavos' => $unitPrice,
                                'unit_cost_centavos' => max(0, $product->cost_price_centavos),
                                'line_total_centavos' => $lineTotal,
                            ];
                        } elseif ($itemType === CounterSaleItem::TYPE_CUSTOM) {
                            $description = $this->cleanNullable($rawItem['description'] ?? null);
                            if ($description === null) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.description" => 'Enter a description for the custom item.',
                                ]);
                            }

                            $qty = (int) ($rawItem['quantity'] ?? 1);
                            if ($qty < 1) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.quantity" => 'Quantity must be at least 1.',
                                ]);
                            }

                            $unitPrice = (int) ($rawItem['unit_price_centavos'] ?? -1);
                            if ($unitPrice < 0) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.unit_price_centavos" => 'Unit price cannot be negative.',
                                ]);
                            }

                            $lineTotal = $unitPrice * $qty;
                            $retailGrossCentavos += $lineTotal;

                            $resolvedItems[] = [
                                'item_type' => CounterSaleItem::TYPE_CUSTOM,
                                'product_id' => null,
                                'service_record_id' => null,
                                'description' => mb_substr($description, 0, 255),
                                'sku_snapshot' => null,
                                'unit_snapshot' => 'item',
                                'quantity' => $qty,
                                'unit_price_centavos' => $unitPrice,
                                'unit_cost_centavos' => 0,
                                'line_total_centavos' => $lineTotal,
                            ];
                        } elseif ($itemType === CounterSaleItem::TYPE_SERVICE_RECORD) {
                            $serviceRecordId = $this->cleanNullable($rawItem['service_record_id'] ?? null);
                            if ($serviceRecordId === null) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.service_record_id" => 'Select a valid visit/service record.',
                                ]);
                            }

                            if (in_array($serviceRecordId, $seenServiceRecordIds, true)) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.service_record_id" => 'This visit is already in the cart.',
                                ]);
                            }
                            $seenServiceRecordIds[] = $serviceRecordId;

                            $record = ServiceRecord::query()
                                ->withSum(
                                    ['payments as confirmed_paid_minor' => static fn (Builder $q) => $q->where('status', Payment::STATUS_CONFIRMED)],
                                    'amount_minor',
                                )
                                ->find($serviceRecordId);

                            if (! $record instanceof ServiceRecord) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.service_record_id" => 'This visit/service record does not belong to this organization.',
                                ]);
                            }

                            if ($clientId !== null && $record->client_id !== $clientId) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.service_record_id" => 'All settled visits in one slip must belong to the same client.',
                                ]);
                            }

                            $clientId ??= $record->client_id;

                            $billed = max(0, (int) ($record->billed_amount_minor ?? 0));
                            $confirmed = max(0, (int) ($record->getAttribute('confirmed_paid_minor') ?? 0));
                            $remaining = max(0, $billed - $confirmed);

                            if ($remaining <= 0) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.service_record_id" => "'{$record->title}' has no remaining unpaid balance.",
                                ]);
                            }

                            $requested = isset($rawItem['settlement_centavos']) && is_numeric($rawItem['settlement_centavos'])
                                ? (int) $rawItem['settlement_centavos']
                                : $remaining;

                            if ($requested <= 0) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.settlement_centavos" => 'Settlement amount must be greater than zero.',
                                ]);
                            }

                            if ($requested > $remaining) {
                                throw ValidationException::withMessages([
                                    "items.{$index}.settlement_centavos" => "Settlement exceeds the remaining balance for '{$record->title}'.",
                                ]);
                            }

                            $serviceSettlementCentavos += $requested;
                            $recordsById[$record->id] = $record;

                            $resolvedItems[] = [
                                'item_type' => CounterSaleItem::TYPE_SERVICE_RECORD,
                                'product_id' => null,
                                'service_record_id' => $record->id,
                                'description' => mb_substr($record->title, 0, 255),
                                'sku_snapshot' => null,
                                'unit_snapshot' => 'visit',
                                'quantity' => 1,
                                'unit_price_centavos' => $requested,
                                'unit_cost_centavos' => 0,
                                'line_total_centavos' => $requested,
                            ];
                        } else {
                            throw ValidationException::withMessages([
                                "items.{$index}.item_type" => 'Unknown cart item type.',
                            ]);
                        }
                    }

                    // Apply PH SC/PWD + VAT or promo discounts ONLY to retail/custom subtotal.
                    // Service records are already discounted when saved, preventing double-discounting.
                    $discountType = is_string($data['discount_type'] ?? null) ? $data['discount_type'] : DiscountCalculatorService::TYPE_NONE;
                    $discountValue = isset($data['discount_value']) && is_numeric($data['discount_value'])
                        ? (float) $data['discount_value']
                        : null;
                    $oscaPwdId = $this->cleanNullable($data['osca_pwd_id'] ?? null);
                    $isVatRegistered = (bool) $lockedOrg->is_vat_registered;

                    try {
                        $calc = $this->discounts->calculate(
                            $retailGrossCentavos,
                            $discountType,
                            $discountValue,
                            $isVatRegistered,
                            $oscaPwdId,
                            null,
                        );
                    } catch (InvalidArgumentException $exception) {
                        throw ValidationException::withMessages([
                            'discount_value' => $exception->getMessage(),
                        ]);
                    }

                    $retailVatExempt = $calc['vat_exempt_amount_minor'];
                    $retailDiscount = $calc['discount_amount_minor'];
                    $retailNet = $calc['net_amount_minor'];
                    $grandTotal = $retailNet + $serviceSettlementCentavos;

                    // Validate split payments.
                    $rawPayments = $data['payments'] ?? null;
                    if (! is_array($rawPayments) || $rawPayments === []) {
                        throw ValidationException::withMessages([
                            'payments' => 'Add at least one payment method.',
                        ]);
                    }

                    $hmoAllowed = $this->modules->isActive($lockedOrg, ModuleAccessService::MODULE_THIRD_PARTY_PAYERS);
                    $remainingDue = $grandTotal;
                    $totalApplied = 0;
                    $totalChange = 0;
                    $resolvedPayments = [];

                    foreach ($rawPayments as $index => $rawPayment) {
                        if (! is_array($rawPayment)) {
                            throw ValidationException::withMessages([
                                "payments.{$index}" => 'Invalid payment entry.',
                            ]);
                        }

                        $method = is_string($rawPayment['method'] ?? null) ? $rawPayment['method'] : '';
                        if (! in_array($method, CounterSalePayment::METHODS, true)) {
                            throw ValidationException::withMessages([
                                "payments.{$index}.method" => 'Unsupported payment method.',
                            ]);
                        }

                        if ($method === CounterSalePayment::METHOD_HMO && ! $hmoAllowed) {
                            throw ValidationException::withMessages([
                                "payments.{$index}.method" => 'HMO / Third-Party Payers is currently disabled.',
                            ]);
                        }

                        $amount = (int) ($rawPayment['amount_centavos'] ?? 0);
                        if ($grandTotal > 0 && $amount <= 0) {
                            throw ValidationException::withMessages([
                                "payments.{$index}.amount_centavos" => 'Payment amount must be greater than zero.',
                            ]);
                        }

                        if ($amount < 0) {
                            throw ValidationException::withMessages([
                                "payments.{$index}.amount_centavos" => 'Payment amount cannot be negative.',
                            ]);
                        }

                        if ($amount > $remainingDue) {
                            throw ValidationException::withMessages([
                                "payments.{$index}.amount_centavos" => 'Applied payment amount exceeds the remaining balance due.',
                            ]);
                        }

                        if ($method === CounterSalePayment::METHOD_CASH) {
                            $tendered = isset($rawPayment['tendered_centavos']) && is_numeric($rawPayment['tendered_centavos'])
                                ? (int) $rawPayment['tendered_centavos']
                                : $amount;

                            if ($tendered < $amount) {
                                throw ValidationException::withMessages([
                                    "payments.{$index}.tendered_centavos" => 'Cash tendered cannot be less than the applied amount.',
                                ]);
                            }

                            $change = $tendered - $amount;
                        } else {
                            $tendered = $amount;
                            $change = 0;
                        }

                        $remainingDue -= $amount;
                        $totalApplied += $amount;
                        $totalChange += $change;

                        $resolvedPayments[] = [
                            'method' => $method,
                            'amount_centavos' => $amount,
                            'tendered_centavos' => $tendered,
                            'change_centavos' => $change,
                            'reference_no' => $this->cleanNullable($rawPayment['reference_no'] ?? null),
                        ];
                    }

                    if ($totalApplied !== $grandTotal) {
                        throw ValidationException::withMessages([
                            'payments' => 'Total payments must match the grand total exactly.',
                        ]);
                    }

                    $completedAt = now();
                    $slipNumber = $this->nextSlipNumber($lockedOrg, $completedAt);

                    $sale = CounterSale::query()->create([
                        'client_id' => $clientId,
                        'user_id' => $actor->id,
                        'idempotency_key' => $idempotencyKey,
                        'slip_number' => $slipNumber,
                        'status' => CounterSale::STATUS_COMPLETED,
                        'retail_gross_centavos' => $retailGrossCentavos,
                        'retail_vat_exempt_centavos' => $retailVatExempt,
                        'retail_discount_centavos' => $retailDiscount,
                        'retail_net_centavos' => $retailNet,
                        'service_settlement_centavos' => $serviceSettlementCentavos,
                        'grand_total_centavos' => $grandTotal,
                        'total_paid_centavos' => $totalApplied,
                        'change_centavos' => $totalChange,
                        'discount_type' => $calc['discount_type'],
                        'discount_value' => $calc['discount_value'],
                        'osca_pwd_id' => $calc['discount_id_number'],
                        'tax_status_snapshot' => $isVatRegistered ? CounterSale::TAX_VAT : CounterSale::TAX_NON_VAT,
                        'notes' => $this->cleanNullable($data['notes'] ?? null),
                        'completed_at' => $completedAt,
                    ]);

                    $createdItems = [];
                    foreach ($resolvedItems as $itemAttrs) {
                        $createdItems[] = CounterSaleItem::query()->create([
                            'counter_sale_id' => $sale->id,
                            ...$itemAttrs,
                        ]);
                    }

                    foreach ($resolvedPayments as $paymentAttrs) {
                        CounterSalePayment::query()->create([
                            'counter_sale_id' => $sale->id,
                            ...$paymentAttrs,
                        ]);
                    }

                    // Deduct tracked inventory atomically.
                    foreach ($createdItems as $createdItem) {
                        if ($createdItem->item_type !== CounterSaleItem::TYPE_PRODUCT || $createdItem->product_id === null) {
                            continue;
                        }

                        $product = $productsById[$createdItem->product_id] ?? null;
                        if (! $product instanceof Product || ! $product->track_inventory) {
                            continue;
                        }

                        $this->ledger->recordMovement(
                            $product,
                            InventoryMovement::TYPE_SALE,
                            -$createdItem->quantity,
                            $actor,
                            [
                                'reference_type' => 'counter_sale',
                                'reference_id' => $sale->id,
                                'idempotency_key' => "sale:{$sale->id}:{$createdItem->id}",
                                'notes' => "Counter Checkout {$sale->slip_number}",
                            ],
                            allowNegative: $allowNegativeStock,
                        );
                    }

                    // Create linked confirmed Payments for settled service records.
                    $primaryPayment = $this->pickPrimaryPayment($resolvedPayments);
                    $primaryMethod = $primaryPayment['method'];
                    $primaryRef = $primaryPayment['reference_no'];
                    $payerType = $primaryMethod === CounterSalePayment::METHOD_HMO
                        ? Payment::PAYER_THIRD_PARTY
                        : Payment::PAYER_CLIENT;
                    $payerName = $payerType === Payment::PAYER_THIRD_PARTY
                        ? ($primaryRef ?? 'HMO')
                        : null;
                    $currency = $lockedOrg->default_currency ?? 'PHP';

                    foreach ($createdItems as $createdItem) {
                        if ($createdItem->item_type !== CounterSaleItem::TYPE_SERVICE_RECORD || $createdItem->service_record_id === null) {
                            continue;
                        }

                        $record = $recordsById[$createdItem->service_record_id];

                        Payment::query()->create([
                            'client_id' => $record->client_id,
                            'service_record_id' => $record->id,
                            'counter_sale_id' => $sale->id,
                            'amount_minor' => $createdItem->line_total_centavos,
                            'currency' => $currency,
                            'method' => $primaryMethod,
                            'payer_type' => $payerType,
                            'payer_name' => $payerName,
                            'status' => Payment::STATUS_CONFIRMED,
                            'provider_reference' => $primaryRef,
                            'paid_at' => $completedAt,
                            'metadata' => [
                                'counter_sale_slip' => $sale->slip_number,
                                'split_payment' => count($resolvedPayments) > 1,
                            ],
                        ]);
                    }

                    AuditLog::record(
                        'counter_checkout',
                        'sale_completed',
                        "Completed counter slip {$sale->slip_number}.",
                        $sale,
                        [
                            'counter_sale_id' => $sale->id,
                            'slip_number' => $sale->slip_number,
                            'grand_total_centavos' => $sale->grand_total_centavos,
                            'item_count' => count($createdItems),
                            'payment_count' => count($resolvedPayments),
                        ],
                        causer: $actor,
                    );

                    return $this->loadSaleRelations($sale);
                });
            });
        } catch (UniqueConstraintViolationException $exception) {
            if ($idempotencyKey !== null) {
                $existing = $this->context->run(
                    $organization->id,
                    fn (): ?CounterSale => CounterSale::query()
                        ->where('idempotency_key', $idempotencyKey)
                        ->first(),
                );

                if ($existing instanceof CounterSale) {
                    return $this->loadSaleRelations($existing);
                }
            }

            throw $exception;
        }
    }

    public function void(CounterSale $sale, string $reason, User $actor): CounterSale
    {
        $cleanReason = trim($reason);
        if ($cleanReason === '') {
            throw ValidationException::withMessages([
                'reason' => 'Please enter a reason for voiding this slip.',
            ]);
        }

        $cleanReason = mb_substr($cleanReason, 0, 500);

        return $this->context->run($sale->organization_id, function () use ($sale, $cleanReason, $actor): CounterSale {
            return DB::transaction(function () use ($sale, $cleanReason, $actor): CounterSale {
                $locked = CounterSale::query()->whereKey($sale->id)->lockForUpdate()->firstOrFail();

                if ($locked->status === CounterSale::STATUS_VOIDED) {
                    throw ValidationException::withMessages([
                        'sale' => 'This slip has already been voided.',
                    ]);
                }

                $locked->forceFill([
                    'status' => CounterSale::STATUS_VOIDED,
                    'voided_at' => now(),
                    'voided_by' => $actor->id,
                    'void_reason' => $cleanReason,
                ])->save();

                $items = $locked->items()->with('product')->get();
                foreach ($items as $item) {
                    if ($item->item_type !== CounterSaleItem::TYPE_PRODUCT || $item->product === null || ! $item->product->track_inventory) {
                        continue;
                    }

                    $this->ledger->recordMovement(
                        $item->product,
                        InventoryMovement::TYPE_VOID_RESTOCK,
                        $item->quantity,
                        $actor,
                        [
                            'reference_type' => 'counter_sale_void',
                            'reference_id' => $locked->id,
                            'idempotency_key' => "void:{$locked->id}:{$item->id}",
                            'notes' => "Void {$locked->slip_number}: {$cleanReason}",
                        ],
                        allowNegative: true,
                    );
                }

                $linkedPayments = Payment::query()
                    ->where('counter_sale_id', $locked->id)
                    ->where('status', '!=', Payment::STATUS_VOIDED)
                    ->get();

                foreach ($linkedPayments as $linkedPayment) {
                    $linkedPayment->voidEntry($actor, "Void {$locked->slip_number}: {$cleanReason}");
                }

                AuditLog::record(
                    'counter_checkout',
                    'sale_voided',
                    "Voided counter slip {$locked->slip_number}.",
                    $locked,
                    [
                        'counter_sale_id' => $locked->id,
                        'slip_number' => $locked->slip_number,
                        'void_reason' => $cleanReason,
                    ],
                    causer: $actor,
                );

                return $this->loadSaleRelations($locked);
            });
        });
    }

    /**
     * @param  array{search: string, status: string}  $filters
     * @return LengthAwarePaginator<int, CounterSale>
     */
    public function recentSlips(array $filters, int $perPage): LengthAwarePaginator
    {
        $query = CounterSale::query()
            ->with(['items', 'payments', 'client:id,display_name,phone', 'cashier:id,name', 'voidedBy:id,name']);

        if ($filters['status'] !== 'all') {
            $query->where('status', $filters['status']);
        }

        if ($filters['search'] !== '') {
            $like = '%'.addcslashes($filters['search'], '%_\\').'%';
            $query->where(static function (Builder $sub) use ($like): void {
                $sub->where('slip_number', 'ilike', $like)
                    ->orWhere('notes', 'ilike', $like)
                    ->orWhereHas('client', static fn (Builder $c) => $c->where('display_name', 'ilike', $like));
            });
        }

        return $query
            ->orderByDesc('completed_at')
            ->orderByDesc('id')
            ->paginate($perPage)
            ->withQueryString();
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function searchClientsWithUnpaidRecords(Organization $organization, string $query): array
    {
        $trimmed = trim($query);
        $clientQuery = Client::query()->whereNull('archived_at');

        if ($trimmed !== '') {
            $like = '%'.addcslashes($trimmed, '%_\\').'%';
            $clientQuery->where(static function (Builder $sub) use ($like): void {
                $sub->where('display_name', 'ilike', $like)
                    ->orWhere('phone', 'ilike', $like)
                    ->orWhere('email', 'ilike', $like);
            });
        }

        $clients = $clientQuery
            ->with(['serviceRecords' => static function ($sub): void {
                $sub->select(['id', 'client_id', 'title', 'billed_amount_minor', 'occurred_at'])
                    ->where('billed_amount_minor', '>', 0)
                    ->withSum(
                        ['payments as confirmed_paid_minor' => static fn (Builder $p) => $p->where('status', Payment::STATUS_CONFIRMED)],
                        'amount_minor',
                    )
                    ->orderByDesc('occurred_at')
                    ->limit(30);
            }])
            ->orderBy('display_name')
            ->orderBy('id')
            ->limit(15)
            ->get(['id', 'display_name', 'phone']);

        $result = $clients
            ->map(static function (Client $client): array {
                $unpaid = [];
                foreach ($client->serviceRecords as $record) {
                    $billed = max(0, (int) ($record->billed_amount_minor ?? 0));
                    $paid = max(0, (int) ($record->getAttribute('confirmed_paid_minor') ?? 0));
                    $balance = max(0, $billed - $paid);
                    if ($balance <= 0) {
                        continue;
                    }

                    $unpaid[] = [
                        'id' => $record->id,
                        'title' => $record->title,
                        'occurredAt' => $record->occurred_at->toIso8601String(),
                        'billedAmountCentavos' => $billed,
                        'confirmedPaidCentavos' => $paid,
                        'balanceDueCentavos' => $balance,
                    ];
                }

                return [
                    'id' => $client->id,
                    'displayName' => $client->display_name,
                    'phone' => $client->phone,
                    'unpaidServiceRecords' => $unpaid,
                ];
            })
            ->values()
            ->all();

        return array_values($result);
    }

    /**
     * @return array<string, mixed>
     */
    public function serializeSale(CounterSale $sale, Organization $organization): array
    {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';

        return [
            'id' => $sale->id,
            'slipNumber' => $sale->slip_number,
            'status' => $sale->status,
            'slipTitle' => self::SLIP_TITLE,
            'eoptNotice' => self::EOPT_NOTICE,
            'eoptSubNotice' => self::EOPT_SUB_NOTICE,
            'currency' => $currency,
            'timezone' => $timezone,
            'completedAt' => $sale->completed_at->toIso8601String(),
            'completedAtFormatted' => $sale->completed_at->setTimezone($timezone)->format('M j, Y, g:i A'),
            'voidedAt' => $sale->voided_at?->toIso8601String(),
            'voidedAtFormatted' => $sale->voided_at?->setTimezone($timezone)->format('M j, Y, g:i A'),
            'voidedByName' => $sale->voidedBy?->name,
            'voidReason' => $sale->void_reason,
            'cashierName' => $sale->cashier->name ?? 'Staff',
            'client' => $sale->client !== null ? [
                'id' => $sale->client->id,
                'displayName' => $sale->client->display_name,
                'phone' => $sale->client->phone,
            ] : null,
            'retailGrossCentavos' => $sale->retail_gross_centavos,
            'retailVatExemptCentavos' => $sale->retail_vat_exempt_centavos,
            'retailDiscountCentavos' => $sale->retail_discount_centavos,
            'retailNetCentavos' => $sale->retail_net_centavos,
            'serviceSettlementCentavos' => $sale->service_settlement_centavos,
            'grandTotalCentavos' => $sale->grand_total_centavos,
            'totalPaidCentavos' => $sale->total_paid_centavos,
            'changeCentavos' => $sale->change_centavos,
            'discountType' => $sale->discount_type,
            'discountValue' => $sale->discount_value,
            'discountLabel' => DiscountCalculatorService::badgeLabel(
                $sale->discount_type,
                $sale->discount_value,
                $sale->retail_discount_centavos,
                $currency,
            ),
            'oscaPwdId' => $sale->osca_pwd_id,
            'taxStatusSnapshot' => $sale->tax_status_snapshot,
            'notes' => $sale->notes,
            'items' => $sale->items
                ->map(static fn (CounterSaleItem $item): array => [
                    'id' => $item->id,
                    'itemType' => $item->item_type,
                    'productId' => $item->product_id,
                    'serviceRecordId' => $item->service_record_id,
                    'description' => $item->description,
                    'skuSnapshot' => $item->sku_snapshot,
                    'unitSnapshot' => $item->unit_snapshot,
                    'quantity' => $item->quantity,
                    'unitPriceCentavos' => $item->unit_price_centavos,
                    'lineTotalCentavos' => $item->line_total_centavos,
                ])
                ->values()
                ->all(),
            'payments' => $sale->payments
                ->map(static fn (CounterSalePayment $payment): array => [
                    'id' => $payment->id,
                    'method' => $payment->method,
                    'methodLabel' => self::METHOD_LABELS[$payment->method] ?? ucfirst(str_replace('_', ' ', $payment->method)),
                    'amountCentavos' => $payment->amount_centavos,
                    'tenderedCentavos' => $payment->tendered_centavos,
                    'changeCentavos' => $payment->change_centavos,
                    'referenceNo' => $payment->reference_no,
                ])
                ->values()
                ->all(),
            'organization' => $this->organizationBranding($organization),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function organizationBranding(Organization $organization): array
    {
        $organization->loadMissing('media');

        return [
            'name' => $organization->name,
            'slogan' => $organization->slogan,
            'contactEmail' => $organization->contact_email,
            'address' => $organization->resolvedAddress(),
            'phone' => $organization->resolvedPhone(),
            'logoUrl' => $organization->logoUrl(),
            'displaySettings' => $organization->resolvedDisplaySettings(),
            'isVatRegistered' => (bool) $organization->is_vat_registered,
            'labels' => WorkspaceOrganization::labelsFor($organization),
        ];
    }

    private function loadSaleRelations(CounterSale $sale): CounterSale
    {
        return $sale->load(['items', 'payments', 'client:id,display_name,phone', 'cashier:id,name', 'voidedBy:id,name']);
    }

    private function nextSlipNumber(Organization $organization, \DateTimeInterface $completedAt): string
    {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $dateKey = CarbonImmutable::instance($completedAt)->setTimezone($timezone)->format('Ymd');
        $prefix = "SLIP-{$dateKey}-";

        $latest = CounterSale::query()
            ->where('slip_number', 'like', $prefix.'%')
            ->orderByDesc('slip_number')
            ->value('slip_number');

        $nextSeq = 1;
        if (is_string($latest) && str_starts_with($latest, $prefix)) {
            $suffix = substr($latest, strlen($prefix));
            if (is_numeric($suffix)) {
                $nextSeq = ((int) $suffix) + 1;
            }
        }

        return $prefix.str_pad((string) $nextSeq, 4, '0', STR_PAD_LEFT);
    }

    /**
     * @param  list<array{method: string, amount_centavos: int, tendered_centavos: int, change_centavos: int, reference_no: ?string}>  $payments
     * @return array{method: string, amount_centavos: int, tendered_centavos: int, change_centavos: int, reference_no: ?string}
     */
    private function pickPrimaryPayment(array $payments): array
    {
        $primary = $payments[0];
        foreach ($payments as $payment) {
            if ($payment['amount_centavos'] > $primary['amount_centavos']) {
                $primary = $payment;
            }
        }

        return $primary;
    }

    private function cleanNullable(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }
}
