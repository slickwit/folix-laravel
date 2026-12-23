<?php

namespace App\Support;

final class BillingBalance
{
    public const STATUS_NO_CHARGE = 'no_charge';

    public const STATUS_PAID = 'paid';

    public const STATUS_PARTIAL = 'partial';

    public const STATUS_UNPAID = 'unpaid';

    /**
     * @return array{
     *     billedAmountMinor: ?int,
     *     confirmedPaidMinor: int,
     *     pendingAmountMinor: int,
     *     balanceDueMinor: int,
     *     billingStatus: string,
     * }
     */
    public static function forServiceRecord(
        ?int $billedAmountMinor,
        int $confirmedPaidMinor,
        int $pendingAmountMinor,
    ): array {
        $hasCharge = $billedAmountMinor !== null && $billedAmountMinor > 0;
        $balanceDueMinor = $hasCharge ? max(0, $billedAmountMinor - $confirmedPaidMinor) : 0;

        if (! $hasCharge) {
            $status = self::STATUS_NO_CHARGE;
        } elseif ($balanceDueMinor === 0) {
            $status = self::STATUS_PAID;
        } elseif ($confirmedPaidMinor > 0) {
            $status = self::STATUS_PARTIAL;
        } else {
            $status = self::STATUS_UNPAID;
        }

        return [
            'billedAmountMinor' => $billedAmountMinor,
            'confirmedPaidMinor' => $confirmedPaidMinor,
            'pendingAmountMinor' => $pendingAmountMinor,
            'balanceDueMinor' => $balanceDueMinor,
            'billingStatus' => $status,
        ];
    }
}
