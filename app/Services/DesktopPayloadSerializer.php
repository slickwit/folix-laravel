<?php

namespace App\Services;

use App\Enums\WorkspacePermission;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\CounterSale;
use App\Models\CounterSaleItem;
use App\Models\CounterSalePayment;
use App\Models\InventoryMovement;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\WorkspaceOrganization;

final class DesktopPayloadSerializer
{
    /**
     * @return array<string, mixed>
     */
    public function organization(Organization $organization): array
    {
        $presetKey = WorkspaceOrganization::presetKeyFor($organization);
        $moduleAccess = app(ModuleAccessService::class);
        $activeModules = $moduleAccess->activeModuleKeys($organization);
        $entitledModules = $moduleAccess->entitledModuleKeys($organization);

        $baselineModules = array_values(array_filter([
            $presetKey !== ModuleAccessService::MODULE_DENTAL ? $presetKey : null,
            'front_desk',
            'appointments',
            'service_catalog',
        ], static fn (?string $module): bool => $module !== null && $module !== ''));

        $enabledModules = array_values(array_unique(array_merge($baselineModules, $activeModules)));

        return [
            'id' => $organization->id,
            'name' => $organization->name,
            'slogan' => $organization->slogan,
            'address' => $organization->resolvedAddress(),
            'contact_email' => $organization->contact_email,
            'phone' => $organization->resolvedPhone(),
            'slug' => $organization->slug,
            'timezone' => $organization->timezone ?: 'Asia/Manila',
            'default_currency' => $organization->default_currency ?? 'PHP',
            'tax_status' => $organization->is_vat_registered ? 'vat_registered' : 'non_vat',
            'is_vat_registered' => (bool) $organization->is_vat_registered,
            'terminology' => WorkspaceOrganization::labelsFor($organization),
            'enabled_modules' => $enabledModules,
            'entitled_modules' => $entitledModules,
            'payment_methods' => WorkspaceOrganization::paymentMethodsFor($organization),
            'updated_at' => $organization->updated_at?->utc()->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function user(User $user, Organization $organization): array
    {
        return [
            'id' => (string) $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->roleInOrganization($organization),
            'permissions' => [
                'manage_clients' => $user->hasWorkspacePermission(WorkspacePermission::ClientsManage, $organization),
                'manage_service_records' => $user->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $organization),
                'create_payments' => $user->hasWorkspacePermission(WorkspacePermission::PaymentsCreate, $organization),
                'confirm_payments' => $user->hasWorkspacePermission(WorkspacePermission::PaymentsConfirm, $organization),
                'void_payments' => $user->hasWorkspacePermission(WorkspacePermission::PaymentsVoid, $organization),
                'manage_appointments' => $user->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization),
                'manage_service_catalog' => $user->hasWorkspacePermission(WorkspacePermission::ServiceCatalogManage, $organization),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function provider(User $member): array
    {
        $pivot = $member->getAttribute('pivot');
        $role = is_object($pivot) && isset($pivot->role) && is_string($pivot->role)
            ? $pivot->role
            : null;

        return [
            'id' => (string) $member->id,
            'name' => $member->name,
            'role' => $role,
            'is_active' => $member->isActive(),
            'updated_at' => $member->updated_at?->utc()->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function service(ServiceCatalogItem $item): array
    {
        return [
            'id' => $item->id,
            'name' => $item->name,
            'category' => $item->category,
            'default_fee_centavos' => (int) $item->default_price_minor,
            'default_summary' => $item->default_summary,
            'default_notes' => $item->default_detailed_notes,
            'default_followup_days' => $item->default_follow_up_days,
            'is_active' => (bool) $item->is_active,
            'updated_at' => $item->updated_at?->utc()->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function client(Client $client): array
    {
        return [
            'id' => $client->id,
            'full_name' => $client->display_name,
            'phone' => $client->phone,
            'email' => $client->email,
            'pinned_alert' => $client->important_alerts,
            'metadata' => is_array($client->metadata) ? $client->metadata : [],
            'is_archived' => $client->isArchived(),
            'archived_at' => $client->archived_at?->utc()->toIso8601String(),
            'updated_at' => $client->updated_at?->utc()->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function appointment(Appointment $appointment): array
    {
        return [
            'id' => $appointment->id,
            'client_id' => $appointment->client_id,
            'provider_id' => $appointment->assigned_user_id !== null ? (string) $appointment->assigned_user_id : null,
            'service_id' => $appointment->service_catalog_item_id,
            'service_record_id' => $appointment->service_record_id,
            'client_name' => $appointment->client_name,
            'client_phone' => $appointment->client_phone,
            'title' => $appointment->title,
            'scheduled_at' => $appointment->scheduled_start_at->utc()->toIso8601String(),
            'scheduled_end_at' => $appointment->scheduled_end_at->utc()->toIso8601String(),
            'status' => $appointment->status,
            'appointment_type' => $appointment->booking_type,
            'notes' => $appointment->notes,
            'updated_at' => $appointment->updated_at?->utc()->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function serviceRecord(ServiceRecord $record, ?string $appointmentId = null): array
    {
        $metadata = is_array($record->metadata) ? $record->metadata : [];
        $dentalData = array_key_exists('dental', $metadata) ? $metadata['dental'] : null;

        return [
            'id' => $record->id,
            'client_id' => $record->client_id,
            'appointment_id' => $appointmentId,
            'provider_id' => $record->assigned_user_id !== null ? (string) $record->assigned_user_id : null,
            'service_id' => $record->service_catalog_item_id,
            'service_name' => $record->title,
            'gross_fee_centavos' => (int) ($record->gross_amount_minor ?? $record->billed_amount_minor ?? 0),
            'vat_exempt_centavos' => (int) ($record->vat_exempt_amount_minor ?? 0),
            'discount_type' => $record->discount_type ?: DiscountCalculatorService::TYPE_NONE,
            'discount_value' => $record->discount_value,
            'discount_amount_centavos' => (int) ($record->discount_amount_minor ?? 0),
            'net_payable_centavos' => (int) ($record->billed_amount_minor ?? 0),
            'is_vat_exempt_applied' => (bool) $record->is_vat_exempt_applied,
            'osca_pwd_id' => $record->discount_id_number,
            'discount_reason' => $record->discount_reason,
            'summary' => $record->summary,
            'notes' => $record->notes,
            'dental_data' => $dentalData,
            'recorded_at' => $record->occurred_at->utc()->toIso8601String(),
            'updated_at' => $record->updated_at?->utc()->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function payment(Payment $payment, Organization $organization): array
    {
        $metadata = is_array($payment->metadata) ? $payment->metadata : [];
        $provisionalReceiptNo = is_string($metadata['provisional_receipt_no'] ?? null)
            && trim($metadata['provisional_receipt_no']) !== ''
            ? trim($metadata['provisional_receipt_no'])
            : null;

        $officialReceiptNo = $payment->status === Payment::STATUS_CONFIRMED
            ? PaymentReceiptService::receiptNumberFor($organization, $payment)
            : null;

        return [
            'id' => $payment->id,
            'service_record_id' => $payment->service_record_id,
            'counter_sale_id' => $payment->counter_sale_id,
            'client_id' => $payment->client_id,
            'amount_centavos' => (int) $payment->amount_minor,
            'currency' => $payment->currency,
            'method' => $payment->method,
            'status' => $payment->status,
            'payer_type' => $payment->payer_type,
            'payer_name' => $payment->payer_name,
            'provider_reference' => $payment->provider_reference,
            'provisional_receipt_no' => $provisionalReceiptNo,
            'official_receipt_no' => $officialReceiptNo,
            'paid_at' => $payment->paid_at?->utc()->toIso8601String(),
            'updated_at' => $payment->updated_at?->utc()->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function product(Product $product, bool $includeCost = false): array
    {
        return [
            'id' => $product->id,
            'name' => $product->name,
            'sku' => $product->sku,
            'barcode' => $product->barcode,
            'category' => $product->category,
            'unit' => $product->unit,
            'cost_price_centavos' => $includeCost ? (int) $product->cost_price_centavos : null,
            'selling_price_centavos' => (int) $product->selling_price_centavos,
            'track_inventory' => (bool) $product->track_inventory,
            'stock_on_hand' => (int) $product->stock_on_hand,
            'low_stock_threshold' => (int) $product->low_stock_threshold,
            'is_active' => (bool) $product->is_active,
            'notes' => $product->notes,
            'image_url' => $product->imageUrl(),
            'image_thumb_url' => $product->imageThumbUrl(),
            'updated_at' => $product->updated_at?->utc()->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function inventoryMovement(InventoryMovement $movement, bool $includeCost = false): array
    {
        return [
            'id' => $movement->id,
            'product_id' => $movement->product_id,
            'user_id' => $movement->user_id !== null ? (string) $movement->user_id : null,
            'idempotency_key' => $movement->idempotency_key,
            'type' => $movement->type,
            'quantity_delta' => (int) $movement->quantity_delta,
            'balance_after' => (int) $movement->balance_after,
            'unit_cost_centavos' => $includeCost && $movement->unit_cost_centavos !== null ? (int) $movement->unit_cost_centavos : null,
            'reference_type' => $movement->reference_type,
            'reference_id' => $movement->reference_id,
            'notes' => $movement->notes,
            'occurred_at' => $movement->occurred_at->utc()->toIso8601String(),
            'created_at' => $movement->created_at?->utc()->toIso8601String(),
        ];
    }

    /**
     * Expects `items` and `payments` relations to be loaded on `$sale`.
     *
     * @return array<string, mixed>
     */
    public function counterSale(CounterSale $sale, bool $includeCost = false): array
    {
        $sale->loadMissing(['items', 'payments']);

        return [
            'id' => $sale->id,
            'client_id' => $sale->client_id,
            'user_id' => $sale->user_id !== null ? (string) $sale->user_id : null,
            'idempotency_key' => $sale->idempotency_key,
            'slip_number' => $sale->slip_number,
            'status' => $sale->status,
            'retail_gross_centavos' => (int) $sale->retail_gross_centavos,
            'retail_vat_exempt_centavos' => (int) $sale->retail_vat_exempt_centavos,
            'retail_discount_centavos' => (int) $sale->retail_discount_centavos,
            'retail_net_centavos' => (int) $sale->retail_net_centavos,
            'service_settlement_centavos' => (int) $sale->service_settlement_centavos,
            'grand_total_centavos' => (int) $sale->grand_total_centavos,
            'total_paid_centavos' => (int) $sale->total_paid_centavos,
            'change_centavos' => (int) $sale->change_centavos,
            'discount_type' => $sale->discount_type,
            'discount_value' => $sale->discount_value,
            'osca_pwd_id' => $sale->osca_pwd_id,
            'tax_status_snapshot' => $sale->tax_status_snapshot,
            'notes' => $sale->notes,
            'completed_at' => $sale->completed_at->utc()->toIso8601String(),
            'voided_at' => $sale->voided_at?->utc()->toIso8601String(),
            'voided_by' => $sale->voided_by !== null ? (string) $sale->voided_by : null,
            'void_reason' => $sale->void_reason,
            'updated_at' => $sale->updated_at?->utc()->toIso8601String(),
            'items' => $sale->items
                ->map(static fn (CounterSaleItem $item): array => [
                    'id' => $item->id,
                    'item_type' => $item->item_type,
                    'product_id' => $item->product_id,
                    'service_record_id' => $item->service_record_id,
                    'description' => $item->description,
                    'sku_snapshot' => $item->sku_snapshot,
                    'unit_snapshot' => $item->unit_snapshot,
                    'quantity' => (int) $item->quantity,
                    'unit_price_centavos' => (int) $item->unit_price_centavos,
                    'unit_cost_centavos' => $includeCost ? (int) $item->unit_cost_centavos : 0,
                    'line_total_centavos' => (int) $item->line_total_centavos,
                ])
                ->values()
                ->all(),
            'payments' => $sale->payments
                ->map(static fn (CounterSalePayment $payment): array => [
                    'id' => $payment->id,
                    'method' => $payment->method,
                    'amount_centavos' => (int) $payment->amount_centavos,
                    'tendered_centavos' => $payment->tendered_centavos !== null ? (int) $payment->tendered_centavos : null,
                    'change_centavos' => (int) $payment->change_centavos,
                    'reference_no' => $payment->reference_no,
                ])
                ->values()
                ->all(),
        ];
    }
}
