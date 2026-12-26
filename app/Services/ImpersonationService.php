<?php

namespace App\Services;

use App\Http\Middleware\ResolveWorkspaceOrganization;
use App\Models\Organization;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use App\Support\WorkspaceOrganization;
use Illuminate\Contracts\Session\Session;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Auth;
use Spatie\Permission\PermissionRegistrar;

/**
 * Session-based Super Admin "View As" impersonation service with dual-actor audit logging.
 */
final class ImpersonationService
{
    public const SESSION_IMPERSONATOR_ID = 'impersonation.impersonator_id';

    public const SESSION_ORGANIZATION_ID = 'impersonation.organization_id';

    public const SESSION_STARTED_AT = 'impersonation.started_at';

    private ?User $cachedImpersonator = null;

    private ?int $cachedImpersonatorId = null;

    public function __construct(
        private OrganizationContext $organizationContext,
    ) {}

    public function isImpersonating(): bool
    {
        $session = $this->session();

        if ($session === null) {
            return false;
        }

        $impersonatorId = $session->get(self::SESSION_IMPERSONATOR_ID);

        return is_numeric($impersonatorId) && (int) $impersonatorId > 0;
    }

    public function impersonator(): ?User
    {
        $session = $this->session();

        if ($session === null) {
            return null;
        }

        $rawId = $session->get(self::SESSION_IMPERSONATOR_ID);

        if (! is_numeric($rawId) || (int) $rawId <= 0) {
            return null;
        }

        $id = (int) $rawId;

        if ($this->cachedImpersonatorId === $id && $this->cachedImpersonator !== null) {
            return $this->cachedImpersonator;
        }

        $user = User::query()->find($id);

        if (! $user instanceof User || ! $user->isSuperAdmin()) {
            return null;
        }

        $this->cachedImpersonatorId = $id;
        $this->cachedImpersonator = $user;

        return $user;
    }

    public function start(User $impersonator, Organization $organization, User $target): void
    {
        if (! $impersonator->isSuperAdmin() || $this->isImpersonating()) {
            abort(403, 'Only a non-impersonating super admin can start View As.');
        }

        if ($target->isSuperAdmin()) {
            abort(403, 'Impersonating another super admin is not allowed.');
        }

        if (! $target->isActive()) {
            abort(422, 'Cannot view as a deactivated user. Activate the account first.');
        }

        $targetRole = $target->roleInOrganization($organization);

        if ($targetRole === null) {
            abort(403, 'The selected user does not belong to this organization.');
        }

        $session = $this->requireSession();

        $this->organizationContext->run($organization->id, static function () use ($impersonator, $organization, $target, $targetRole): void {
            AuditLog::record(
                'impersonation',
                'started',
                "Super Admin {$impersonator->name} started viewing as {$target->name} ({$targetRole}).",
                $target,
                [
                    'organization_id' => $organization->id,
                    'impersonator_id' => $impersonator->id,
                    'impersonator_name' => $impersonator->name,
                    'target_user_id' => $target->id,
                    'target_user_name' => $target->name,
                    'target_role' => $targetRole,
                ],
                causer: $impersonator,
            );
        });

        Auth::guard('web')->login($target);

        $session->put(self::SESSION_IMPERSONATOR_ID, $impersonator->id);
        $session->put(self::SESSION_ORGANIZATION_ID, $organization->id);
        $session->put(self::SESSION_STARTED_AT, now()->toIso8601String());
        $session->put(ResolveWorkspaceOrganization::SESSION_KEY, $organization->id);

        $this->cachedImpersonatorId = $impersonator->id;
        $this->cachedImpersonator = $impersonator;

        app(PermissionRegistrar::class)->setPermissionsTeamId($organization->id);
        $target->unsetRelation('roles')->unsetRelation('permissions');
    }

    public function leave(): User
    {
        $session = $this->requireSession();

        if (! $this->isImpersonating()) {
            abort(403, 'No active View As session found.');
        }

        $impersonator = $this->impersonator();

        if (! $impersonator instanceof User) {
            $this->clearSessionState($session);
            abort(403, 'Invalid impersonator session.');
        }

        $currentUser = Auth::guard('web')->user();
        $targetUser = $currentUser instanceof User ? $currentUser : null;
        $organizationId = $session->get(self::SESSION_ORGANIZATION_ID);
        if (! is_string($organizationId) || $organizationId === '') {
            $organizationId = $session->get(ResolveWorkspaceOrganization::SESSION_KEY);
        }

        $targetRole = ($targetUser !== null && is_string($organizationId) && $organizationId !== '')
            ? $targetUser->roleInOrganization($organizationId)
            : null;

        // Clear impersonation keys before logging 'ended' so the ended entry itself
        // records the super admin directly as causer without redundant self-attribution.
        $this->clearSessionState($session);
        $session->forget(ResolveWorkspaceOrganization::SESSION_KEY);

        if (is_string($organizationId) && $organizationId !== '') {
            $this->organizationContext->run($organizationId, static function () use ($impersonator, $organizationId, $targetUser, $targetRole): void {
                AuditLog::record(
                    'impersonation',
                    'ended',
                    $targetUser instanceof User
                        ? "Super Admin {$impersonator->name} exited viewing as {$targetUser->name}."
                        : "Super Admin {$impersonator->name} exited View As.",
                    $targetUser,
                    array_filter([
                        'organization_id' => $organizationId,
                        'impersonator_id' => $impersonator->id,
                        'impersonator_name' => $impersonator->name,
                        'target_user_id' => $targetUser?->id,
                        'target_user_name' => $targetUser?->name,
                        'target_role' => $targetRole,
                    ], static fn (mixed $v): bool => $v !== null),
                    causer: $impersonator,
                );
            });
        }

        Auth::guard('web')->login($impersonator);

        $this->organizationContext->clear();
        app(PermissionRegistrar::class)->setPermissionsTeamId(null);
        $impersonator->unsetRelation('roles')->unsetRelation('permissions');

        if ($targetUser instanceof User) {
            $targetUser->unsetRelation('roles')->unsetRelation('permissions');
        }

        return $impersonator;
    }

    public function clearIfPresent(): void
    {
        $session = $this->session();

        if ($session !== null) {
            $this->clearSessionState($session);
        }
    }

    /**
     * @return ?array{
     *     active: true,
     *     impersonator_name: string,
     *     target_user_name: string,
     *     target_user_email: string,
     *     target_role: string,
     *     organization_name: string
     * }
     */
    public function contextForFrontend(): ?array
    {
        if (! $this->isImpersonating()) {
            return null;
        }

        $impersonator = $this->impersonator();
        $target = Auth::guard('web')->user();

        if (! $impersonator instanceof User || ! $target instanceof User) {
            return null;
        }

        $session = $this->session();
        $organizationId = $session?->get(self::SESSION_ORGANIZATION_ID);
        $organization = app(WorkspaceOrganization::class)->model();

        if ($organization === null && is_string($organizationId) && $organizationId !== '') {
            $organization = Organization::query()->find($organizationId);
        }

        $resolvedOrgId = $organization->id ?? (is_string($organizationId) ? $organizationId : '');
        $targetRole = $resolvedOrgId !== ''
            ? ($target->roleInOrganization($resolvedOrgId) ?? 'member')
            : 'member';

        return [
            'active' => true,
            'impersonator_name' => $impersonator->name,
            'target_user_name' => $target->name,
            'target_user_email' => $target->email,
            'target_role' => $targetRole,
            'organization_name' => $organization !== null ? $organization->name : 'Workspace',
        ];
    }

    /**
     * Merge dual-actor support attribution into an Activity record's properties when impersonating.
     *
     * @param  Collection<string, mixed>|array<string, mixed>|null  $properties
     * @return Collection<string, mixed>
     */
    public function mergeAttributionProperties(Collection|array|null $properties): Collection
    {
        $existing = $properties instanceof Collection
            ? $properties->all()
            : (is_array($properties) ? $properties : []);

        if (! $this->isImpersonating()) {
            return collect($existing);
        }

        $impersonator = $this->impersonator();

        if (! $impersonator instanceof User) {
            return collect($existing);
        }

        return collect([
            'impersonated_by_user_id' => $impersonator->id,
            'impersonated_by_name' => $impersonator->name,
            ...$existing,
        ]);
    }

    private function clearSessionState(Session $session): void
    {
        $session->forget([
            self::SESSION_IMPERSONATOR_ID,
            self::SESSION_ORGANIZATION_ID,
            self::SESSION_STARTED_AT,
            'impersonation',
        ]);

        $this->cachedImpersonator = null;
        $this->cachedImpersonatorId = null;
    }

    private function session(): ?Session
    {
        if (! app()->bound('request')) {
            return null;
        }

        $request = request();

        if (! $request->hasSession()) {
            return null;
        }

        return $request->session();
    }

    private function requireSession(): Session
    {
        $session = $this->session();

        if ($session === null) {
            abort(500, 'Session store is not available.');
        }

        return $session;
    }
}
