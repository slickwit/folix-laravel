/**
 * Local Philippine phone number formatting and search normalization utilities.
 *
 * Enforces numeric/phone-only characters (no words/letters) and formats PH
 * mobile numbers as `+63 9XX XXX XXXX`, while preserving landlines.
 */

function formatMobileWithPlus63(localDigits: string): string {
    if (localDigits.length === 0) {
        return '+63';
    }

    if (localDigits.length <= 3) {
        return `+63 ${localDigits}`;
    }

    if (localDigits.length <= 6) {
        return `+63 ${localDigits.slice(0, 3)} ${localDigits.slice(3)}`;
    }

    if (localDigits.length <= 10) {
        return `+63 ${localDigits.slice(0, 3)} ${localDigits.slice(3, 6)} ${localDigits.slice(6)}`;
    }

    return `+63 ${localDigits.slice(0, 3)} ${localDigits.slice(3, 6)} ${localDigits.slice(6, 10)}${localDigits.slice(10)}`;
}

export function formatPhPhoneInput(value: string): string {
    // Disallow words/letters and non-phone symbols while keeping +, spaces, -, ()
    const sanitized = value.replace(/[^0-9+\s()-]/g, '');

    if (sanitized === '') {
        return '';
    }

    const trimmedStart = sanitized.trimStart();
    const digits = sanitized.replace(/\D+/g, '');

    if (digits === '') {
        return trimmedStart.startsWith('+') ? '+' : '';
    }

    // Allow smooth backspacing through "+", "+6", "+63"
    if (trimmedStart.startsWith('+')) {
        if (digits === '6' && !trimmedStart.startsWith('+63')) {
            return '+6';
        }

        if (digits.startsWith('63')) {
            return formatMobileWithPlus63(digits.slice(2));
        }

        if (digits.startsWith('09')) {
            return formatMobileWithPlus63(digits.slice(1));
        }

        if (digits.startsWith('9')) {
            return formatMobileWithPlus63(digits);
        }

        return sanitized;
    }

    // Convert 639..., 09..., or 9... mobile inputs to +63 9XX XXX XXXX
    if (digits.startsWith('639')) {
        return formatMobileWithPlus63(digits.slice(2));
    }

    if (!sanitized.includes('(') && digits.startsWith('09')) {
        return formatMobileWithPlus63(digits.slice(1));
    }

    if (!sanitized.includes('(') && digits.startsWith('9')) {
        return formatMobileWithPlus63(digits);
    }

    // Preserve landlines (e.g., (082) 221 1234 or 082...) without letters
    return sanitized;
}

export function formatPhPhoneDisplay(
    value: string | null | undefined,
): string {
    if (!value) {
        return '';
    }

    const trimmed = value.trim();
    const digits = trimmed.replace(/\D+/g, '');

    if (digits.length === 11 && digits.startsWith('09')) {
        return formatMobileWithPlus63(digits.slice(1));
    }

    if (digits.length === 12 && digits.startsWith('639')) {
        return formatMobileWithPlus63(digits.slice(2));
    }

    if (digits.length === 10 && digits.startsWith('9')) {
        return formatMobileWithPlus63(digits);
    }

    return trimmed;
}

export function normalizePhPhoneSearch(value: string): string {
    const trimmed = value.trim();

    if (trimmed === '' || /[a-zA-Z]/.test(trimmed)) {
        return trimmed;
    }

    const digits = trimmed.replace(/\D+/g, '');

    if (digits.length >= 5 && digits.startsWith('63')) {
        return digits.slice(2);
    }

    if (digits.length >= 4 && digits.startsWith('0')) {
        return digits.slice(1);
    }

    return digits !== '' ? digits : trimmed;
}
