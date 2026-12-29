import { Link } from '@inertiajs/react';
import {
    Ban,
    Bell,
    Calendar,
    Check,
    Copy,
    Link2,
    Mail,
    Pencil,
    Phone,
    Play,
    Stethoscope,
    User,
    UserCheck,
    UserX,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { ClientAlertBanner } from '@/components/client-alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import {
    WorkspaceRecordSheet,
    type WorkspaceRecordSheetTab,
} from '@/components/workspace/workspace-record-sheet';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { formatPhPhoneDisplay } from '@/lib/format-phone';

export type AppointmentDetailStatus =
    | 'scheduled'
    | 'checked_in'
    | 'in_progress'
    | 'completed'
    | 'cancelled'
    | 'no_show';

export type AppointmentDetailItem = {
    id: string;
    clientId: string | null;
    clientEmail?: string | null;
    clientImportantAlerts?: string | null;
    clientHasSignedIntake: boolean;
    serviceCatalogItemId: string | null;
    serviceRecordId: string | null;
    assignedUserId?: string | null;
    assignedUserName?: string | null;
    clientName: string;
    clientPhone: string | null;
    title: string;
    dateLocal?: string;
    dayLabel: string;
    fullDateLabel?: string;
    startTimeLocal: string;
    endTimeLocal: string;
    bookingType: 'scheduled' | 'walk_in';
    status: AppointmentDetailStatus;
    isPastDue?: boolean;
    isPastDate?: boolean;
    isOlderRecord?: boolean;
    notes: string | null;
    lastRemindedAt?: string | null;
    canLogService: boolean;
};

export type AppointmentDetailSheetProps<T extends AppointmentDetailItem> = {
    appointment: T | null;
    open: boolean;
    isBusy?: boolean;
    initialTab?: WorkspaceRecordSheetTab;
    onOpenChange: (open: boolean) => void;
    onReopen?: () => void;
    onTransition: (id: string, nextStatus: AppointmentDetailStatus) => void;
    onRequestCheckIn?: (item: T) => void;
    onRequestComplete?: (item: T) => void;
    onEdit: (item: T) => void;
    onLinkClient: (item: T) => void;
    onLogService: (item: T) => void;
    onSendMessage: (
        item: T,
        kind: 'reminder' | 'no_show' | 'cancelled',
    ) => void;
    onRequestCancel: (item: T) => void;
};

const STATUS_META: Record<
    AppointmentDetailStatus,
    {
        label: string;
        variant: 'info' | 'warning' | 'success' | 'danger' | 'outline';
    }
> = {
    scheduled: { label: 'Scheduled', variant: 'info' },
    checked_in: { label: 'Checked In', variant: 'warning' },
    in_progress: { label: 'In Progress', variant: 'warning' },
    completed: { label: 'Completed', variant: 'success' },
    cancelled: { label: 'Cancelled', variant: 'danger' },
    no_show: { label: 'No-Show', variant: 'outline' },
};

export function AppointmentDetailSheet<T extends AppointmentDetailItem>({
    appointment,
    open,
    isBusy = false,
    initialTab = 'details',
    onOpenChange,
    onReopen,
    onTransition,
    onRequestCheckIn,
    onRequestComplete,
    onEdit,
    onLinkClient,
    onLogService,
    onSendMessage,
    onRequestCancel,
}: AppointmentDetailSheetProps<T>) {
    const { organization, labels, permissions } = useWorkspaceOrganization();
    const providerLabel = labels.provider ?? 'Provider';
    const isDental = organization?.enabledModules
        ? organization.enabledModules.includes('dental')
        : organization?.presetKey === 'dental';
    const [copiedField, setCopiedField] = useState<'phone' | 'email' | null>(
        null,
    );

    const handleCopy = async (field: 'phone' | 'email', value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopiedField(field);
            toast.success(
                field === 'phone' ? 'Phone copied.' : 'Email copied.',
            );
            window.setTimeout(() => {
                setCopiedField((curr) => (curr === field ? null : curr));
            }, 1800);
        } catch {
            toast.error('Could not copy to clipboard.');
        }
    };

    const closeThen = (fn: (item: T) => void) => {
        if (!appointment) {
            return;
        }
        onOpenChange(false);
        fn(appointment);
    };

    const isActive =
        appointment !== null &&
        (appointment.status === 'scheduled' ||
            appointment.status === 'checked_in' ||
            appointment.status === 'in_progress');
    const isRebookable =
        appointment !== null &&
        (appointment.status === 'no_show' ||
            appointment.status === 'cancelled');

    const detailsContent = appointment ? (
        <>
            {appointment.clientImportantAlerts && (
                <ClientAlertBanner
                    alerts={appointment.clientImportantAlerts}
                    compact
                />
            )}

            {!appointment.clientId && !isRebookable && (
                <div className="flex flex-col gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs">
                    <p className="font-semibold text-amber-900 dark:text-amber-200">
                        Not linked to a {labels.client.toLowerCase()} profile
                        yet
                    </p>
                    <p className="text-amber-800/90 dark:text-amber-300/90">
                        Link this visit to an existing profile, create a new
                        one, or match a recent Intake Queue submission.
                    </p>
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="w-fit"
                        onClick={() => closeThen(onLinkClient)}
                    >
                        <Link2 aria-hidden="true" />
                        <span>Link {labels.client}</span>
                    </Button>
                </div>
            )}

            {/* Schedule & Contact */}
            <section className="space-y-3 rounded-xl border border-border/80 bg-card p-4 text-xs">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    <Calendar aria-hidden="true" className="size-3.5" />
                    <span>Schedule &amp; Details</span>
                </h3>
                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                        <dt className="text-muted-foreground">Date</dt>
                        <dd className="mt-0.5 font-medium text-foreground">
                            {appointment.dayLabel}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">Time</dt>
                        <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                            {appointment.startTimeLocal} –{' '}
                            {appointment.endTimeLocal}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">Booking Type</dt>
                        <dd className="mt-0.5 font-medium text-foreground">
                            {appointment.bookingType === 'walk_in'
                                ? 'Walk-In'
                                : 'Scheduled'}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">
                            {providerLabel}
                        </dt>
                        <dd className="mt-0.5 inline-flex items-center gap-1 font-medium text-foreground">
                            <User
                                aria-hidden="true"
                                className="size-3 text-muted-foreground"
                            />
                            <span>
                                {appointment.assignedUserName ?? 'Unassigned'}
                            </span>
                        </dd>
                    </div>
                    <div className="sm:col-span-2">
                        <dt className="text-muted-foreground">
                            {labels.client}
                        </dt>
                        <dd className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                            <span className="text-sm font-medium text-foreground">
                                {appointment.clientName}
                            </span>
                            {appointment.clientId && (
                                <Badge
                                    variant={
                                        appointment.clientHasSignedIntake
                                            ? 'success'
                                            : 'tagWarning'
                                    }
                                >
                                    {appointment.clientHasSignedIntake
                                        ? 'Signed Intake'
                                        : 'No Intake Form'}
                                </Badge>
                            )}
                        </dd>
                    </div>
                    {(appointment.clientPhone || appointment.clientEmail) && (
                        <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                            {appointment.clientPhone && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        void handleCopy(
                                            'phone',
                                            appointment.clientPhone!,
                                        )
                                    }
                                    className="inline-flex cursor-pointer items-center gap-1 rounded border border-border/70 bg-muted/30 px-2 py-1 text-xs font-medium text-foreground tabular-nums transition-colors hover:bg-muted"
                                >
                                    <Phone className="size-3 text-muted-foreground" />
                                    <span>
                                        {formatPhPhoneDisplay(
                                            appointment.clientPhone,
                                        )}
                                    </span>
                                    {copiedField === 'phone' ? (
                                        <Check className="size-3 text-emerald-500" />
                                    ) : (
                                        <Copy className="size-3 text-muted-foreground/70" />
                                    )}
                                </button>
                            )}
                            {appointment.clientEmail && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        void handleCopy(
                                            'email',
                                            appointment.clientEmail!,
                                        )
                                    }
                                    className="inline-flex min-w-0 cursor-pointer items-center gap-1 rounded border border-border/70 bg-muted/30 px-2 py-1 text-xs text-foreground transition-colors hover:bg-muted"
                                >
                                    <Mail className="size-3 shrink-0 text-muted-foreground" />
                                    <span className="truncate">
                                        {appointment.clientEmail}
                                    </span>
                                    {copiedField === 'email' ? (
                                        <Check className="size-3 shrink-0 text-emerald-500" />
                                    ) : (
                                        <Copy className="size-3 shrink-0 text-muted-foreground/70" />
                                    )}
                                </button>
                            )}
                        </div>
                    )}
                    {appointment.lastRemindedAt && (
                        <div className="sm:col-span-2">
                            <dt className="text-muted-foreground">
                                Last Reminded
                            </dt>
                            <dd className="mt-0.5 font-medium text-foreground">
                                <FormattedTimestamp
                                    iso={appointment.lastRemindedAt}
                                    className="tabular-nums"
                                />
                            </dd>
                        </div>
                    )}
                </dl>

                {appointment.notes && (
                    <div className="border-t border-dashed border-border/70 pt-3">
                        <p className="text-[11px] font-medium text-muted-foreground">
                            Appointment Notes
                        </p>
                        <p className="mt-1 rounded-lg border border-border/70 bg-muted/20 p-2.5 whitespace-pre-wrap text-foreground">
                            {appointment.notes}
                        </p>
                    </div>
                )}

                {isDental &&
                    appointment.canLogService &&
                    appointment.clientId && (
                        <p className="border-t border-dashed border-border/70 pt-2 text-[11px] text-muted-foreground">
                            Need tooth charting?{' '}
                            <Link
                                href={showClient.url(appointment.clientId, {
                                    query: { appointment_id: appointment.id },
                                })}
                                className="font-medium text-primary underline-offset-4 hover:underline"
                            >
                                Open full {labels.client.toLowerCase()} composer
                            </Link>
                        </p>
                    )}
            </section>
        </>
    ) : null;

    const detailsFooter = appointment ? (
        <div className="flex w-full flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
                {appointment.status === 'scheduled' &&
                    appointment.isPastDate && (
                        <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => {
                                if (onRequestComplete) {
                                    closeThen(onRequestComplete);
                                    return;
                                }
                                onTransition(appointment.id, 'completed');
                            }}
                        >
                            <Check aria-hidden="true" />
                            <span>Mark Completed</span>
                        </Button>
                    )}
                {appointment.status === 'scheduled' &&
                    !appointment.isPastDate && (
                        <Button
                            type="button"
                            size="sm"
                            variant={
                                appointment.isPastDue ? 'outline' : 'default'
                            }
                            disabled={isBusy}
                            onClick={() =>
                                onTransition(appointment.id, 'checked_in')
                            }
                        >
                            <UserCheck aria-hidden="true" />
                            <span>Check In</span>
                        </Button>
                    )}
                {appointment.status === 'scheduled' &&
                    appointment.isPastDue &&
                    !appointment.isPastDate && (
                        <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => {
                                if (onRequestComplete) {
                                    closeThen(onRequestComplete);
                                    return;
                                }
                                onTransition(appointment.id, 'completed');
                            }}
                        >
                            <Check aria-hidden="true" />
                            <span>Mark Completed</span>
                        </Button>
                    )}
                {appointment.status === 'checked_in' && (
                    <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                            onTransition(appointment.id, 'in_progress')
                        }
                    >
                        <Play aria-hidden="true" />
                        <span>Start Visit</span>
                    </Button>
                )}
                {appointment.status === 'in_progress' && (
                    <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                            onTransition(appointment.id, 'completed')
                        }
                    >
                        <Check aria-hidden="true" />
                        <span>Complete</span>
                    </Button>
                )}
                {appointment.canLogService &&
                    appointment.clientId &&
                    permissions.manageServiceRecords && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => closeThen(onLogService)}
                        >
                            <Stethoscope aria-hidden="true" />
                            <span>Log {labels.serviceRecord}</span>
                        </Button>
                    )}
                {!appointment.clientId && !isRebookable && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => closeThen(onLinkClient)}
                    >
                        <Link2 aria-hidden="true" />
                        <span>Link {labels.client}</span>
                    </Button>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
                <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs"
                    onClick={() => closeThen(onEdit)}
                >
                    <Pencil aria-hidden="true" />
                    <span>Edit / Reschedule</span>
                </Button>
                {isActive && (
                    <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs"
                        onClick={() =>
                            closeThen((item) => onSendMessage(item, 'reminder'))
                        }
                    >
                        <Bell aria-hidden="true" />
                        <span>Remind</span>
                    </Button>
                )}
                {isRebookable && (
                    <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs"
                        onClick={() =>
                            closeThen((item) =>
                                onSendMessage(
                                    item,
                                    item.status as 'no_show' | 'cancelled',
                                ),
                            )
                        }
                    >
                        <Bell aria-hidden="true" />
                        <span>Rebook Msg</span>
                    </Button>
                )}
                {appointment.status === 'scheduled' &&
                    appointment.isPastDate && (
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs"
                            disabled={isBusy}
                            onClick={() => {
                                if (onRequestCheckIn) {
                                    closeThen(onRequestCheckIn);
                                    return;
                                }
                                onTransition(appointment.id, 'checked_in');
                            }}
                        >
                            <UserCheck aria-hidden="true" />
                            <span>Check In</span>
                        </Button>
                    )}
                {(appointment.status === 'scheduled' ||
                    appointment.status === 'checked_in') && (
                    <>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs"
                            disabled={isBusy}
                            onClick={() => {
                                onOpenChange(false);
                                onTransition(appointment.id, 'no_show');
                            }}
                        >
                            <UserX aria-hidden="true" />
                            <span>No-Show</span>
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs text-destructive hover:text-destructive"
                            disabled={isBusy}
                            onClick={() => closeThen(onRequestCancel)}
                        >
                            <Ban aria-hidden="true" />
                            <span>Cancel</span>
                        </Button>
                    </>
                )}
            </div>
        </div>
    ) : null;

    const statusMeta = appointment ? STATUS_META[appointment.status] : null;

    return (
        <WorkspaceRecordSheet
            open={open && appointment !== null}
            onOpenChange={onOpenChange}
            recordKey={appointment?.id ?? null}
            initialTab={initialTab}
            title={appointment?.title ?? 'Appointment'}
            badges={
                appointment && statusMeta ? (
                    <>
                        <Badge variant={statusMeta.variant}>
                            {statusMeta.label}
                        </Badge>
                        {appointment.isPastDue && (
                            <Badge
                                variant="outline"
                                className="border-amber-500/40 bg-amber-500/15 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                            >
                                Past due
                            </Badge>
                        )}
                        {appointment.bookingType === 'walk_in' && (
                            <Badge variant="tag">Walk-In</Badge>
                        )}
                        {!appointment.clientId && (
                            <Badge variant="warning">Unlinked</Badge>
                        )}
                    </>
                ) : null
            }
            subtitle={
                appointment ? (
                    <>
                        <span className="font-medium text-foreground">
                            {appointment.clientName}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">
                            {appointment.dayLabel}, {appointment.startTimeLocal}
                        </span>
                    </>
                ) : null
            }
            detailsTabLabel="Appointment"
            detailsContent={detailsContent}
            detailsFooter={detailsFooter}
            clientId={appointment?.clientId ?? null}
            unlinkedClientContent={
                appointment ? (
                    <div className="space-y-4 rounded-xl border border-dashed border-border bg-muted/20 p-5 text-center">
                        <div className="space-y-1">
                            <p className="text-sm font-semibold text-foreground">
                                {appointment.clientName}
                            </p>
                            {appointment.clientPhone && (
                                <p className="text-xs text-muted-foreground tabular-nums">
                                    {formatPhPhoneDisplay(
                                        appointment.clientPhone,
                                    )}
                                </p>
                            )}
                            <p className="pt-1 text-xs text-muted-foreground">
                                This walk-in or booking is not linked to a{' '}
                                {labels.client.toLowerCase()} profile yet.
                            </p>
                        </div>
                        {!isRebookable && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => closeThen(onLinkClient)}
                            >
                                <Link2 aria-hidden="true" />
                                <span>Link or Create {labels.client}</span>
                            </Button>
                        )}
                    </div>
                ) : null
            }
            onReopenSheet={onReopen}
        />
    );
}
