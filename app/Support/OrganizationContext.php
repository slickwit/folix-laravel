<?php

namespace App\Support;

use Closure;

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
    }

    public function id(): int|string|null
    {
        return $this->organizationId;
    }

    public function clear(): void
    {
        $this->organizationId = null;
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

        try {
            return $callback();
        } finally {
            $this->organizationId = $previousOrganizationId;
        }
    }
}
