<?php

namespace Database\Seeders;

use App\Models\Client;
use App\Models\CounterSale;
use App\Models\InventoryMovement;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Services\CounterCheckoutService;
use App\Services\DiscountCalculatorService;
use App\Services\InventoryLedgerService;
use App\Services\ModuleAccessService;
use App\Services\ProductService;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Seeder;

/**
 * Idempotent retail inventory & counter checkout demo seeder strictly scoped to test@example.com's organization.
 */
class DemoRetailCheckoutSeeder extends Seeder
{
    public const TARGET_EMAIL = 'test@example.com';

    private const TIMEZONE = 'Asia/Manila';

    public function __construct(
        private OrganizationContext $context,
        private ModuleAccessService $modules,
        private ProductService $products,
        private InventoryLedgerService $ledger,
        private CounterCheckoutService $checkout,
        private DiscountCalculatorService $discounts,
    ) {}

    public function run(): void
    {
        $owner = User::query()->where('email', self::TARGET_EMAIL)->first();

        if (! $owner instanceof User) {
            $this->command?->warn('DemoRetailCheckoutSeeder skipped: test@example.com was not found.');

            return;
        }

        $organization = $owner->organizations()
            ->orderByPivot('created_at')
            ->first();

        if (! $organization instanceof Organization) {
            $this->command?->warn('DemoRetailCheckoutSeeder skipped: test@example.com has no organization.');

            return;
        }

        $staff = $organization->users()->where('email', 'frontdesk@example.com')->first() ?? $owner;
        $entitlementActor = User::query()->where('is_super_admin', true)->first() ?? $owner;

        $this->ensureModulesEnabled($organization, $owner, $entitlementActor);
        $organization->refresh();

        $this->context->run($organization->id, function () use ($organization, $owner, $staff): void {
            $productMap = $this->seedProducts($organization, $owner);
            $this->seedMovements($productMap, $owner);
            $this->seedCounterSales($organization, $productMap, $owner, $staff);
        });
    }

    private function ensureModulesEnabled(Organization $organization, User $owner, User $entitlementActor): void
    {
        $requiredAddons = [
            ModuleAccessService::MODULE_RETAIL_INVENTORY,
            ModuleAccessService::MODULE_COUNTER_CHECKOUT,
            ModuleAccessService::MODULE_DESKTOP_TERMINAL,
        ];

        $currentAddons = $this->modules->entitledAddonKeys($organization);
        $mergedAddons = array_values(array_unique(array_merge($currentAddons, $requiredAddons)));

        if (count($mergedAddons) !== count($currentAddons)) {
            $this->modules->updateEntitlements($organization, $mergedAddons, $entitlementActor);
            $organization->refresh();
        }

        if (! $this->modules->isEnabledRaw($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY)) {
            $this->modules->toggleForOrganization($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY, true, $owner);
            $organization->refresh();
        }

        if (! $this->modules->isEnabledRaw($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT)) {
            $this->modules->toggleForOrganization($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT, true, $owner);
            $organization->refresh();
        }
    }

    /**
     * @return array<string, Product>
     */
    private function seedProducts(Organization $organization, User $owner): array
    {
        $specs = [
            [
                'sku' => 'NDC-001',
                'barcode' => '4806500100011',
                'name' => 'Orthodontic Relief Wax (Pack of 5)',
                'category' => 'Orthodontics',
                'unit' => 'pack',
                'cost_price_centavos' => 6500,
                'selling_price_centavos' => 15000,
                'track_inventory' => true,
                'low_stock_threshold' => 5,
                'opening_stock' => 18,
                'notes' => 'Scent-free orthodontic bracket relief wax.',
            ],
            [
                'sku' => 'NDC-002',
                'barcode' => '4806500100028',
                'name' => 'Soft-Bristle Post-Op Toothbrush',
                'category' => 'Post-Op Care',
                'unit' => 'pcs',
                'cost_price_centavos' => 5500,
                'selling_price_centavos' => 14000,
                'track_inventory' => true,
                'low_stock_threshold' => 5,
                'opening_stock' => 24,
                'notes' => 'Ultra-soft bristles recommended after extractions and scaling.',
            ],
            [
                'sku' => 'NDC-003',
                'barcode' => '4806500100035',
                'name' => 'Chlorhexidine Mouthwash 250ml',
                'category' => 'Post-Op Care',
                'unit' => 'bottle',
                'cost_price_centavos' => 18000,
                'selling_price_centavos' => 38000,
                'track_inventory' => true,
                'low_stock_threshold' => 5,
                'opening_stock' => 16,
                'notes' => 'Antiseptic rinse for post-procedure gum recovery.',
            ],
            [
                'sku' => 'NDC-004',
                'barcode' => '4806500100042',
                'name' => 'Fluoride Desensitizing Toothpaste 100g',
                'category' => 'Oral Care',
                'unit' => 'tube',
                'cost_price_centavos' => 13500,
                'selling_price_centavos' => 29000,
                'track_inventory' => true,
                'low_stock_threshold' => 5,
                'opening_stock' => 15,
                'notes' => 'Potassium nitrate + fluoride formula for sensitive teeth.',
            ],
            [
                'sku' => 'NDC-005',
                'barcode' => '4806500100059',
                'name' => 'Vented Retainer Storage Case',
                'category' => 'Orthodontics',
                'unit' => 'pcs',
                'cost_price_centavos' => 4500,
                'selling_price_centavos' => 12000,
                'track_inventory' => true,
                'low_stock_threshold' => 5,
                'opening_stock' => 20,
                'notes' => 'Durable snap-lock vented case for retainers or aligners.',
            ],
            [
                'sku' => 'NDC-006',
                'barcode' => '4806500100066',
                'name' => 'Interdental Brush Pack (0.6mm)',
                'category' => 'Oral Care',
                'unit' => 'pack',
                'cost_price_centavos' => 8500,
                'selling_price_centavos' => 19500,
                'track_inventory' => true,
                'low_stock_threshold' => 5,
                'opening_stock' => 4,
                'notes' => 'Low-stock demo item — ideal for testing restock alerts.',
            ],
            [
                'sku' => 'NDC-007',
                'barcode' => '4806500100073',
                'name' => 'Sensitivity Relief Gel 15ml',
                'category' => 'Post-Op Care',
                'unit' => 'tube',
                'cost_price_centavos' => 16000,
                'selling_price_centavos' => 35000,
                'track_inventory' => true,
                'low_stock_threshold' => 5,
                'opening_stock' => 3,
                'notes' => 'Low-stock demo item — used for chairside & home sensitivity care.',
            ],
            [
                'sku' => 'NDC-008',
                'barcode' => '4806500100080',
                'name' => 'Travel Dental Floss Pick Box (50s)',
                'category' => 'Oral Care',
                'unit' => 'box',
                'cost_price_centavos' => 4000,
                'selling_price_centavos' => 9500,
                'track_inventory' => true,
                'low_stock_threshold' => 5,
                'opening_stock' => 1,
                'notes' => 'Out-of-stock demo item after Slip 1 sale.',
            ],
            [
                'sku' => 'NDC-009',
                'barcode' => '4806500100097',
                'name' => 'Clinic Eco Gift Pouch',
                'category' => 'Supplies',
                'unit' => 'pcs',
                'cost_price_centavos' => 1500,
                'selling_price_centavos' => 3500,
                'track_inventory' => false,
                'low_stock_threshold' => 0,
                'opening_stock' => 0,
                'notes' => 'Untracked supply item for demoing non-inventory checkout lines.',
            ],
        ];

        $map = [];
        foreach ($specs as $spec) {
            $existing = Product::withTrashed()->where('sku', $spec['sku'])->first();
            if ($existing instanceof Product) {
                $map[$spec['sku']] = $existing;

                continue;
            }

            $created = $this->at($this->daysAgo(6, 9, 0), fn (): Product => $this->products->create($organization, $spec, $owner));
            $map[$spec['sku']] = $created;
        }

        return $map;
    }

    /**
     * @param  array<string, Product>  $productMap
     */
    private function seedMovements(array $productMap, User $owner): void
    {
        $entries = [
            [
                'sku' => 'NDC-001',
                'key' => 'demo:retail:mov:ndc001-restock',
                'type' => InventoryMovement::TYPE_STOCK_IN,
                'delta' => 10,
                'unit_cost_centavos' => 6500,
                'notes' => 'Supplier restock — Davao Dental Supply DR #4418',
                'when' => $this->daysAgo(5, 11, 0),
            ],
            [
                'sku' => 'NDC-003',
                'key' => 'demo:retail:mov:ndc003-damage',
                'type' => InventoryMovement::TYPE_DAMAGE_SHRINKAGE,
                'delta' => -1,
                'unit_cost_centavos' => null,
                'notes' => 'Broken cap seal during shelf restock',
                'when' => $this->daysAgo(4, 15, 30),
            ],
            [
                'sku' => 'NDC-005',
                'key' => 'demo:retail:mov:ndc005-count',
                'type' => InventoryMovement::TYPE_ADJUSTMENT,
                'delta' => 2,
                'unit_cost_centavos' => null,
                'notes' => 'Cycle count found 2 extra cases in rear cabinet',
                'when' => $this->daysAgo(3, 16, 0),
            ],
            [
                'sku' => 'NDC-007',
                'key' => 'demo:retail:mov:ndc007-sample',
                'type' => InventoryMovement::TYPE_ADJUSTMENT,
                'delta' => -1,
                'unit_cost_centavos' => null,
                'notes' => 'Used as chairside sensitivity sample',
                'when' => $this->daysAgo(3, 16, 30),
            ],
        ];

        foreach ($entries as $entry) {
            $product = $productMap[$entry['sku']] ?? null;
            if (! $product instanceof Product) {
                continue;
            }

            if (InventoryMovement::query()->where('idempotency_key', $entry['key'])->exists()) {
                continue;
            }

            $this->at($entry['when'], fn (): InventoryMovement => $this->ledger->recordMovement(
                $product,
                $entry['type'],
                $entry['delta'],
                $owner,
                [
                    'idempotency_key' => $entry['key'],
                    'unit_cost_centavos' => $entry['unit_cost_centavos'],
                    'notes' => $entry['notes'],
                    'occurred_at' => $entry['when'],
                ],
            ));
        }
    }

    /**
     * @param  array<string, Product>  $productMap
     */
    private function seedCounterSales(
        Organization $organization,
        array $productMap,
        User $owner,
        User $staff,
    ): void {
        // Slip 1: Walk-in retail Cash sale with change
        $this->at($this->daysAgo(2, 10, 15), function () use ($organization, $productMap, $staff): void {
            if (CounterSale::query()->where('idempotency_key', 'demo:retail:slip-1-walkin-cash')->exists()) {
                return;
            }

            $items = [
                ['item_type' => 'product', 'product_id' => $productMap['NDC-001']->id, 'quantity' => 2],
                ['item_type' => 'product', 'product_id' => $productMap['NDC-002']->id, 'quantity' => 2],
                ['item_type' => 'product', 'product_id' => $productMap['NDC-003']->id, 'quantity' => 1],
                ['item_type' => 'product', 'product_id' => $productMap['NDC-008']->id, 'quantity' => 1],
            ];
            $total = 105500; // ₱1,055.00

            $this->checkout->checkout(
                $organization,
                [
                    'idempotency_key' => 'demo:retail:slip-1-walkin-cash',
                    'notes' => 'Walk-in retail purchase',
                    'items' => $items,
                    'payments' => [
                        [
                            'method' => 'cash',
                            'amount_centavos' => $total,
                            'tendered_centavos' => 150000, // ₱1,500.00 -> ₱445.00 change
                        ],
                    ],
                ],
                $staff,
            );
        });

        // Slip 2: Senior Citizen retail sale paid via GCash
        $this->at($this->daysAgo(1, 14, 30), function () use ($organization, $productMap, $owner): void {
            if (CounterSale::query()->where('idempotency_key', 'demo:retail:slip-2-sc-gcash')->exists()) {
                return;
            }

            $gross = 115500; // 1× NDC-003 (380) + 2× NDC-004 (580) + 1× NDC-006 (195)
            $calc = $this->discounts->calculate(
                $gross,
                DiscountCalculatorService::TYPE_SENIOR_CITIZEN,
                null,
                (bool) $organization->is_vat_registered,
                'OSCA-DVO-20419',
            );

            $this->checkout->checkout(
                $organization,
                [
                    'idempotency_key' => 'demo:retail:slip-2-sc-gcash',
                    'discount_type' => DiscountCalculatorService::TYPE_SENIOR_CITIZEN,
                    'osca_pwd_id' => 'OSCA-DVO-20419',
                    'notes' => 'Senior citizen retail discount demo',
                    'items' => [
                        ['item_type' => 'product', 'product_id' => $productMap['NDC-003']->id, 'quantity' => 1],
                        ['item_type' => 'product', 'product_id' => $productMap['NDC-004']->id, 'quantity' => 2],
                        ['item_type' => 'product', 'product_id' => $productMap['NDC-006']->id, 'quantity' => 1],
                    ],
                    'payments' => [
                        [
                            'method' => 'gcash',
                            'amount_centavos' => $calc['net_amount_minor'],
                            'reference_no' => 'GC-DEMO-88412',
                        ],
                    ],
                ],
                $owner,
            );
        });

        // Slip 3: Mixed cart (retail products + unpaid service record settlement) with split payment (Cash + GCash)
        $this->at($this->todaySlot(1), function () use ($organization, $productMap, $owner, $staff): void {
            if (CounterSale::query()->where('idempotency_key', 'demo:retail:slip-3-mixed-split')->exists()) {
                return;
            }

            [$client, $record, $remainingCentavos] = $this->resolveUnpaidServiceRecord($owner);
            if (! $client instanceof Client || ! $record instanceof ServiceRecord || $remainingCentavos <= 0) {
                return;
            }

            $retailTotal = 44000; // 1× NDC-001 (150) + 1× NDC-004 (290)
            $grandTotal = $retailTotal + $remainingCentavos;
            $cashApplied = $grandTotal > 50000
                ? min(50000, $grandTotal - 10000)
                : (int) floor($grandTotal / 2);
            $cashTendered = (int) (ceil($cashApplied / 50000) * 50000);
            if ($cashTendered === $cashApplied) {
                $cashTendered += 10000;
            }
            $gcashApplied = $grandTotal - $cashApplied;

            $this->checkout->checkout(
                $organization,
                [
                    'client_id' => $client->id,
                    'idempotency_key' => 'demo:retail:slip-3-mixed-split',
                    'notes' => 'Mixed visit settlement + retail products (split tender)',
                    'items' => [
                        ['item_type' => 'product', 'product_id' => $productMap['NDC-001']->id, 'quantity' => 1],
                        ['item_type' => 'product', 'product_id' => $productMap['NDC-004']->id, 'quantity' => 1],
                        [
                            'item_type' => 'service_record',
                            'service_record_id' => $record->id,
                            'settlement_centavos' => $remainingCentavos,
                        ],
                    ],
                    'payments' => [
                        [
                            'method' => 'cash',
                            'amount_centavos' => $cashApplied,
                            'tendered_centavos' => $cashTendered,
                        ],
                        [
                            'method' => 'gcash',
                            'amount_centavos' => $gcashApplied,
                            'reference_no' => 'GC-DEMO-90145',
                        ],
                    ],
                ],
                $staff,
            );
        });

        // Slip 4: Voided counter sale (creates sale + void_restock entries)
        $this->at($this->todaySlot(2), function () use ($organization, $productMap, $owner, $staff): void {
            $existing = CounterSale::query()->where('idempotency_key', 'demo:retail:slip-4-voided')->first();
            if ($existing instanceof CounterSale) {
                if ($existing->status !== CounterSale::STATUS_VOIDED) {
                    $this->checkout->void($existing, 'Customer changed item selection', $owner);
                }

                return;
            }

            $sale = $this->checkout->checkout(
                $organization,
                [
                    'idempotency_key' => 'demo:retail:slip-4-voided',
                    'notes' => 'Demo voided slip',
                    'items' => [
                        ['item_type' => 'product', 'product_id' => $productMap['NDC-002']->id, 'quantity' => 2],
                    ],
                    'payments' => [
                        ['method' => 'cash', 'amount_centavos' => 28000],
                    ],
                ],
                $staff,
            );

            $this->checkout->void($sale, 'Customer changed item selection', $owner);
        });
    }

    /**
     * @return array{0: ?Client, 1: ?ServiceRecord, 2: int}
     */
    private function resolveUnpaidServiceRecord(User $owner): array
    {
        $candidates = ServiceRecord::query()
            ->where('billed_amount_minor', '>', 0)
            ->whereHas('client', static fn (Builder $q) => $q->whereNull('archived_at'))
            ->with('client')
            ->withSum(
                ['payments as confirmed_paid_minor' => static fn (Builder $p) => $p->where('status', Payment::STATUS_CONFIRMED)],
                'amount_minor',
            )
            ->orderByDesc('occurred_at')
            ->limit(25)
            ->get();

        foreach ($candidates as $candidate) {
            $billed = max(0, (int) ($candidate->billed_amount_minor ?? 0));
            $paid = max(0, (int) ($candidate->getAttribute('confirmed_paid_minor') ?? 0));
            $remaining = $billed - $paid;

            if ($remaining > 0 && $candidate->client instanceof Client) {
                return [$candidate->client, $candidate, $remaining];
            }
        }

        $client = Client::query()->whereNull('archived_at')->orderBy('display_name')->first();
        if (! $client instanceof Client) {
            return [null, null, 0];
        }

        $record = ServiceRecord::query()->create([
            'client_id' => $client->id,
            'recorded_by' => $owner->id,
            'title' => 'Oral Prophylaxis — Follow-Up',
            'summary' => 'Demo unpaid visit for mixed Counter Checkout slip.',
            'gross_amount_minor' => 120000,
            'billed_amount_minor' => 120000,
            'occurred_at' => CarbonImmutable::now('UTC')->subHour(),
        ]);

        return [$client, $record, 120000];
    }

    private function daysAgo(int $days, int $hour, int $minute): CarbonImmutable
    {
        return CarbonImmutable::now(self::TIMEZONE)
            ->subDays($days)
            ->setTime($hour, $minute)
            ->utc();
    }

    private function todaySlot(int $slot): CarbonImmutable
    {
        $startOfToday = CarbonImmutable::now(self::TIMEZONE)->startOfDay()->utc();
        $now = CarbonImmutable::now('UTC');

        return $now->subMinutes(20 + ($slot * 25))->max($startOfToday);
    }

    /**
     * @template TResult
     *
     * @param  Closure(): TResult  $callback
     * @return TResult
     */
    private function at(CarbonImmutable $moment, Closure $callback): mixed
    {
        $previous = CarbonImmutable::getTestNow();
        CarbonImmutable::setTestNow($moment);

        try {
            return $callback();
        } finally {
            CarbonImmutable::setTestNow($previous);
        }
    }
}
