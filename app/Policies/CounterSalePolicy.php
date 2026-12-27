<?php

namespace App\Policies;

use App\Enums\WorkspacePermission;
use App\Models\Organization;
use App\Models\User;

class CounterSalePolicy
{
    public function viewAny(User $user, Organization $organization): bool
    {
        return $this->operate($user, $organization);
    }

    public function operate(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::PaymentsCreate, $organization)
            || $user->hasWorkspacePermission(WorkspacePermission::ServiceCatalogManage, $organization);
    }

    public function void(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::PaymentsVoid, $organization);
    }
}
