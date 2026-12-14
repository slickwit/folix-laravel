<?php

namespace App\Support;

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
}
