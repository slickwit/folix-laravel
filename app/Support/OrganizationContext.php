<?php

namespace App\Support;

use Closure;
use Spatie\Permission\PermissionRegistrar;

/**
 * Holds the active tenant identifier for the current request or job.
 * Middleware should set this after resolving and authorizing an organization.
 */
final class OrganizationContext
{
    private int|string|null $organizationId = null;

    public function set(int|string|null $organizationId): void
    {
        $this->organizationId = $organizationId;
        $this->syncPermissionTeam();
    }

    public function id(): int|string|null
    {
        return $this->organizationId;
    }

    public function clear(): void
    {
        $this->organizationId = null;
        $this->syncPermissionTeam();
    }

    /**
     * Run a callback inside an organization and restore the previous context afterwards.
     * Only call this after the caller has established that access to the organization is allowed.
     *
     * @template TResult
     *
     * @param  Closure(): TResult  $callback
     * @return TResult
     */
    public function run(int|string $organizationId, Closure $callback): mixed
    {
        $previousOrganizationId = $this->organizationId;
        $this->organizationId = $organizationId;
        $this->syncPermissionTeam();

        try {
            return $callback();
        } finally {
            $this->organizationId = $previousOrganizationId;
            $this->syncPermissionTeam();
        }
    }

    private function syncPermissionTeam(): void
    {
        if (app()->bound(PermissionRegistrar::class)) {
            app(PermissionRegistrar::class)->setPermissionsTeamId($this->organizationId);
        }
    }
}
