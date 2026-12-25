/**
 * Build a cross-platform `sms:` URI with an optional pre-filled body.
 */
export function buildSmsHref(
    phone: string | null | undefined,
    body?: string,
): string | null {
    if (!phone) {
        return null;
    }

    const sanitized = phone.replace(/[^\d+]/g, '');
    if (sanitized === '') {
        return null;
    }

    if (!body || body.trim() === '') {
        return `sms:${sanitized}`;
    }

    const encodedBody = encodeURIComponent(body.trim());

    // Most modern iOS and Android devices accept `?body=` cleanly.
    return `sms:${sanitized}?body=${encodedBody}`;
}
