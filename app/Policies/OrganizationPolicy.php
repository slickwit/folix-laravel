<?php

namespace App\Policies;

use App\Enums\WorkspacePermission;
use App\Models\Organization;
use App\Models\User;

class OrganizationPolicy
{
    public function manageSettings(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::OrganizationManage, $organization);
    }

    public function manageTeam(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::TeamManage, $organization);
    }

    public function viewActivityLog(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ActivityLogView, $organization);
    }

    public function viewReports(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ReportsView, $organization);
    }
}
