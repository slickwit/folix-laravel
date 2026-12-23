<?php

namespace App\Policies;

use App\Enums\WorkspacePermission;
use App\Models\Appointment;
use App\Models\Organization;
use App\Models\User;

class AppointmentPolicy
{
    public function viewAny(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization);
    }

    public function manage(User $user, Appointment $appointment): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $appointment->organization_id);
    }
}
