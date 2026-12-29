<?php

namespace App\Support;

use App\Enums\OrganizationRole;
use App\Enums\WorkspacePermission;
use App\Models\Appointment;
use App\Models\IntakeSubmission;
use App\Models\OnlineBookingRequest;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Modules\Dental\DentalMetadata;
use App\Modules\Dental\DentalPreset;
use App\Services\ModuleAccessService;
use Carbon\CarbonImmutable;

/**
 * Resolve active workspace organization details, display labels, and vertical metadata rules.
 */
final class WorkspaceOrganization
{
    public function __construct(private OrganizationContext $context) {}

    public function model(): ?Organization
    {
        $organizationId = $this->context->id();

        if (! is_string($organizationId) || $organizationId === '') {
            return null;
        }

        return Organization::query()->with('media')->find($organizationId);
    }

    public function requireModel(): Organization
    {
        $organization = $this->model();

        if ($organization === null) {
            abort(403, 'An active organization membership is required.');
        }

        return $organization;
    }

    public static function presetKeyFor(Organization $organization): ?string
    {
        $metadata = $organization->metadata ?? [];
        $preset = is_array($metadata['preset'] ?? null) ? $metadata['preset'] : [];

        return is_string($preset['key'] ?? null) && $preset['key'] !== ''
            ? $preset['key']
            : null;
    }

    /**
     * @return array{organization: string, client: string, clients: string, serviceRecord: string, serviceRecords: string, intakeForm: string, intakeSubmission: string, receivables: string, provider: string}
     */
    public static function labelsFor(Organization $organization): array
    {
        $metadata = $organization->metadata ?? [];
        $raw = is_array($metadata['labels'] ?? null) ? $metadata['labels'] : [];

        $pick = static fn (string $key, string $default): string => is_string($raw[$key] ?? null) && trim($raw[$key]) !== ''
            ? trim($raw[$key])
            : $default;

        return [
            'organization' => $pick('organization', 'Organization'),
            'client' => $pick('client', 'Client'),
            'clients' => $pick('clients', 'Clients'),
            'serviceRecord' => $pick('service_record', 'Service Record'),
            'serviceRecords' => $pick('service_records', 'Service Records'),
            'intakeForm' => $pick('intake_form', 'Intake Form'),
            'intakeSubmission' => $pick('intake_submission', 'Intake Submission'),
            'receivables' => $pick('receivables', 'Payer Receivables'),
            'provider' => $pick('provider', 'Provider'),
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function paymentMethodsFor(Organization $organization): array
    {
        $metadata = $organization->metadata ?? [];
        $raw = is_array($metadata['payment_methods'] ?? null) ? $metadata['payment_methods'] : [];
        $methods = [];

        foreach ($raw as $key => $label) {
            if (is_string($key) && trim($key) !== '' && is_string($label) && trim($label) !== '') {
                $methods[trim($key)] = trim($label);
            }
        }

        if ($methods !== []) {
            return $methods;
        }

        return [
            'cash' => 'Cash',
            'gcash' => 'GCash',
            'bank_transfer' => 'Bank transfer',
            'card' => 'Card',
            'other' => 'Other',
        ];
    }

    /**
     * @return ?array{id: string, name: string, slogan: ?string, contactEmail: ?string, address: ?string, phone: ?string, acceptsThirdPartyPayers: bool, isVatRegistered: bool, enabledModules: list<string>, entitledModules: list<string>, displaySettings: array{show_slogan_on_intake: bool, show_slogan_on_qr: bool, show_slogan_on_prints: bool, show_slogan_in_sidebar: bool}, logoUrl: ?string, logoThumbUrl: ?string, logoHeaderUrl: ?string, slug: string, timezone: string, defaultCurrency: ?string, presetKey: ?string, currentRole: ?string, permissions: array{manageClients: bool, manageServiceRecords: bool, managePayments: bool, createPayments: bool, confirmPayments: bool, manageOrganization: bool, manageTeam: bool, manageIntakeForms: bool, voidOrReplacePayments: bool, deleteAttachments: bool, viewActivityLog: bool, viewReports: bool, manageServiceCatalog: bool, manageAppointments: bool}, sidebarCounts: array{unlinkedCheckIns: int, dueFollowUps: int, todayAppointments: int, pendingReceivables: int, pendingBookings: int}, subscription: array{status: string, planTier: string, trialDaysRemaining: ?int, endsAt: ?string}, labels: array{organization: string, client: string, clients: string, serviceRecord: string, serviceRecords: string, intakeForm: string, intakeSubmission: string, receivables: string, provider: string}, paymentMethods: array<string, string>, verticalConfig: ?array<string, mixed>}
     */
    public function toInertiaProp(?User $user = null): ?array
    {
        $organization = $this->model();

        if ($organization === null) {
            return null;
        }

        $presetKey = self::presetKeyFor($organization);
        $isMember = $user !== null && $user->belongsToOrganization($organization);
        $isOwner = $isMember && $user->hasWorkspaceRole(OrganizationRole::Owner, $organization);
        $currentRole = $isOwner
            ? OrganizationRole::Owner->value
            : ($isMember ? OrganizationRole::Staff->value : null);

        $canManageClients = $isMember && $user->hasWorkspacePermission(WorkspacePermission::ClientsManage, $organization);
        $canManageServiceRecords = $isMember && $user->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $organization);
        $canCreatePayments = $isMember && $user->hasWorkspacePermission(WorkspacePermission::PaymentsCreate, $organization);
        $canConfirmPayments = $isMember && $user->hasWorkspacePermission(WorkspacePermission::PaymentsConfirm, $organization);
        $canVoidPayments = $isMember && $user->hasWorkspacePermission(WorkspacePermission::PaymentsVoid, $organization);
        $canManagePayments = $canCreatePayments || $canConfirmPayments || $canVoidPayments;
        $canManageAppointments = $isMember && $user->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization);
        $nowLocal = CarbonImmutable::now($organization->timezone ?: 'Asia/Manila');
        $todayLocal = $nowLocal->format('Y-m-d');
        $todayStartUtc = $nowLocal->startOfDay()->utc();
        $todayEndUtc = $nowLocal->endOfDay()->utc();

        $unlinkedCheckIns = $canManageClients
            ? IntakeSubmission::query()->whereNull('client_id')->count()
            : 0;

        $dueFollowUps = $canManageServiceRecords
            ? ServiceRecord::query()
                ->whereNull('follow_up_completed_at')
                ->whereNotNull('next_follow_up_at')
                ->whereDate('next_follow_up_at', '<=', $todayLocal)
                ->count()
            : 0;

        $todayAppointments = $canManageAppointments
            ? Appointment::query()
                ->whereIn('status', Appointment::ACTIVE_STATUSES)
                ->whereBetween('scheduled_start_at', [$todayStartUtc, $todayEndUtc])
                ->count()
            : 0;

        $pendingReceivables = $canManagePayments
            ? Payment::query()
                ->thirdPartyReceivable()
                ->where('status', Payment::STATUS_PENDING)
                ->count()
            : 0;

        $pendingBookings = $canManageAppointments
            ? OnlineBookingRequest::query()
                ->where('organization_id', $organization->id)
                ->where('status', OnlineBookingRequest::STATUS_PENDING)
                ->count()
            : 0;

        $moduleAccess = app(ModuleAccessService::class);
        $activeModules = $moduleAccess->activeModuleKeys($organization);
        $entitledModules = $moduleAccess->entitledModuleKeys($organization);
        $dentalActive = in_array(ModuleAccessService::MODULE_DENTAL, $activeModules, true);

        return [
            'id' => $organization->id,
            'name' => $organization->name,
            'slogan' => $organization->slogan,
            'contactEmail' => $organization->contact_email,
            'address' => $organization->resolvedAddress(),
            'phone' => $organization->resolvedPhone(),
            'acceptsThirdPartyPayers' => (bool) $organization->accepts_third_party_payers,
            'isVatRegistered' => (bool) $organization->is_vat_registered,
            'enabledModules' => $activeModules,
            'entitledModules' => $entitledModules,
            'displaySettings' => $organization->resolvedDisplaySettings(),
            'logoUrl' => $organization->logoUrl(),
            'logoThumbUrl' => $organization->logoThumbUrl(),
            'logoHeaderUrl' => $organization->logoHeaderUrl(),
            'slug' => $organization->slug,
            'timezone' => $organization->timezone,
            'defaultCurrency' => $organization->default_currency,
            'presetKey' => $presetKey,
            'currentRole' => $currentRole,
            'permissions' => [
                'manageClients' => $canManageClients,
                'manageServiceRecords' => $canManageServiceRecords,
                'managePayments' => $canManagePayments,
                'createPayments' => $canCreatePayments,
                'confirmPayments' => $canConfirmPayments,
                'manageOrganization' => $isMember && $user->hasWorkspacePermission(WorkspacePermission::OrganizationManage, $organization),
                'manageTeam' => $isMember && $user->hasWorkspacePermission(WorkspacePermission::TeamManage, $organization),
                'manageIntakeForms' => $isMember && $user->hasWorkspacePermission(WorkspacePermission::IntakeFormsManage, $organization),
                'voidOrReplacePayments' => $canVoidPayments,
                'deleteAttachments' => $isMember && $user->hasWorkspacePermission(WorkspacePermission::AttachmentsDelete, $organization),
                'viewActivityLog' => $isMember && $user->hasWorkspacePermission(WorkspacePermission::ActivityLogView, $organization),
                'viewReports' => $isMember && $user->hasWorkspacePermission(WorkspacePermission::ReportsView, $organization),
                'manageServiceCatalog' => $isMember && $user->hasWorkspacePermission(WorkspacePermission::ServiceCatalogManage, $organization),
                'manageAppointments' => $canManageAppointments,
            ],
            'sidebarCounts' => [
                'unlinkedCheckIns' => $unlinkedCheckIns,
                'dueFollowUps' => $dueFollowUps,
                'todayAppointments' => $todayAppointments,
                'pendingReceivables' => $pendingReceivables,
                'pendingBookings' => $pendingBookings,
            ],
            'subscription' => [
                'status' => $organization->effectiveSubscriptionStatus(),
                'planTier' => $organization->plan_tier,
                'trialDaysRemaining' => $organization->trialDaysRemaining(),
                'endsAt' => ($organization->subscription_status === Organization::SUBSCRIPTION_TRIALING
                    ? $organization->trial_ends_at
                    : $organization->subscription_ends_at)?->toIso8601String(),
            ],
            'labels' => self::labelsFor($organization),
            'paymentMethods' => self::paymentMethodsFor($organization),
            'verticalConfig' => $dentalActive ? [
                'procedures' => DentalMetadata::PROCEDURES,
                'surfaces' => DentalMetadata::SURFACES,
                'medicalConditions' => DentalMetadata::MEDICAL_CONDITIONS,
                'allergies' => DentalMetadata::ALLERGIES,
                'hmoProviders' => DentalMetadata::HMO_PROVIDERS,
            ] : null,
        ];
    }

    /**
     * Validate optional client metadata according to the organization's active preset.
     *
     * @param  ?array<string, mixed>  $metadata
     * @return ?array<string, mixed>
     */
    public static function validateClientMetadata(Organization $organization, ?array $metadata): ?array
    {
        if ($metadata === null || $metadata === []) {
            return null;
        }

        if (app(ModuleAccessService::class)->isActive($organization, DentalPreset::KEY) && array_key_exists(DentalMetadata::KEY, $metadata)) {
            if ($metadata[DentalMetadata::KEY] === null) {
                unset($metadata[DentalMetadata::KEY]);

                return $metadata === [] ? null : $metadata;
            }

            $validatedDental = DentalMetadata::validateClient([
                DentalMetadata::KEY => $metadata[DentalMetadata::KEY],
            ]);

            return [
                ...$metadata,
                ...$validatedDental,
            ];
        }

        return $metadata;
    }

    /**
     * Validate optional service record metadata according to the organization's active preset.
     *
     * @param  ?array<string, mixed>  $metadata
     * @return ?array<string, mixed>
     */
    public static function validateServiceRecordMetadata(Organization $organization, ?array $metadata): ?array
    {
        if ($metadata === null || $metadata === []) {
            return null;
        }

        if (app(ModuleAccessService::class)->isActive($organization, DentalPreset::KEY) && array_key_exists(DentalMetadata::KEY, $metadata)) {
            if ($metadata[DentalMetadata::KEY] === null) {
                unset($metadata[DentalMetadata::KEY]);

                return $metadata === [] ? null : $metadata;
            }

            $validatedDental = DentalMetadata::validateServiceRecord([
                DentalMetadata::KEY => $metadata[DentalMetadata::KEY],
            ]);

            return [
                ...$metadata,
                ...$validatedDental,
            ];
        }

        return $metadata;
    }
}
