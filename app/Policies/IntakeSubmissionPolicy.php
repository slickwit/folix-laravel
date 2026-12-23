<?php

namespace App\Policies;

use App\Enums\WorkspacePermission;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\User;

class IntakeSubmissionPolicy
{
    public function viewAny(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ClientsManage, $organization);
    }

    public function print(User $user, IntakeSubmission $intakeSubmission): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::ClientsManage, $intakeSubmission->organization_id);
    }
}
