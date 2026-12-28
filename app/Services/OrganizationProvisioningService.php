<?php

namespace App\Services;

use App\Enums\OrganizationRole;
use App\Models\Organization;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use App\Support\RolePermissionSync;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Spatie\Permission\PermissionRegistrar;

final class OrganizationProvisioningService
{
    public function __construct(
        private readonly ModuleAccessService $modules,
    ) {}

    /**
     * @param  array<string, mixed>  $auditMetadata
     * @return array{organization: Organization, owner: User}
     */
    public function provisionWorkspace(
        string $organizationName,
        string $ownerName,
        string $ownerEmail,
        string $plainPassword,
        bool $mustChangePassword = false,
        int $trialDurationDays = 30,
        ?User $actor = null,
        array $auditMetadata = [],
    ): array {
        $trimmedOrganizationName = trim($organizationName);
        $trimmedOwnerName = trim($ownerName);
        $normalizedEmail = strtolower(trim($ownerEmail));
        $durationDays = max(7, $trialDurationDays);

        /** @var array{organization: Organization, owner: User} $result */
        $result = DB::transaction(function () use (
            $trimmedOrganizationName,
            $trimmedOwnerName,
            $normalizedEmail,
            $plainPassword,
            $mustChangePassword,
            $durationDays,
            $actor,
            $auditMetadata,
        ): array {
            $slugBase = Str::slug($trimmedOrganizationName) ?: 'workspace';

            $organization = Organization::query()->create([
                'name' => $trimmedOrganizationName,
                'slug' => $slugBase.'-'.Str::lower(Str::random(6)),
                'timezone' => 'Asia/Manila',
                'default_currency' => 'PHP',
                'onboarding_completed_at' => null,
                'plan_tier' => Organization::PLAN_FREE_TRIAL,
                'subscription_status' => Organization::SUBSCRIPTION_PENDING_TRIAL,
                'trial_duration_days' => $durationDays,
                'entitled_modules' => $this->modules->defaultEntitledAddonKeys(),
                'enabled_modules' => $this->modules->defaultEnabledModuleKeys(),
                'metadata' => null,
            ]);

            $owner = User::query()->create([
                'name' => $trimmedOwnerName,
                'email' => $normalizedEmail,
                'password' => Hash::make($plainPassword),
            ]);

            $owner->forceFill([
                'email_verified_at' => now(),
                'must_change_password' => $mustChangePassword,
            ])->save();

            $organization->users()->attach($owner->id, ['role' => OrganizationRole::Owner->value]);

            $registrar = app(PermissionRegistrar::class);
            $previousTeamId = $registrar->getPermissionsTeamId();

            try {
                RolePermissionSync::syncCatalog();
                $registrar->setPermissionsTeamId($organization->id);
                $owner->unsetRelation('roles')->unsetRelation('permissions');
                $owner->assignRole(OrganizationRole::Owner->value);
            } finally {
                $registrar->setPermissionsTeamId($previousTeamId);
                $owner->unsetRelation('roles')->unsetRelation('permissions');
            }

            $properties = array_merge([
                'owner_email' => $owner->email,
                'trial_duration_days' => $durationDays,
                'plan_tier' => Organization::PLAN_FREE_TRIAL,
            ], $auditMetadata);

            app(OrganizationContext::class)->run($organization->id, static function () use ($organization, $owner, $properties, $actor): void {
                AuditLog::record(
                    'organization',
                    'provisioned',
                    "Provisioned workspace {$organization->name} for {$owner->email}.",
                    $organization,
                    $properties,
                    causer: $actor ?? $owner,
                );
            });

            return [
                'organization' => $organization,
                'owner' => $owner,
            ];
        });

        return $result;
    }
}
