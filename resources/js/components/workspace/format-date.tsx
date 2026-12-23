import { useEffect, useState } from 'react';

type FormattedTimestampProps = {
    iso: string | null | undefined;
    includeTime?: boolean;
    fallback?: string;
    className?: string;
};

export function FormattedTimestamp({
    iso,
    includeTime = true,
    fallback = '—',
    className,
}: FormattedTimestampProps) {
    const [formatted, setFormatted] = useState<string>(fallback);

    useEffect(() => {
        if (!iso) {
            setFormatted(fallback);
            return;
        }

        const parsed = new Date(iso);

        if (Number.isNaN(parsed.getTime())) {
            setFormatted(fallback);
            return;
        }

        setFormatted(
            new Intl.DateTimeFormat(undefined, {
                dateStyle: 'medium',
                ...(includeTime ? { timeStyle: 'short' } : {}),
            }).format(parsed),
        );
    }, [iso, includeTime, fallback]);

    return <span className={className}>{formatted}</span>;
}
