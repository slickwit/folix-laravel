<?php

namespace App\Services;

use App\Models\CounterSale;
use App\Models\Payment;
use Illuminate\Validation\ValidationException;

final class PaymentVoidGuardService
{
    public function linkedCounterSaleMessage(Payment $payment): ?string
    {
        if ($payment->counter_sale_id === null) {
            return null;
        }

        $slipNumber = $payment->relationLoaded('counterSale')
            ? $payment->counterSale?->slip_number
            : CounterSale::query()->whereKey($payment->counter_sale_id)->value('slip_number');

        if (is_string($slipNumber) && $slipNumber !== '') {
            return "This payment was collected via Counter Checkout ({$slipNumber}). Void the slip from Counter Checkout instead so inventory and split tenders stay reconciled.";
        }

        return 'This payment was collected via Counter Checkout. Void the slip from Counter Checkout instead so inventory and split tenders stay reconciled.';
    }

    public function ensureNotLinkedToCounterSale(Payment $payment): void
    {
        $message = $this->linkedCounterSaleMessage($payment);

        if ($message !== null) {
            throw ValidationException::withMessages([
                'payment' => $message,
            ]);
        }
    }
}
