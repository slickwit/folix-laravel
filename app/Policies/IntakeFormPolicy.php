<?php

namespace App\Policies;

use App\Enums\WorkspacePermission;
use App\Models\IntakeForm;
use App\Models\User;
use App\Support\WorkspaceOrganization;

class IntakeFormPolicy
{
    public function viewAny(User $user): bool
    {
        return $this->isActiveOwner($user);
    }

    public function create(User $user): bool
    {
        return $this->isActiveOwner($user);
    }

    public function update(User $user, IntakeForm $intakeForm): bool
    {
        return $this->isActiveOwner($user, $intakeForm);
    }

    public function publish(User $user, IntakeForm $intakeForm): bool
    {
        return $this->isActiveOwner($user, $intakeForm);
    }

    public function close(User $user, IntakeForm $intakeForm): bool
    {
        return $this->isActiveOwner($user, $intakeForm);
    }

    public function reopen(User $user, IntakeForm $intakeForm): bool
    {
        return $this->isActiveOwner($user, $intakeForm);
    }

    private function isActiveOwner(User $user, ?IntakeForm $intakeForm = null): bool
    {
        $organization = app(WorkspaceOrganization::class)->model();

        if ($organization === null) {
            return false;
        }

        if ($intakeForm !== null && $intakeForm->organization_id !== $organization->id) {
            return false;
        }

        return $user->hasWorkspacePermission(WorkspacePermission::IntakeFormsManage, $organization);
    }
}
