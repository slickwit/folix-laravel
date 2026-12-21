<?php

namespace App\Policies;

use App\Models\Payment;
use App\Models\User;

class PaymentPolicy
{
    public function void(User $user, Payment $payment): bool
    {
        return $user->isOwnerOf($payment->organization_id);
    }

    public function replace(User $user, Payment $payment): bool
    {
        return $user->isOwnerOf($payment->organization_id);
    }
}
