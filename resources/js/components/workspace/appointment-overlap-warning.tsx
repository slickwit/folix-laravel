import { AlertTriangle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { checkOverlap } from '@/actions/App/Http/Controllers/Workspace/AppointmentController';
import { Badge } from '@/components/ui/badge';

type OverlapConflict = {
    id: string;
    kind: 'appointment' | 'online_request';
    clientName: string;
    serviceName: string;
    startLabel: string;
    endLabel: string;
    status: string;
    referenceCode: string | null;
};

type OverlapResult = {
    hasOverlap: boolean;
    totalCount: number;
    conflicts: OverlapConflict[];
};

type AppointmentOverlapWarningProps = {
    open: boolean;
    scheduledStartAt: string;
    scheduledEndAt: string;
    serviceCatalogItemId: string;
    excludeAppointmentId: string | null;
};

const APPOINTMENT_STATUS_LABELS: Record<string, string> = {
    scheduled: 'Scheduled',
    checked_in: 'Checked In',
    in_progress: 'In Progress',
    completed: 'Completed',
};

function formatConflictBadge(conflict: OverlapConflict): string {
    if (conflict.kind === 'online_request') {
        return conflict.referenceCode
            ? `Pending Online · ${conflict.referenceCode}`
            : 'Pending Online';
    }

    return APPOINTMENT_STATUS_LABELS[conflict.status] ?? conflict.status;
}

export function AppointmentOverlapWarning({
    open,
    scheduledStartAt,
    scheduledEndAt,
    serviceCatalogItemId,
    excludeAppointmentId,
}: AppointmentOverlapWarningProps) {
    const [result, setResult] = useState<OverlapResult | null>(null);
    const requestSeqRef = useRef(0);

    useEffect(() => {
        const hasValidRange =
            open &&
            scheduledStartAt !== '' &&
            (scheduledEndAt === '' || scheduledEndAt > scheduledStartAt);

        if (!hasValidRange) {
            requestSeqRef.current += 1;
            const clearTimer = window.setTimeout(() => {
                setResult(null);
            }, 0);
            return () => window.clearTimeout(clearTimer);
        }

        const seq = requestSeqRef.current + 1;
        requestSeqRef.current = seq;
        const controller = new AbortController();

        const timer = window.setTimeout(() => {
            const query: Record<string, string> = {
                scheduled_start_at: scheduledStartAt,
            };
            if (scheduledEndAt !== '') {
                query.scheduled_end_at = scheduledEndAt;
            }
            if (serviceCatalogItemId !== '') {
                query.service_catalog_item_id = serviceCatalogItemId;
            }
            if (excludeAppointmentId) {
                query.exclude_appointment_id = excludeAppointmentId;
            }

            void (async () => {
                try {
                    const response = await fetch(checkOverlap.url({ query }), {
                        headers: { Accept: 'application/json' },
                        credentials: 'same-origin',
                        signal: controller.signal,
                    });
                    if (!response.ok || requestSeqRef.current !== seq) {
                        return;
                    }
                    const data = (await response.json()) as OverlapResult;
                    if (requestSeqRef.current === seq) {
                        setResult(data);
                    }
                } catch {
                    // Ignore aborts and transient network errors for soft warning.
                }
            })();
        }, 250);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [
        open,
        scheduledStartAt,
        scheduledEndAt,
        serviceCatalogItemId,
        excludeAppointmentId,
    ]);

    if (!open || !result || !result.hasOverlap) {
        return null;
    }

    const visibleConflicts = result.conflicts.slice(0, 3);
    const remainingCount = Math.max(
        0,
        result.totalCount - visibleConflicts.length,
    );

    return (
        <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-amber-950 dark:text-amber-100"
        >
            <div className="flex items-start gap-2.5">
                <AlertTriangle
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                />
                <div className="min-w-0 flex-1 space-y-2">
                    <p className="text-sm font-semibold">
                        {result.totalCount === 1
                            ? 'Overlaps with 1 existing booking'
                            : `Overlaps with ${result.totalCount} existing bookings`}
                    </p>

                    <ul className="space-y-1.5">
                        {visibleConflicts.map((conflict) => (
                            <li
                                key={`${conflict.kind}-${conflict.id}`}
                                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md border border-amber-500/25 bg-background/60 px-2.5 py-1.5 text-xs dark:bg-slate-950/40"
                            >
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                        <span className="font-medium text-foreground">
                                            {conflict.clientName}
                                        </span>
                                        <span className="text-muted-foreground tabular-nums">
                                            {conflict.startLabel} –{' '}
                                            {conflict.endLabel}
                                        </span>
                                    </div>
                                    <p className="truncate text-[11px] text-muted-foreground">
                                        {conflict.serviceName}
                                    </p>
                                </div>
                                <Badge
                                    variant="warning"
                                    className="shrink-0 text-[11px]"
                                >
                                    {formatConflictBadge(conflict)}
                                </Badge>
                            </li>
                        ))}
                    </ul>

                    {remainingCount > 0 && (
                        <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                            +{remainingCount} more
                        </p>
                    )}

                    <p className="text-xs text-amber-800 dark:text-amber-300">
                        You can still save this appointment as an override, or
                        choose another time.
                    </p>
                </div>
            </div>
        </div>
    );
}
