<?php

namespace App\Policies;

use App\Enums\WorkspacePermission;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\User;

class PaymentPolicy
{
    public function viewAny(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::PaymentsCreate, $organization)
            || $user->hasWorkspacePermission(WorkspacePermission::PaymentsConfirm, $organization)
            || $user->hasWorkspacePermission(WorkspacePermission::PaymentsVoid, $organization);
    }

    public function create(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::PaymentsCreate, $organization);
    }

    public function update(User $user, Payment $payment): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::PaymentsCreate, $payment->organization_id)
            || $user->hasWorkspacePermission(WorkspacePermission::PaymentsConfirm, $payment->organization_id);
    }

    public function confirm(User $user, Payment $payment): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::PaymentsConfirm, $payment->organization_id);
    }

    public function void(User $user, Payment $payment): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::PaymentsVoid, $payment->organization_id);
    }

    public function replace(User $user, Payment $payment): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::PaymentsVoid, $payment->organization_id);
    }

    public function printSummary(User $user, Payment $payment): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::PaymentsCreate, $payment->organization_id);
    }

    public function export(User $user, Organization $organization): bool
    {
        return $user->hasWorkspacePermission(WorkspacePermission::PaymentsCreate, $organization);
    }
}
