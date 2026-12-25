<?php

namespace App\Services;

use InvalidArgumentException;

final class DiscountCalculatorService
{
    public const TYPE_NONE = 'none';

    public const TYPE_FIXED = 'fixed';

    public const TYPE_PERCENTAGE = 'percentage';

    public const TYPE_SENIOR_CITIZEN = 'senior_citizen';

    public const TYPE_PWD = 'pwd';

    /**
     * @var list<string>
     */
    public const TYPES = [
        self::TYPE_NONE,
        self::TYPE_FIXED,
        self::TYPE_PERCENTAGE,
        self::TYPE_SENIOR_CITIZEN,
        self::TYPE_PWD,
    ];

    /**
     * @var list<string>
     */
    public const STATUTORY_TYPES = [
        self::TYPE_SENIOR_CITIZEN,
        self::TYPE_PWD,
    ];

    /**
     * Compute deterministic integer-centavo discount breakdown using half-up rounding.
     *
     * For `fixed`, `$discountValue` is in major currency units (e.g. `200.50` = ₱200.50).
     * For `percentage`, `$discountValue` is the percentage rate (e.g. `10` = 10%).
     * For `senior_citizen` and `pwd`, 20% is always applied (after removing 12% VAT if VAT-registered).
     *
     * @return array{
     *     gross_amount_minor: int,
     *     discount_type: string,
     *     discount_value: ?float,
     *     vat_exempt_base_minor: int,
     *     vat_exempt_amount_minor: int,
     *     discount_amount_minor: int,
     *     net_amount_minor: int,
     *     is_vat_exempt_applied: bool,
     *     discount_id_number: ?string,
     *     discount_reason: ?string
     * }
     */
    public function calculate(
        int $grossAmountMinor,
        string $discountType,
        ?float $discountValue,
        bool $isVatRegistered,
        ?string $discountIdNumber = null,
        ?string $discountReason = null,
    ): array {
        $gross = max(0, $grossAmountMinor);
        $type = in_array($discountType, self::TYPES, true) ? $discountType : self::TYPE_NONE;

        if ($type === self::TYPE_NONE || $gross === 0) {
            return [
                'gross_amount_minor' => $gross,
                'discount_type' => $gross === 0 && $type !== self::TYPE_NONE ? $type : self::TYPE_NONE,
                'discount_value' => $gross === 0 && in_array($type, self::STATUTORY_TYPES, true) ? 20.0 : null,
                'vat_exempt_base_minor' => $gross,
                'vat_exempt_amount_minor' => 0,
                'discount_amount_minor' => 0,
                'net_amount_minor' => $gross,
                'is_vat_exempt_applied' => false,
                'discount_id_number' => in_array($type, self::STATUTORY_TYPES, true) ? $this->cleanNullable($discountIdNumber) : null,
                'discount_reason' => null,
            ];
        }

        if ($type === self::TYPE_FIXED) {
            $fixedMinor = $this->majorToMinorHalfUp($discountValue ?? 0.0);

            if ($fixedMinor < 0) {
                throw new InvalidArgumentException('Fixed discount amount cannot be negative.');
            }

            if ($fixedMinor > $gross) {
                throw new InvalidArgumentException('Fixed discount amount cannot exceed the gross fee.');
            }

            return [
                'gross_amount_minor' => $gross,
                'discount_type' => self::TYPE_FIXED,
                'discount_value' => round($fixedMinor / 100, 2, PHP_ROUND_HALF_UP),
                'vat_exempt_base_minor' => $gross,
                'vat_exempt_amount_minor' => 0,
                'discount_amount_minor' => $fixedMinor,
                'net_amount_minor' => $gross - $fixedMinor,
                'is_vat_exempt_applied' => false,
                'discount_id_number' => null,
                'discount_reason' => $this->cleanNullable($discountReason),
            ];
        }

        if ($type === self::TYPE_PERCENTAGE) {
            $rate = round((float) ($discountValue ?? 0.0), 2, PHP_ROUND_HALF_UP);

            if ($rate < 0 || $rate > 100) {
                throw new InvalidArgumentException('Percentage discount must be between 0 and 100.');
            }

            $discountMinor = (int) round(($gross * $rate) / 100, 0, PHP_ROUND_HALF_UP);
            $discountMinor = min($gross, max(0, $discountMinor));

            return [
                'gross_amount_minor' => $gross,
                'discount_type' => self::TYPE_PERCENTAGE,
                'discount_value' => $rate,
                'vat_exempt_base_minor' => $gross,
                'vat_exempt_amount_minor' => 0,
                'discount_amount_minor' => $discountMinor,
                'net_amount_minor' => $gross - $discountMinor,
                'is_vat_exempt_applied' => false,
                'discount_id_number' => null,
                'discount_reason' => $this->cleanNullable($discountReason),
            ];
        }

        // Statutory discounts: senior_citizen (RA 9994) and pwd (RA 10754).
        if ($isVatRegistered) {
            $vatExemptBaseMinor = (int) round($gross / 1.12, 0, PHP_ROUND_HALF_UP);
            $vatExemptAmountMinor = $gross - $vatExemptBaseMinor;
            $discountMinor = (int) round($vatExemptBaseMinor * 0.20, 0, PHP_ROUND_HALF_UP);
            $netMinor = $vatExemptBaseMinor - $discountMinor;

            return [
                'gross_amount_minor' => $gross,
                'discount_type' => $type,
                'discount_value' => 20.0,
                'vat_exempt_base_minor' => $vatExemptBaseMinor,
                'vat_exempt_amount_minor' => $vatExemptAmountMinor,
                'discount_amount_minor' => $discountMinor,
                'net_amount_minor' => max(0, $netMinor),
                'is_vat_exempt_applied' => true,
                'discount_id_number' => $this->cleanNullable($discountIdNumber),
                'discount_reason' => null,
            ];
        }

        // Non-VAT organization: straight 20% discount.
        $discountMinor = (int) round($gross * 0.20, 0, PHP_ROUND_HALF_UP);
        $netMinor = $gross - $discountMinor;

        return [
            'gross_amount_minor' => $gross,
            'discount_type' => $type,
            'discount_value' => 20.0,
            'vat_exempt_base_minor' => $gross,
            'vat_exempt_amount_minor' => 0,
            'discount_amount_minor' => $discountMinor,
            'net_amount_minor' => max(0, $netMinor),
            'is_vat_exempt_applied' => false,
            'discount_id_number' => $this->cleanNullable($discountIdNumber),
            'discount_reason' => null,
        ];
    }

    public static function badgeLabel(string $discountType, ?float $discountValue, int $discountAmountMinor, string $currency = 'PHP'): ?string
    {
        return match ($discountType) {
            self::TYPE_SENIOR_CITIZEN => 'SC 20%',
            self::TYPE_PWD => 'PWD 20%',
            self::TYPE_PERCENTAGE => ($discountValue !== null ? rtrim(rtrim(number_format($discountValue, 2, '.', ''), '0'), '.').'% Off' : 'Discount'),
            self::TYPE_FIXED => '-'.($currency === 'PHP' ? '₱' : $currency.' ').number_format($discountAmountMinor / 100, 2),
            default => null,
        };
    }

    private function majorToMinorHalfUp(float $amount): int
    {
        return (int) round($amount * 100, 0, PHP_ROUND_HALF_UP);
    }

    private function cleanNullable(?string $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }
}
