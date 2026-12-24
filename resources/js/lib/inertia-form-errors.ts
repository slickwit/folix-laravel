import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

/**
 * Maps Laravel/Inertia server-side validation error bags into react-hook-form
 * inline field errors. Returns any errors whose keys do not match a known field.
 */
export function applyInertiaFormErrors<TFieldValues extends FieldValues>(
    errors: Record<string, string | undefined>,
    setError: UseFormSetError<TFieldValues>,
    fieldMap?: Record<string, Path<TFieldValues>>,
): string[] {
    const unmapped: string[] = [];

    for (const [rawKey, message] of Object.entries(errors)) {
        if (!message) {
            continue;
        }

        const mappedKey = fieldMap?.[rawKey] ?? (rawKey as Path<TFieldValues>);

        try {
            setError(mappedKey, { type: 'server', message });
        } catch {
            unmapped.push(message);
        }
    }

    return unmapped;
}
