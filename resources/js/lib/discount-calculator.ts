export type DiscountType =
    'none' | 'fixed' | 'percentage' | 'senior_citizen' | 'pwd';

export type DiscountCalculation = {
    grossAmountMinor: number;
    discountType: DiscountType;
    discountValue: number | null;
    vatExemptBaseMinor: number;
    vatExemptAmountMinor: number;
    discountAmountMinor: number;
    netAmountMinor: number;
    isVatExemptApplied: boolean;
};

export const DISCOUNT_OPTIONS: { value: DiscountType; label: string }[] = [
    { value: 'none', label: 'None' },
    { value: 'fixed', label: 'Fixed Amount (₱)' },
    { value: 'percentage', label: 'Percentage (%)' },
    { value: 'senior_citizen', label: 'Senior Citizen (20%)' },
    { value: 'pwd', label: 'PWD (20%)' },
];

/**
 * Deterministic half-up rounding matching PHP's `PHP_ROUND_HALF_UP`.
 */
function roundHalfUp(value: number): number {
    return Math.floor(value + 0.5 + Number.EPSILON);
}

export function parseMajorToMinorHalfUp(
    raw: string | number | null | undefined,
): number {
    if (raw === null || raw === undefined || raw === '') {
        return 0;
    }

    const parsed =
        typeof raw === 'number'
            ? raw
            : Number.parseFloat(String(raw).replace(/,/g, '').trim());

    if (!Number.isFinite(parsed) || parsed <= 0) {
        return 0;
    }

    return roundHalfUp(parsed * 100);
}

export function getDiscountValidationError({
    grossAmountMinor,
    discountType,
    rawDiscountValue,
}: {
    grossAmountMinor: number;
    discountType: DiscountType;
    rawDiscountValue: string | number | null | undefined;
}): string | null {
    if (discountType !== 'fixed' && discountType !== 'percentage') {
        return null;
    }

    const rawString =
        rawDiscountValue === null || rawDiscountValue === undefined
            ? ''
            : String(rawDiscountValue).trim();

    if (rawString === '') {
        return null;
    }

    const parsed = Number.parseFloat(rawString);
    if (!Number.isFinite(parsed)) {
        return discountType === 'fixed'
            ? 'Enter a valid fixed discount amount.'
            : 'Enter a valid percentage between 0 and 100.';
    }

    if (discountType === 'fixed') {
        if (parsed < 0) {
            return 'Fixed discount cannot be negative.';
        }
        const fixedMinor = roundHalfUp(parsed * 100);
        if (fixedMinor > Math.max(0, Math.round(grossAmountMinor))) {
            return 'Fixed discount cannot exceed the gross fee.';
        }
        return null;
    }

    if (parsed < 0 || parsed > 100) {
        return 'Percentage must be between 0 and 100.';
    }

    return null;
}

export function calculateDiscount({
    grossAmountMinor,
    discountType,
    discountValue,
    isVatRegistered,
}: {
    grossAmountMinor: number;
    discountType: DiscountType;
    discountValue: number | null;
    isVatRegistered: boolean;
}): DiscountCalculation {
    const gross = Math.max(0, Math.round(grossAmountMinor));

    if (discountType === 'none' || gross === 0) {
        return {
            grossAmountMinor: gross,
            discountType,
            discountValue:
                gross === 0 &&
                (discountType === 'senior_citizen' || discountType === 'pwd')
                    ? 20
                    : null,
            vatExemptBaseMinor: gross,
            vatExemptAmountMinor: 0,
            discountAmountMinor: 0,
            netAmountMinor: gross,
            isVatExemptApplied: false,
        };
    }

    if (discountType === 'fixed') {
        const fixedMinor = Math.min(
            gross,
            parseMajorToMinorHalfUp(discountValue ?? 0),
        );

        return {
            grossAmountMinor: gross,
            discountType: 'fixed',
            discountValue: fixedMinor / 100,
            vatExemptBaseMinor: gross,
            vatExemptAmountMinor: 0,
            discountAmountMinor: fixedMinor,
            netAmountMinor: gross - fixedMinor,
            isVatExemptApplied: false,
        };
    }

    if (discountType === 'percentage') {
        const rate = Math.min(100, Math.max(0, Number(discountValue ?? 0)));
        const discountMinor = Math.min(
            gross,
            Math.max(0, roundHalfUp((gross * rate) / 100)),
        );

        return {
            grossAmountMinor: gross,
            discountType: 'percentage',
            discountValue: rate,
            vatExemptBaseMinor: gross,
            vatExemptAmountMinor: 0,
            discountAmountMinor: discountMinor,
            netAmountMinor: gross - discountMinor,
            isVatExemptApplied: false,
        };
    }

    // Statutory discounts: senior_citizen (RA 9994) and pwd (RA 10754).
    if (isVatRegistered) {
        const vatExemptBaseMinor = roundHalfUp(gross / 1.12);
        const vatExemptAmountMinor = gross - vatExemptBaseMinor;
        const discountAmountMinor = roundHalfUp(vatExemptBaseMinor * 0.2);

        return {
            grossAmountMinor: gross,
            discountType,
            discountValue: 20,
            vatExemptBaseMinor,
            vatExemptAmountMinor,
            discountAmountMinor,
            netAmountMinor: Math.max(
                0,
                vatExemptBaseMinor - discountAmountMinor,
            ),
            isVatExemptApplied: true,
        };
    }

    const discountAmountMinor = roundHalfUp(gross * 0.2);

    return {
        grossAmountMinor: gross,
        discountType,
        discountValue: 20,
        vatExemptBaseMinor: gross,
        vatExemptAmountMinor: 0,
        discountAmountMinor,
        netAmountMinor: Math.max(0, gross - discountAmountMinor),
        isVatExemptApplied: false,
    };
}

export function formatDiscountBadgeLabel(
    discountType: string | null | undefined,
    discountValue: number | null | undefined,
    discountAmountMinor: number,
    currency = 'PHP',
): string | null {
    switch (discountType) {
        case 'senior_citizen':
            return 'SC 20%';
        case 'pwd':
            return 'PWD 20%';
        case 'percentage': {
            if (discountValue === null || discountValue === undefined) {
                return 'Discount';
            }
            const clean = Number(discountValue)
                .toFixed(2)
                .replace(/\.?0+$/, '');
            return `${clean}% Off`;
        }
        case 'fixed': {
            const prefix = currency === 'PHP' ? '₱' : `${currency} `;
            return `-${prefix}${(discountAmountMinor / 100).toLocaleString(
                undefined,
                {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                },
            )}`;
        }
        default:
            return null;
    }
}
