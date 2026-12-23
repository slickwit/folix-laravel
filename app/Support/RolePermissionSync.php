<?php

namespace App\Support;

use App\Enums\OrganizationRole;
use App\Enums\WorkspacePermission;
use App\Models\Organization;
use App\Models\User;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

/**
 * Deterministic synchronizer for global role templates and per-organization Spatie team assignments.
 */
final class RolePermissionSync
{
    public const GUARD = 'web';

    /**
     * @return list<string>
     */
    public static function permissionsForRole(OrganizationRole $role): array
    {
        return match ($role) {
            OrganizationRole::Owner => WorkspacePermission::values(),
            OrganizationRole::Staff => [
                WorkspacePermission::ClientsManage->value,
                WorkspacePermission::ServiceRecordsManage->value,
                WorkspacePermission::PaymentsCreate->value,
                WorkspacePermission::PaymentsConfirm->value,
                WorkspacePermission::AppointmentsManage->value,
            ],
        };
    }

    public static function syncCatalog(): void
    {
        $registrar = app(PermissionRegistrar::class);
        $previousTeamId = $registrar->getPermissionsTeamId();
        $registrar->setPermissionsTeamId(null);

        try {
            foreach (WorkspacePermission::cases() as $permission) {
                Permission::findOrCreate($permission->value, self::GUARD);
            }

            foreach (OrganizationRole::cases() as $role) {
                $roleModel = Role::query()->firstOrCreate([
                    'name' => $role->value,
                    'guard_name' => self::GUARD,
                    'organization_id' => null,
                ]);

                $roleModel->syncPermissions(self::permissionsForRole($role));
            }
        } finally {
            $registrar->setPermissionsTeamId($previousTeamId);
            $registrar->forgetCachedPermissions();
        }
    }

    public static function assignRoleForOrganization(
        User $user,
        Organization|string $organization,
        OrganizationRole|string $role,
    ): void {
        $organizationId = $organization instanceof Organization
            ? $organization->id
            : $organization;

        $normalizedRole = ($role === OrganizationRole::Owner || $role === OrganizationRole::Owner->value)
            ? OrganizationRole::Owner
            : OrganizationRole::Staff;

        $roleModel = self::globalRoleTemplate($normalizedRole);
        $registrar = app(PermissionRegistrar::class);
        $previousTeamId = $registrar->getPermissionsTeamId();
        $registrar->setPermissionsTeamId($organizationId);

        try {
            $user->unsetRelation('roles')->unsetRelation('permissions');
            $user->syncRoles([$roleModel]);
            $user->unsetRelation('roles')->unsetRelation('permissions');
        } finally {
            $registrar->setPermissionsTeamId($previousTeamId);
        }
    }

    public static function revokeRolesForOrganization(User $user, Organization|string $organization): void
    {
        $organizationId = $organization instanceof Organization
            ? $organization->id
            : $organization;

        $registrar = app(PermissionRegistrar::class);
        $previousTeamId = $registrar->getPermissionsTeamId();
        $registrar->setPermissionsTeamId($organizationId);

        try {
            $user->unsetRelation('roles')->unsetRelation('permissions');
            $user->syncRoles([]);
            $user->unsetRelation('roles')->unsetRelation('permissions');
        } finally {
            $registrar->setPermissionsTeamId($previousTeamId);
        }
    }

    private static function globalRoleTemplate(OrganizationRole $role): Role
    {
        $existing = Role::query()
            ->where('name', $role->value)
            ->where('guard_name', self::GUARD)
            ->whereNull('organization_id')
            ->first();

        if ($existing instanceof Role) {
            return $existing;
        }

        self::syncCatalog();

        return Role::query()
            ->where('name', $role->value)
            ->where('guard_name', self::GUARD)
            ->whereNull('organization_id')
            ->firstOrFail();
    }
}
