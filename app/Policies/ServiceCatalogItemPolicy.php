<?php

namespace App\Policies;

use App\Enums\WorkspacePermission;
use App\Models\Organization;
use App\Models\User;

class ServiceCatalogItemPolicy
{
    public function viewAny(User $user, Organization $organization): bool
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
