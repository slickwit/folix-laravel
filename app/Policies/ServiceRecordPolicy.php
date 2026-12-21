<?php

namespace App\Policies;

use App\Enums\WorkspacePermission;
use App\Models\ServiceRecord;
use App\Models\User;

class ServiceRecordPolicy
{
    public function printSummary(User $user, ServiceRecord $serviceRecord): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $serviceRecord->organization_id);
    }

    public function manageFollowUp(User $user, ServiceRecord $serviceRecord): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $serviceRecord->organization_id);
    }
}
