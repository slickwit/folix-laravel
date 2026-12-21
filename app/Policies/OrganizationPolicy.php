<?php

namespace App\Policies;

use App\Models\Organization;
use App\Models\User;

class OrganizationPolicy
{
    public function manageSettings(User $user, Organization $organization): bool
    {
        return $user->isOwnerOf($organization);
    }

    public function manageTeam(User $user, Organization $organization): bool
    {
        return $user->isOwnerOf($organization);
    }
}
