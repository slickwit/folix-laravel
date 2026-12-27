<?php

namespace App\Policies;

use App\Enums\WorkspacePermission;
use App\Models\Organization;
use App\Models\User;

/**
 * Inventory authorization reuses existing workspace permissions so no role re-sync is needed on deploy:
 * - operate (view, stock-in, adjust): any staff who can run services, payments, or manage the catalog.
 * - manage (create/edit/archive products, see cost & valuation): owners via service-catalog.manage.
 */
class ProductPolicy
{
    public function viewAny(User $user, Organization $organization): bool
    {
        return $this->operate($user, $organization);
    }

    public function operate(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ServiceCatalogManage, $organization)
            || $user->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $organization)
            || $user->hasWorkspacePermission(WorkspacePermission::PaymentsCreate, $organization);
    }

    public function manage(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ServiceCatalogManage, $organization);
    }
}
