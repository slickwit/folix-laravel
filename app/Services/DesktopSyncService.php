<?php

namespace App\Services;

use App\Enums\WorkspacePermission;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\CounterSale;
use App\Models\DesktopSyncEvent;
use App\Models\InventoryMovement;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\BillingBalance;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class DesktopSyncService
{
    /**
     * @var array<string, array<string, string>>
     */
    private array $batchIdMap = [];

    public function __construct(
        private DiscountCalculatorService $discountCalculator,
        private DesktopPayloadSerializer $serializer,
        private ModuleAccessService $modules,
        private InventoryLedgerService $ledger,
        private CounterCheckoutService $checkout,
    ) {}

    /**
     * @param  list<array{idempotency_key: string, entity_type: string, entity_id: string, action: string, payload: array<string, mixed>, client_created_at?: ?string}>  $operations
     * @return array{server_time: string, results: list<array<string, mixed>>}
     */
    public function processBatch(
        Organization $organization,
        User $actor,
        string $deviceId,
        array $operations,
    ): array {
        $this->batchIdMap = [];
        $serverTime = CarbonImmutable::now('UTC')->toIso8601String();
        $results = [];

        foreach ($operations as $operation) {
            $results[] = $this->processOperation($organization, $actor, $deviceId, $operation);
        }

        return [
            'server_time' => $serverTime,
            'results' => $results,
        ];
    }

    /**
     * @param  array{idempotency_key: string, entity_type: string, entity_id: string, action: string, payload: array<string, mixed>, client_created_at?: ?string}  $operation
     * @return array<string, mixed>
     */
    private function processOperation(
        Organization $organization,
        User $actor,
        string $deviceId,
        array $operation,
    ): array {
        $idempotencyKey = trim($operation['idempotency_key']);
        $entityType = trim($operation['entity_type']);
        $localId = trim($operation['entity_id']);
        $action = trim($operation['action']);
        $payload = $operation['payload'];
        $clientCreatedAt = isset($operation['client_created_at']) && trim($operation['client_created_at']) !== ''
            ? trim($operation['client_created_at'])
            : null;

        $existingEvent = DesktopSyncEvent::query()
            ->where('idempotency_key', $idempotencyKey)
            ->first();

        if ($existingEvent instanceof DesktopSyncEvent) {
            if (is_string($existingEvent->server_entity_id) && $existingEvent->server_entity_id !== '') {
                $this->rememberIdMapping($entityType, $localId, $existingEvent->server_entity_id);
            }

            return [
                ...$existingEvent->response_json,
                'replayed' => true,
            ];
        }

        /** @var array<string, mixed> $result */
        $result = DB::transaction(function () use (
            $organization,
            $actor,
            $deviceId,
            $idempotencyKey,
            $entityType,
            $localId,
            $action,
            $payload,
            $clientCreatedAt,
        ): array {
            $outcome = $this->dispatchOperation(
                $organization,
                $actor,
                $deviceId,
                $idempotencyKey,
                $entityType,
                $localId,
                $action,
                $payload,
                $clientCreatedAt,
            );

            $response = [
                'idempotency_key' => $idempotencyKey,
                'entity_type' => $entityType,
                'local_id' => $localId,
                'server_id' => $outcome['server_id'],
                'status' => $outcome['status'],
                'replayed' => false,
                'record' => $outcome['record'],
                'error_code' => $outcome['error_code'],
                'message' => $outcome['message'],
            ];

            DesktopSyncEvent::query()->create([
                'user_id' => $actor->id,
                'device_id' => $deviceId,
                'idempotency_key' => $idempotencyKey,
                'entity_type' => $entityType,
                'entity_id' => $localId,
                'server_entity_id' => $outcome['server_id'],
                'action' => $action,
                'status' => $outcome['status'],
                'response_json' => $response,
                'processed_at' => CarbonImmutable::now('UTC'),
            ]);

            return $response;
        });

        if ($result['status'] === DesktopSyncEvent::STATUS_APPLIED
            && is_string($result['server_id'])
            && $result['server_id'] !== '') {
            $this->rememberIdMapping($entityType, $localId, $result['server_id']);
        }

        return $result;
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{server_id: ?string, status: string, record: mixed, error_code: ?string, message: ?string}
     */
    private function dispatchOperation(
        Organization $organization,
        User $actor,
        string $deviceId,
        string $idempotencyKey,
        string $entityType,
        string $localId,
        string $action,
        array $payload,
        ?string $clientCreatedAt,
    ): array {
        return match ("{$entityType}.{$action}") {
            'client.create' => $this->handleClientCreate($organization, $actor, $deviceId, $localId, $payload),
            'client.update' => $this->handleClientUpdate($organization, $actor, $deviceId, $localId, $payload),
            'appointment.create' => $this->handleAppointmentCreate($organization, $actor, $deviceId, $localId, $payload),
            'appointment.update_status' => $this->handleAppointmentUpdateStatus($organization, $actor, $deviceId, $localId, $payload),
            'service_record.create' => $this->handleServiceRecordCreate($organization, $actor, $deviceId, $localId, $payload, $clientCreatedAt),
            'payment.create' => $this->handlePaymentCreate($organization, $actor, $deviceId, $localId, $payload, $clientCreatedAt),
            'inventory_movement.create' => $this->handleInventoryMovementCreate($organization, $actor, $idempotencyKey, $payload, $clientCreatedAt),
            'counter_sale.create' => $this->handleCounterSaleCreate($organization, $actor, $idempotencyKey, $payload),
            'counter_sale.void' => $this->handleCounterSaleVoid($organization, $actor, $localId, $payload),
            default => $this->rejected('unsupported_operation', "Unsupported operation: {$entityType}.{$action}."),
        };
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{server_id: ?string, status: string, record: mixed, error_code: ?string, message: ?string}
     */
    private function handleClientCreate(
        Organization $organization,
        User $actor,
        string $deviceId,
        string $localId,
        array $payload,
    ): array {
        if (! $actor->hasWorkspacePermission(WorkspacePermission::ClientsManage, $organization)) {
            return $this->rejected('forbidden', 'You do not have permission to manage clients.');
        }

        $displayName = $this->stringValue($payload, ['full_name', 'display_name']);
        if ($displayName === null) {
            return $this->rejected('validation_error', 'Client full_name is required.');
        }

        $metadata = null;
        if (array_key_exists('metadata', $payload) && is_array($payload['metadata'])) {
            try {
                $metadata = WorkspaceOrganization::validateClientMetadata($organization, $payload['metadata']);
            } catch (ValidationException $exception) {
                return $this->rejected('validation_error', $this->firstValidationError($exception));
            }
        }

        $client = new Client([
            'display_name' => $displayName,
            'phone' => $this->stringValue($payload, ['phone']),
            'email' => $this->stringValue($payload, ['email']),
            'important_alerts' => $this->stringValue($payload, ['pinned_alert', 'important_alerts']),
            'metadata' => $metadata,
        ]);
        $this->assignPreferredUlid($client, Client::class, $localId);
        $client->save();

        AuditLog::record(
            'clients',
            'created',
            "Created client {$client->display_name} via desktop sync.",
            $client,
            ['source' => 'desktop_sync', 'device_id' => $deviceId],
            causer: $actor,
        );

        return $this->applied($client->id, $this->serializer->client($client));
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{server_id: ?string, status: string, record: mixed, error_code: ?string, message: ?string}
     */
    private function handleClientUpdate(
        Organization $organization,
        User $actor,
        string $deviceId,
        string $localId,
        array $payload,
    ): array {
        if (! $actor->hasWorkspacePermission(WorkspacePermission::ClientsManage, $organization)) {
            return $this->rejected('forbidden', 'You do not have permission to manage clients.');
        }

        $rawTargetId = $this->stringValue($payload, ['client_id', 'id']) ?? $localId;
        $resolvedId = $this->resolveServerId('client', $rawTargetId);
        $client = Client::query()->find($resolvedId);

        if (! $client instanceof Client) {
            return $this->rejected('not_found', 'Client not found in this organization.');
        }

        $updates = [];
        if (array_key_exists('full_name', $payload) || array_key_exists('display_name', $payload)) {
            $name = $this->stringValue($payload, ['full_name', 'display_name']);
            if ($name === null) {
                return $this->rejected('validation_error', 'Client full_name cannot be empty.');
            }
            $updates['display_name'] = $name;
        }
        if (array_key_exists('phone', $payload)) {
            $updates['phone'] = $this->stringValue($payload, ['phone']);
        }
        if (array_key_exists('email', $payload)) {
            $updates['email'] = $this->stringValue($payload, ['email']);
        }
        if (array_key_exists('pinned_alert', $payload) || array_key_exists('important_alerts', $payload)) {
            $updates['important_alerts'] = $this->stringValue($payload, ['pinned_alert', 'important_alerts']);
        }
        if (array_key_exists('metadata', $payload)) {
            $rawMetadata = is_array($payload['metadata']) ? $payload['metadata'] : null;
            try {
                $updates['metadata'] = WorkspaceOrganization::validateClientMetadata($organization, $rawMetadata);
            } catch (ValidationException $exception) {
                return $this->rejected('validation_error', $this->firstValidationError($exception));
            }
        }

        if ($updates !== []) {
            $client->fill($updates);
            $changedFields = array_keys($client->getDirty());
            $client->save();

            if ($changedFields !== []) {
                AuditLog::record(
                    'clients',
                    'updated',
                    "Updated client {$client->display_name} via desktop sync.",
                    $client,
                    [
                        'changed_fields' => $changedFields,
                        'source' => 'desktop_sync',
                        'device_id' => $deviceId,
                    ],
                    causer: $actor,
                );
            }
        }

        return $this->applied($client->id, $this->serializer->client($client));
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{server_id: ?string, status: string, record: mixed, error_code: ?string, message: ?string}
     */
    private function handleAppointmentCreate(
        Organization $organization,
        User $actor,
        string $deviceId,
        string $localId,
        array $payload,
    ): array {
        if (! $actor->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization)) {
            return $this->rejected('forbidden', 'You do not have permission to manage appointments.');
        }

        $client = null;
        $rawClientId = $this->stringValue($payload, ['client_id']);
        if ($rawClientId !== null) {
            $resolvedClientId = $this->resolveServerId('client', $rawClientId);
            $client = Client::query()->find($resolvedClientId);
            if (! $client instanceof Client) {
                return $this->rejected('not_found', 'Referenced client not found in this organization.');
            }
        }

        $serviceItem = null;
        $rawServiceId = $this->stringValue($payload, ['service_id', 'service_catalog_item_id']);
        if ($rawServiceId !== null) {
            $serviceItem = ServiceCatalogItem::query()->find($rawServiceId);
            if (! $serviceItem instanceof ServiceCatalogItem) {
                return $this->rejected('not_found', 'Referenced service catalog item not found.');
            }
        }

        $assignedUserId = null;
        $rawProviderId = $payload['provider_id'] ?? $payload['assigned_user_id'] ?? null;
        if (is_numeric($rawProviderId)) {
            $candidateId = (int) $rawProviderId;
            if (! $organization->users()->where('users.id', $candidateId)->exists()) {
                return $this->rejected('not_found', 'Referenced provider does not belong to this organization.');
            }
            $assignedUserId = $candidateId;
        }

        $rawStart = $this->stringValue($payload, ['scheduled_at', 'scheduled_start_at']);
        if ($rawStart === null) {
            return $this->rejected('validation_error', 'scheduled_at is required.');
        }

        try {
            $scheduledStart = CarbonImmutable::parse($rawStart, $organization->timezone ?: 'Asia/Manila')->utc();
        } catch (\Throwable) {
            return $this->rejected('validation_error', 'scheduled_at is not a valid timestamp.');
        }

        $durationMinutes = $serviceItem instanceof ServiceCatalogItem
            ? ($serviceItem->default_duration_minutes ?? 30)
            : 30;
        $rawEnd = $this->stringValue($payload, ['scheduled_end_at']);
        if ($rawEnd !== null) {
            try {
                $scheduledEnd = CarbonImmutable::parse($rawEnd, $organization->timezone ?: 'Asia/Manila')->utc();
            } catch (\Throwable) {
                return $this->rejected('validation_error', 'scheduled_end_at is not a valid timestamp.');
            }
        } else {
            $scheduledEnd = $scheduledStart->addMinutes(max(15, $durationMinutes));
        }

        $bookingType = $this->stringValue($payload, ['appointment_type', 'booking_type']) ?? Appointment::BOOKING_SCHEDULED;
        if (! in_array($bookingType, Appointment::BOOKING_TYPES, true)) {
            return $this->rejected('validation_error', 'Invalid appointment_type.');
        }

        $status = $this->stringValue($payload, ['status']) ?? Appointment::STATUS_SCHEDULED;
        if (! in_array($status, Appointment::STATUSES, true)) {
            return $this->rejected('validation_error', 'Invalid appointment status.');
        }

        $clientName = $this->stringValue($payload, ['client_name']) ?? $client?->display_name;
        if ($clientName === null) {
            return $this->rejected('validation_error', 'client_name or client_id is required.');
        }

        $title = $this->stringValue($payload, ['title'])
            ?? ($serviceItem instanceof ServiceCatalogItem ? $serviceItem->name : null)
            ?? 'Appointment';

        $appointment = new Appointment([
            'client_id' => $client?->id,
            'service_catalog_item_id' => $serviceItem?->id,
            'assigned_user_id' => $assignedUserId,
            'client_name' => $clientName,
            'client_phone' => $this->stringValue($payload, ['client_phone']) ?? $client?->phone,
            'title' => $title,
            'scheduled_start_at' => $scheduledStart,
            'scheduled_end_at' => $scheduledEnd,
            'booking_type' => $bookingType,
            'status' => $status,
            'notes' => $this->stringValue($payload, ['notes']),
        ]);
        $this->assignPreferredUlid($appointment, Appointment::class, $localId);
        $appointment->save();

        AuditLog::record(
            'services',
            'appointment_created',
            "Scheduled appointment for {$appointment->client_name}: {$appointment->title}.",
            $appointment,
            [
                'booking_type' => $appointment->booking_type,
                'scheduled_start_at' => $appointment->scheduled_start_at->toIso8601String(),
                'status' => $appointment->status,
                'assigned_user_id' => $appointment->assigned_user_id,
                'source' => 'desktop_sync',
                'device_id' => $deviceId,
            ],
            causer: $actor,
        );

        return $this->applied($appointment->id, $this->serializer->appointment($appointment));
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{server_id: ?string, status: string, record: mixed, error_code: ?string, message: ?string}
     */
    private function handleAppointmentUpdateStatus(
        Organization $organization,
        User $actor,
        string $deviceId,
        string $localId,
        array $payload,
    ): array {
        if (! $actor->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization)) {
            return $this->rejected('forbidden', 'You do not have permission to manage appointments.');
        }

        $rawTargetId = $this->stringValue($payload, ['appointment_id', 'id']) ?? $localId;
        $resolvedId = $this->resolveServerId('appointment', $rawTargetId);
        $appointment = Appointment::query()->find($resolvedId);

        if (! $appointment instanceof Appointment) {
            return $this->rejected('not_found', 'Appointment not found in this organization.');
        }

        $nextStatus = $this->stringValue($payload, ['status']);
        if ($nextStatus === null || ! in_array($nextStatus, Appointment::STATUSES, true)) {
            return $this->rejected('validation_error', 'A valid appointment status is required.');
        }

        $previousStatus = $appointment->status;
        $appointment->forceFill(['status' => $nextStatus])->save();

        $event = $nextStatus === Appointment::STATUS_CANCELLED
            ? 'appointment_cancelled'
            : 'appointment_status_changed';

        AuditLog::record(
            'services',
            $event,
            "Changed appointment status for {$appointment->client_name} from {$previousStatus} to {$nextStatus}.",
            $appointment,
            [
                'from_status' => $previousStatus,
                'to_status' => $nextStatus,
                'source' => 'desktop_sync',
                'device_id' => $deviceId,
            ],
            causer: $actor,
        );

        return $this->applied($appointment->id, $this->serializer->appointment($appointment));
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{server_id: ?string, status: string, record: mixed, error_code: ?string, message: ?string}
     */
    private function handleServiceRecordCreate(
        Organization $organization,
        User $actor,
        string $deviceId,
        string $localId,
        array $payload,
        ?string $clientCreatedAt,
    ): array {
        if (! $actor->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $organization)) {
            return $this->rejected('forbidden', 'You do not have permission to create service records.');
        }

        $rawClientId = $this->stringValue($payload, ['client_id']);
        if ($rawClientId === null) {
            return $this->rejected('validation_error', 'client_id is required.');
        }

        $resolvedClientId = $this->resolveServerId('client', $rawClientId);
        $client = Client::query()->find($resolvedClientId);
        if (! $client instanceof Client) {
            return $this->rejected('not_found', 'Referenced client not found in this organization.');
        }

        if ($client->isArchived()) {
            return $this->rejected('client_archived', 'Restore the client before adding a service record.');
        }

        $appointment = null;
        $rawAppointmentId = $this->stringValue($payload, ['appointment_id']);
        if ($rawAppointmentId !== null) {
            $resolvedAppointmentId = $this->resolveServerId('appointment', $rawAppointmentId);
            $appointment = Appointment::query()->find($resolvedAppointmentId);
            if (! $appointment instanceof Appointment) {
                return $this->rejected('not_found', 'Referenced appointment not found in this organization.');
            }
        }

        $serviceItem = null;
        $rawServiceId = $this->stringValue($payload, ['service_id', 'service_catalog_item_id']);
        if ($rawServiceId !== null) {
            $serviceItem = ServiceCatalogItem::query()->find($rawServiceId);
            if (! $serviceItem instanceof ServiceCatalogItem) {
                return $this->rejected('not_found', 'Referenced service catalog item not found.');
            }
        }

        $assignedUserId = null;
        $rawProviderId = $payload['provider_id'] ?? $payload['assigned_user_id'] ?? null;
        if (is_numeric($rawProviderId)) {
            $candidateId = (int) $rawProviderId;
            if (! $organization->users()->where('users.id', $candidateId)->exists()) {
                return $this->rejected('not_found', 'Referenced provider does not belong to this organization.');
            }
            $assignedUserId = $candidateId;
        }

        $title = $this->stringValue($payload, ['service_name', 'title']) ?? $serviceItem?->name;
        if ($title === null) {
            return $this->rejected('validation_error', 'service_name is required.');
        }

        $rawGross = $payload['gross_fee_centavos']
            ?? $payload['gross_amount_minor']
            ?? ($serviceItem instanceof ServiceCatalogItem ? $serviceItem->default_price_minor : null)
            ?? 0;
        if (! is_numeric($rawGross) || (int) $rawGross < 0) {
            return $this->rejected('validation_error', 'gross_fee_centavos must be a non-negative integer.');
        }
        $grossMinor = (int) $rawGross;

        $discountType = $this->stringValue($payload, ['discount_type']) ?? DiscountCalculatorService::TYPE_NONE;
        if (! in_array($discountType, DiscountCalculatorService::TYPES, true)) {
            return $this->rejected('validation_error', 'Invalid discount_type.');
        }

        $rawDiscountValue = $payload['discount_value'] ?? null;
        $discountValue = is_numeric($rawDiscountValue) ? (float) $rawDiscountValue : null;
        $oscaPwdId = $this->stringValue($payload, ['osca_pwd_id', 'discount_id_number']);
        $discountReason = $this->stringValue($payload, ['discount_reason']);

        try {
            $computed = $this->discountCalculator->calculate(
                grossAmountMinor: $grossMinor,
                discountType: $discountType,
                discountValue: $discountValue,
                isVatRegistered: (bool) $organization->is_vat_registered,
                discountIdNumber: $oscaPwdId,
                discountReason: $discountReason,
            );
        } catch (\InvalidArgumentException $exception) {
            return $this->rejected('validation_error', $exception->getMessage());
        }

        $metadataInput = is_array($payload['metadata'] ?? null) ? $payload['metadata'] : [];
        if (array_key_exists('dental_data', $payload) && is_array($payload['dental_data'])) {
            $metadataInput['dental'] = $payload['dental_data'];
        }

        $validatedMetadata = null;
        if ($metadataInput !== []) {
            try {
                $validatedMetadata = WorkspaceOrganization::validateServiceRecordMetadata($organization, $metadataInput);
            } catch (ValidationException $exception) {
                return $this->rejected('validation_error', $this->firstValidationError($exception));
            }
        }

        $rawRecordedAt = $this->stringValue($payload, ['recorded_at', 'occurred_at']) ?? $clientCreatedAt;
        try {
            $occurredAt = $rawRecordedAt !== null
                ? CarbonImmutable::parse($rawRecordedAt, $organization->timezone ?: 'Asia/Manila')->utc()
                : CarbonImmutable::now('UTC');
        } catch (\Throwable) {
            return $this->rejected('validation_error', 'recorded_at is not a valid timestamp.');
        }

        $record = new ServiceRecord([
            'client_id' => $client->id,
            'service_catalog_item_id' => $serviceItem?->id,
            'recorded_by' => $actor->id,
            'assigned_user_id' => $assignedUserId,
            'billed_amount_minor' => $computed['net_amount_minor'],
            'gross_amount_minor' => $computed['gross_amount_minor'],
            'discount_type' => $computed['discount_type'],
            'discount_value' => $computed['discount_value'],
            'vat_exempt_amount_minor' => $computed['vat_exempt_amount_minor'],
            'discount_amount_minor' => $computed['discount_amount_minor'],
            'is_vat_exempt_applied' => $computed['is_vat_exempt_applied'],
            'discount_id_number' => $computed['discount_id_number'],
            'discount_reason' => $computed['discount_reason'],
            'title' => $title,
            'summary' => $this->stringValue($payload, ['summary']),
            'notes' => $this->stringValue($payload, ['notes']),
            'occurred_at' => $occurredAt,
            'next_follow_up_at' => $this->stringValue($payload, ['next_follow_up_at']),
            'follow_up_note' => $this->stringValue($payload, ['follow_up_note']),
            'metadata' => $validatedMetadata,
        ]);
        $this->assignPreferredUlid($record, ServiceRecord::class, $localId);
        $record->save();

        if ($appointment instanceof Appointment) {
            $appointment->forceFill(['service_record_id' => $record->id])->save();
        }

        AuditLog::record(
            'services',
            'created',
            "Logged service record {$record->title} via desktop sync.",
            $record,
            [
                'gross_amount_minor' => $record->gross_amount_minor,
                'billed_amount_minor' => $record->billed_amount_minor,
                'discount_type' => $record->discount_type,
                'is_vat_exempt_applied' => $record->is_vat_exempt_applied,
                'source' => 'desktop_sync',
                'device_id' => $deviceId,
            ],
            causer: $actor,
        );

        return $this->applied(
            $record->id,
            $this->serializer->serviceRecord($record, $appointment?->id),
        );
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{server_id: ?string, status: string, record: mixed, error_code: ?string, message: ?string}
     */
    private function handlePaymentCreate(
        Organization $organization,
        User $actor,
        string $deviceId,
        string $localId,
        array $payload,
        ?string $clientCreatedAt,
    ): array {
        if (! $actor->hasWorkspacePermission(WorkspacePermission::PaymentsCreate, $organization)) {
            return $this->rejected('forbidden', 'You do not have permission to create payments.');
        }

        $rawClientId = $this->stringValue($payload, ['client_id']);
        if ($rawClientId === null) {
            return $this->rejected('validation_error', 'client_id is required.');
        }

        $resolvedClientId = $this->resolveServerId('client', $rawClientId);
        $client = Client::query()->find($resolvedClientId);
        if (! $client instanceof Client) {
            return $this->rejected('not_found', 'Referenced client not found in this organization.');
        }

        $serviceRecord = null;
        $rawServiceRecordId = $this->stringValue($payload, ['service_record_id']);
        if ($rawServiceRecordId !== null) {
            $resolvedRecordId = $this->resolveServerId('service_record', $rawServiceRecordId);
            $serviceRecord = ServiceRecord::query()
                ->where('client_id', $client->id)
                ->lockForUpdate()
                ->find($resolvedRecordId);

            if (! $serviceRecord instanceof ServiceRecord) {
                return $this->rejected('not_found', 'Referenced service record not found for this client.');
            }
        }

        $rawAmount = $payload['amount_centavos'] ?? $payload['amount_minor'] ?? null;
        if (! is_numeric($rawAmount) || (int) $rawAmount <= 0) {
            return $this->rejected('validation_error', 'amount_centavos must be a positive integer.');
        }
        $amountCentavos = (int) $rawAmount;

        $allowedMethods = array_keys(WorkspaceOrganization::paymentMethodsFor($organization));
        $method = $this->stringValue($payload, ['method']);
        if ($method === null || ! in_array($method, $allowedMethods, true)) {
            return $this->rejected('validation_error', 'Invalid payment method for this organization.');
        }

        $status = $this->stringValue($payload, ['status']) ?? Payment::STATUS_CONFIRMED;
        if (! in_array($status, [Payment::STATUS_PENDING, Payment::STATUS_CONFIRMED], true)) {
            return $this->rejected('validation_error', 'New payments must be pending or confirmed.');
        }

        if ($status === Payment::STATUS_CONFIRMED
            && ! $actor->hasWorkspacePermission(WorkspacePermission::PaymentsConfirm, $organization)) {
            return $this->rejected('forbidden', 'You do not have permission to confirm payments.');
        }

        $payerType = $this->stringValue($payload, ['payer_type']) ?? Payment::PAYER_CLIENT;
        if (! in_array($payerType, [Payment::PAYER_CLIENT, Payment::PAYER_THIRD_PARTY], true)) {
            return $this->rejected('validation_error', 'Invalid payer_type.');
        }

        $payerName = $this->stringValue($payload, ['payer_name']);
        if ($payerType === Payment::PAYER_THIRD_PARTY) {
            if (! $organization->accepts_third_party_payers) {
                return $this->rejected('validation_error', 'Third-party payers are disabled for this organization.');
            }
            if ($payerName === null) {
                return $this->rejected('validation_error', 'payer_name is required for third-party payments.');
            }
        } else {
            $payerName = null;
        }

        if ($serviceRecord instanceof ServiceRecord) {
            $confirmedPaidMinor = (int) Payment::query()
                ->where('service_record_id', $serviceRecord->id)
                ->where('status', Payment::STATUS_CONFIRMED)
                ->sum('amount_minor');
            $pendingPaidMinor = (int) Payment::query()
                ->where('service_record_id', $serviceRecord->id)
                ->where('status', Payment::STATUS_PENDING)
                ->sum('amount_minor');

            $balance = BillingBalance::forServiceRecord(
                $serviceRecord->billed_amount_minor,
                $confirmedPaidMinor,
                $pendingPaidMinor,
            );

            if ($serviceRecord->billed_amount_minor !== null
                && $serviceRecord->billed_amount_minor > 0
                && $amountCentavos > $balance['balanceDueMinor']) {
                return [
                    'server_id' => null,
                    'status' => DesktopSyncEvent::STATUS_CONFLICT,
                    'record' => [
                        'service_record' => $this->serializer->serviceRecord($serviceRecord),
                        'confirmed_paid_centavos' => $confirmedPaidMinor,
                        'remaining_balance_centavos' => $balance['balanceDueMinor'],
                    ],
                    'error_code' => 'overpayment',
                    'message' => 'Payment exceeds the remaining balance due on this service record.',
                ];
            }
        }

        $paidAt = null;
        if ($status === Payment::STATUS_CONFIRMED) {
            $rawPaidAt = $this->stringValue($payload, ['paid_at']) ?? $clientCreatedAt;
            try {
                $paidAt = $rawPaidAt !== null
                    ? CarbonImmutable::parse($rawPaidAt, $organization->timezone ?: 'Asia/Manila')->utc()
                    : CarbonImmutable::now('UTC');
            } catch (\Throwable) {
                return $this->rejected('validation_error', 'paid_at is not a valid timestamp.');
            }
        }

        $provisionalReceiptNo = $this->stringValue($payload, ['provisional_receipt_no']);
        $metadata = [
            'source' => 'desktop_sync',
            'device_id' => $deviceId,
        ];
        if ($provisionalReceiptNo !== null) {
            $metadata['provisional_receipt_no'] = $provisionalReceiptNo;
        }

        $payment = new Payment([
            'client_id' => $client->id,
            'service_record_id' => $serviceRecord?->id,
            'amount_minor' => $amountCentavos,
            'currency' => $organization->default_currency ?? 'PHP',
            'method' => $method,
            'payer_type' => $payerType,
            'payer_name' => $payerName,
            'status' => $status,
            'provider_reference' => $this->stringValue($payload, ['provider_reference']),
            'paid_at' => $paidAt,
            'metadata' => $metadata,
        ]);
        $this->assignPreferredUlid($payment, Payment::class, $localId);
        $payment->save();

        $serialized = $this->serializer->payment($payment, $organization);

        AuditLog::record(
            'payments',
            'created',
            "Recorded {$payment->method} payment via desktop sync.",
            $payment,
            [
                'amount_minor' => $payment->amount_minor,
                'currency' => $payment->currency,
                'method' => $payment->method,
                'status' => $payment->status,
                'official_receipt_no' => $serialized['official_receipt_no'],
                'provisional_receipt_no' => $serialized['provisional_receipt_no'],
                'source' => 'desktop_sync',
                'device_id' => $deviceId,
            ],
            causer: $actor,
        );

        return $this->applied($payment->id, $serialized);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{server_id: ?string, status: string, record: mixed, error_code: ?string, message: ?string}
     */
    private function handleInventoryMovementCreate(
        Organization $organization,
        User $actor,
        string $idempotencyKey,
        array $payload,
        ?string $clientCreatedAt,
    ): array {
        if (! $this->modules->isActive($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY)) {
            return $this->rejected('module_disabled', 'Retail Inventory module is not enabled for this organization.');
        }

        if (! $actor->can('operate', [Product::class, $organization])) {
            return $this->rejected('forbidden', 'You do not have permission to record inventory movements.');
        }

        $productId = $this->stringValue($payload, ['product_id']);
        if ($productId === null) {
            return $this->rejected('validation_error', 'product_id is required.');
        }

        $product = Product::query()->find($productId);
        if (! $product instanceof Product) {
            return $this->rejected('not_found', 'Product not found in this organization.');
        }

        $type = $this->stringValue($payload, ['type']);
        if ($type === null || ! in_array($type, InventoryMovement::TYPES, true)) {
            return $this->rejected('validation_error', 'A valid inventory movement type is required.');
        }

        if (array_key_exists('quantity_delta', $payload) && is_numeric($payload['quantity_delta'])) {
            $delta = (int) $payload['quantity_delta'];
        } elseif (array_key_exists('quantity', $payload) && is_numeric($payload['quantity'])) {
            $qty = abs((int) $payload['quantity']);
            $direction = $this->stringValue($payload, ['direction']) ?? 'add';
            $delta = match ($type) {
                InventoryMovement::TYPE_SALE, InventoryMovement::TYPE_DAMAGE_SHRINKAGE => -$qty,
                InventoryMovement::TYPE_ADJUSTMENT => $direction === 'deduct' ? -$qty : $qty,
                default => $qty,
            };
        } else {
            return $this->rejected('validation_error', 'quantity_delta or quantity is required.');
        }

        $occurredAt = null;
        $rawOccurredAt = $this->stringValue($payload, ['occurred_at']) ?? $clientCreatedAt;
        if ($rawOccurredAt !== null) {
            try {
                $occurredAt = CarbonImmutable::parse($rawOccurredAt, $organization->timezone ?: 'Asia/Manila')->utc();
            } catch (\Throwable) {
                return $this->rejected('validation_error', 'occurred_at is not a valid timestamp.');
            }
        }

        $unitCost = isset($payload['unit_cost_centavos']) && is_numeric($payload['unit_cost_centavos'])
            ? (int) $payload['unit_cost_centavos']
            : null;

        try {
            $movement = $this->ledger->recordMovement(
                $product,
                $type,
                $delta,
                $actor,
                [
                    'idempotency_key' => $idempotencyKey,
                    'unit_cost_centavos' => $unitCost,
                    'reference_type' => $this->stringValue($payload, ['reference_type']) ?? 'desktop_sync',
                    'reference_id' => $this->stringValue($payload, ['reference_id']),
                    'notes' => $this->stringValue($payload, ['notes']),
                    'occurred_at' => $occurredAt,
                ],
                allowNegative: true,
            );
        } catch (ValidationException $exception) {
            return $this->rejected('validation_error', $this->firstValidationError($exception));
        }

        $includeCost = $actor->can('manage', [Product::class, $organization]);

        return $this->applied($movement->id, [
            'movement' => $this->serializer->inventoryMovement($movement, $includeCost),
            'product' => $this->serializer->product($product->refresh(), $includeCost),
        ]);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{server_id: ?string, status: string, record: mixed, error_code: ?string, message: ?string}
     */
    private function handleCounterSaleCreate(
        Organization $organization,
        User $actor,
        string $idempotencyKey,
        array $payload,
    ): array {
        if (! $this->modules->isActive($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT)) {
            return $this->rejected('module_disabled', 'Counter Checkout module is not enabled for this organization.');
        }

        if (! $actor->can('operate', [CounterSale::class, $organization])) {
            return $this->rejected('forbidden', 'You do not have permission to create counter sales.');
        }

        $resolvedPayload = $payload;
        $resolvedPayload['idempotency_key'] = $idempotencyKey;

        $rawClientId = $this->stringValue($payload, ['client_id']);
        if ($rawClientId !== null) {
            $resolvedPayload['client_id'] = $this->resolveServerId('client', $rawClientId);
        }

        if (isset($payload['items']) && is_array($payload['items'])) {
            $resolvedItems = [];
            foreach ($payload['items'] as $item) {
                if (is_array($item) && isset($item['service_record_id']) && is_string($item['service_record_id']) && trim($item['service_record_id']) !== '') {
                    $item['service_record_id'] = $this->resolveServerId('service_record', trim($item['service_record_id']));
                }
                $resolvedItems[] = $item;
            }
            $resolvedPayload['items'] = $resolvedItems;
        }

        try {
            $sale = $this->checkout->checkout($organization, $resolvedPayload, $actor, allowNegativeStock: true);
        } catch (ValidationException $exception) {
            return $this->rejected('validation_error', $this->firstValidationError($exception));
        }

        $stockWarnings = [];
        $checkedProductIds = [];
        foreach ($sale->items as $item) {
            if ($item->item_type !== 'product' || $item->product_id === null || isset($checkedProductIds[$item->product_id])) {
                continue;
            }
            $checkedProductIds[$item->product_id] = true;
            $product = Product::query()->find($item->product_id);
            if ($product instanceof Product && $product->track_inventory && $product->stock_on_hand < 0) {
                $stockWarnings[] = [
                    'product_id' => $product->id,
                    'product_name' => $product->name,
                    'sku' => $product->sku,
                    'stock_on_hand' => $product->stock_on_hand,
                ];
            }
        }

        $linkedPayments = $sale->linkedPayments()
            ->get()
            ->map(fn (Payment $payment): array => $this->serializer->payment($payment, $organization))
            ->values()
            ->all();

        $includeCost = $actor->can('manage', [Product::class, $organization]);

        return $this->applied($sale->id, [
            'counter_sale' => $this->serializer->counterSale($sale, $includeCost),
            'linked_payments' => $linkedPayments,
            'stock_warnings' => $stockWarnings,
        ]);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{server_id: ?string, status: string, record: mixed, error_code: ?string, message: ?string}
     */
    private function handleCounterSaleVoid(
        Organization $organization,
        User $actor,
        string $localId,
        array $payload,
    ): array {
        if (! $this->modules->isActive($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT)) {
            return $this->rejected('module_disabled', 'Counter Checkout module is not enabled for this organization.');
        }

        if (! $actor->can('void', [CounterSale::class, $organization])) {
            return $this->rejected('forbidden', 'You do not have permission to void counter slips.');
        }

        $rawSaleId = $this->stringValue($payload, ['counter_sale_id', 'id']) ?? $localId;
        $resolvedSaleId = $this->resolveServerId('counter_sale', $rawSaleId);
        $sale = CounterSale::query()->with(['items', 'payments'])->find($resolvedSaleId);

        if (! $sale instanceof CounterSale) {
            return $this->rejected('not_found', 'Counter slip not found in this organization.');
        }

        $includeCost = $actor->can('manage', [Product::class, $organization]);

        if ($sale->status === CounterSale::STATUS_VOIDED) {
            $restocked = $this->serializeRestockedProducts($sale, $includeCost);
            $linkedPayments = $sale->linkedPayments()
                ->get()
                ->map(fn (Payment $payment): array => $this->serializer->payment($payment, $organization))
                ->values()
                ->all();

            return $this->applied($sale->id, [
                'counter_sale' => $this->serializer->counterSale($sale, $includeCost),
                'restocked_products' => $restocked,
                'linked_payments' => $linkedPayments,
            ]);
        }

        $reason = $this->stringValue($payload, ['reason']);
        if ($reason === null) {
            return $this->rejected('validation_error', 'A reason is required to void a counter slip.');
        }

        try {
            $voided = $this->checkout->void($sale, $reason, $actor);
        } catch (ValidationException $exception) {
            return $this->rejected('validation_error', $this->firstValidationError($exception));
        }

        $restocked = $this->serializeRestockedProducts($voided, $includeCost);
        $linkedPayments = $voided->linkedPayments()
            ->get()
            ->map(fn (Payment $payment): array => $this->serializer->payment($payment, $organization))
            ->values()
            ->all();

        return $this->applied($voided->id, [
            'counter_sale' => $this->serializer->counterSale($voided, $includeCost),
            'restocked_products' => $restocked,
            'linked_payments' => $linkedPayments,
        ]);
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function serializeRestockedProducts(CounterSale $sale, bool $includeCost = false): array
    {
        $productIds = [];
        foreach ($sale->items as $item) {
            if ($item->item_type === 'product' && $item->product_id !== null) {
                $productIds[] = $item->product_id;
            }
        }

        $productIds = array_values(array_unique($productIds));
        if ($productIds === []) {
            return [];
        }

        return array_values(Product::withTrashed()
            ->whereIn('id', $productIds)
            ->get()
            ->map(fn (Product $product): array => $this->serializer->product($product, $includeCost))
            ->values()
            ->all());
    }

    private function resolveServerId(string $entityType, string $rawId): string
    {
        if (isset($this->batchIdMap[$entityType][$rawId])) {
            return $this->batchIdMap[$entityType][$rawId];
        }

        $priorMapping = DesktopSyncEvent::query()
            ->where('entity_type', $entityType)
            ->where('entity_id', $rawId)
            ->where('status', DesktopSyncEvent::STATUS_APPLIED)
            ->whereNotNull('server_entity_id')
            ->orderByDesc('processed_at')
            ->value('server_entity_id');

        if (is_string($priorMapping) && $priorMapping !== '') {
            $this->rememberIdMapping($entityType, $rawId, $priorMapping);

            return $priorMapping;
        }

        return Str::isUlid($rawId) ? strtolower($rawId) : $rawId;
    }

    private function rememberIdMapping(string $entityType, string $localId, string $serverId): void
    {
        $this->batchIdMap[$entityType][$localId] = $serverId;
    }

    /**
     * @param  class-string<Model>  $modelClass
     */
    private function assignPreferredUlid(Model $model, string $modelClass, string $localId): void
    {
        if (! Str::isUlid($localId)) {
            return;
        }

        $candidate = strtolower($localId);
        if (! $modelClass::withoutGlobalScopes()->whereKey($candidate)->exists()) {
            $model->setAttribute('id', $candidate);
        }
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  list<string>  $keys
     */
    private function stringValue(array $payload, array $keys): ?string
    {
        foreach ($keys as $key) {
            if (! array_key_exists($key, $payload)) {
                continue;
            }
            $value = $payload[$key];
            if (is_string($value)) {
                $trimmed = trim($value);
                if ($trimmed !== '') {
                    return $trimmed;
                }
            }
        }

        return null;
    }

    private function firstValidationError(ValidationException $exception): string
    {
        $errors = $exception->errors();
        foreach ($errors as $messages) {
            if (isset($messages[0]) && is_string($messages[0])) {
                return $messages[0];
            }
        }

        return 'Invalid metadata payload.';
    }

    /**
     * @return array{server_id: string, status: string, record: mixed, error_code: null, message: null}
     */
    private function applied(string $serverId, mixed $record): array
    {
        return [
            'server_id' => $serverId,
            'status' => DesktopSyncEvent::STATUS_APPLIED,
            'record' => $record,
            'error_code' => null,
            'message' => null,
        ];
    }

    /**
     * @return array{server_id: null, status: string, record: null, error_code: string, message: string}
     */
    private function rejected(string $errorCode, string $message): array
    {
        return [
            'server_id' => null,
            'status' => DesktopSyncEvent::STATUS_REJECTED,
            'record' => null,
            'error_code' => $errorCode,
            'message' => $message,
        ];
    }
}
