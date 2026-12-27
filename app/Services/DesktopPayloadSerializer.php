<?php

namespace App\Services;

use App\Enums\WorkspacePermission;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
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
}
