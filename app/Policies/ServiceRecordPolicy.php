<?php

namespace App\Policies;

use App\Enums\WorkspacePermission;
use App\Models\Organization;
use App\Models\ServiceRecord;
use App\Models\User;

class ServiceRecordPolicy
{
    public function viewAny(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $organization);
    }

    public function printSummary(User $user, ServiceRecord $serviceRecord): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $serviceRecord->organization_id);
    }

    public function manageFollowUp(User $user, ServiceRecord $serviceRecord): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $serviceRecord->organization_id);
    }

    public function viewAttachments(User $user, ServiceRecord $serviceRecord): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $serviceRecord->organization_id);
    }

    public function manageAttachments(User $user, ServiceRecord $serviceRecord): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $serviceRecord->organization_id);
    }
}
