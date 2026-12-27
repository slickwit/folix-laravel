export type PostJsonResult<T = Record<string, unknown>> = {
    ok: boolean;
    status: number;
    data: T | null;
    message: string | null;
    errors: Record<string, string[]>;
};

function readCsrfHeader(): Record<string, string> {
    if (typeof document === 'undefined') {
        return {};
    }

    const meta = document.querySelector('meta[name="csrf-token"]');
    const token = meta?.getAttribute('content');
    if (token) {
        return { 'X-CSRF-TOKEN': token };
    }

    const prefix = 'XSRF-TOKEN=';
    const match = document.cookie
        .split('; ')
        .find((row) => row.startsWith(prefix));
    if (match) {
        return {
            'X-XSRF-TOKEN': decodeURIComponent(match.slice(prefix.length)),
        };
    }

    return {};
}

async function requestJson<T = Record<string, unknown>>(
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    body?: Record<string, unknown>,
): Promise<PostJsonResult<T>> {
    const response = await fetch(url, {
        method,
        headers: {
            Accept: 'application/json',
            ...(body !== undefined
                ? { 'Content-Type': 'application/json' }
                : {}),
            'X-Requested-With': 'XMLHttpRequest',
            ...readCsrfHeader(),
        },
        credentials: 'same-origin',
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    let parsed: Record<string, unknown> | null;
    try {
        parsed = (await response.json()) as Record<string, unknown>;
    } catch {
        parsed = null;
    }

    const message =
        parsed && typeof parsed.message === 'string' ? parsed.message : null;
    const errors =
        parsed &&
        parsed.errors &&
        typeof parsed.errors === 'object' &&
        !Array.isArray(parsed.errors)
            ? (parsed.errors as Record<string, string[]>)
            : {};

    return {
        ok: response.ok,
        status: response.status,
        data: response.ok ? (parsed as T) : null,
        message,
        errors,
    };
}

export function postJson<T = Record<string, unknown>>(
    url: string,
    body: Record<string, unknown>,
): Promise<PostJsonResult<T>> {
    return requestJson<T>('POST', url, body);
}

export function patchJson<T = Record<string, unknown>>(
    url: string,
    body: Record<string, unknown>,
): Promise<PostJsonResult<T>> {
    return requestJson<T>('PATCH', url, body);
}

export function deleteJson<T = Record<string, unknown>>(
    url: string,
): Promise<PostJsonResult<T>> {
    return requestJson<T>('DELETE', url);
}

export async function postFormData<T = Record<string, unknown>>(
    url: string,
    formData: FormData,
): Promise<PostJsonResult<T>> {
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...readCsrfHeader(),
        },
        credentials: 'same-origin',
        body: formData,
    });

    let parsed: Record<string, unknown> | null;
    try {
        parsed = (await response.json()) as Record<string, unknown>;
    } catch {
        parsed = null;
    }

    const message =
        parsed && typeof parsed.message === 'string' ? parsed.message : null;
    const errors =
        parsed &&
        parsed.errors &&
        typeof parsed.errors === 'object' &&
        !Array.isArray(parsed.errors)
            ? (parsed.errors as Record<string, string[]>)
            : {};

    return {
        ok: response.ok,
        status: response.status,
        data: response.ok ? (parsed as T) : null,
        message,
        errors,
    };
}
