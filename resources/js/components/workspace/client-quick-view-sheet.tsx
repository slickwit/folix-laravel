import { Link, router } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowUpRight,
    CalendarDays,
    Check,
    CheckCircle2,
    Copy,
    CreditCard,
    FileText,
    Mail,
    Phone,
    Plus,
    Receipt,
    RefreshCw,
} from 'lucide-react';
import { type MouseEvent, useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { preview as previewClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { ClientAlertBanner } from '@/components/client-alert-banner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { CollectPaymentDialog } from '@/components/workspace/collect-payment-dialog';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { LogServiceRecordDialog } from '@/components/workspace/log-service-record-dialog';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { isTourSampleId } from '@/lib/workflow-sample-data';
import type { PaymentServiceRecordOption } from '@/types';

type PreviewClientData = {
    id: string;
    full_name: string;
    phone: string | null;
    email: string | null;
    date_of_birth: string | null;
    age: number | null;
    pinned_alert: string | null;
    is_archived: boolean;
    has_signed_intake: boolean;
    created_at: string | null;
    tags: string[];
};

type PreviewFinancials = {
    total_billed_centavos: number;
    total_paid_centavos: number;
    total_pending_centavos: number;
    unpaid_balance_centavos: number;
    unpaid_record_count: number;
    total_visits_count: number;
    unpaid_third_party_count: number | null;
};

type PreviewUpcomingAppointment = {
    id: string;
    title: string;
    status: string;
    booking_type: string;
    scheduled_start_at: string | null;
    provider_name: string | null;
};

type PreviewServiceRecord = {
    id: string;
    title: string;
    occurred_at: string | null;
    net_payable_centavos: number;
    paid_centavos: number;
    balance_due_centavos: number;
    payment_status: 'paid' | 'partial' | 'unpaid' | 'no_charge';
    provider_name: string | null;
};

type PreviewPayment = {
    id: string;
    paid_at: string | null;
    receipt_number: string | null;
    receipt_url: string | null;
    method: string;
    method_label: string;
    amount_centavos: number;
    status: string;
    payer_type: string | null;
    service_record_title: string | null;
};

type ClientPreviewPayload = {
    client: PreviewClientData;
    financials: PreviewFinancials;
    upcoming_appointment: PreviewUpcomingAppointment | null;
    recent_service_records: PreviewServiceRecord[];
    recent_payments: PreviewPayment[];
    payment_service_records: PaymentServiceRecordOption[];
    currency: string;
    default_paid_at_local: string;
    accepts_third_party_payers: boolean;
    full_profile_url: string;
    log_service_url: string;
};

export type ClientQuickViewSheetProps = {
    clientId: string | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
};

export function isModifiedClick(event: MouseEvent<Element>): boolean {
    return (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
    );
}

export function shouldInterceptClientPreviewClick(
    event: MouseEvent<Element>,
    clientId: string | null | undefined,
): boolean {
    if (!clientId || isModifiedClick(event)) {
        return false;
    }

    event.preventDefault();

    if (isTourSampleId(clientId)) {
        toast.info(
            'Sample walkthrough row — click Next in the walkthrough to continue.',
        );
        return false;
    }

    return true;
}

function paymentStatusBadge(status: string): {
    label: string;
    variant: 'success' | 'warning' | 'danger' | 'secondary' | 'outline';
} {
    switch (status) {
        case 'paid':
        case 'confirmed':
            return {
                label: status === 'paid' ? 'Paid' : 'Confirmed',
                variant: 'success',
            };
        case 'partial':
        case 'pending':
            return {
                label: status === 'partial' ? 'Partial' : 'Pending',
                variant: 'warning',
            };
        case 'unpaid':
        case 'voided':
        case 'failed':
            return {
                label:
                    status === 'unpaid'
                        ? 'Unpaid'
                        : status === 'voided'
                          ? 'Voided'
                          : 'Failed',
                variant: 'danger',
            };
        case 'no_charge':
            return { label: 'No Charge', variant: 'secondary' };
        default:
            return { label: status, variant: 'outline' };
    }
}

function appointmentStatusLabel(status: string): string {
    switch (status) {
        case 'checked_in':
            return 'Checked In';
        case 'in_progress':
            return 'In Progress';
        default:
            return 'Scheduled';
    }
}

export function ClientQuickViewSheet({
    clientId,
    open,
    onOpenChange,
}: ClientQuickViewSheetProps) {
    const { labels, permissions } = useWorkspaceOrganization();
    const [data, setData] = useState<ClientPreviewPayload | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [copiedField, setCopiedField] = useState<'phone' | 'email' | null>(
        null,
    );
    const [reloadKey, setReloadKey] = useState(0);

    // Sibling in-place modals (temporarily closes Sheet to prevent nested Radix focus-trap deadlocks)
    const [logServiceOpen, setLogServiceOpen] = useState(false);
    const [logServiceClient, setLogServiceClient] = useState<{
        id: string;
        displayName: string;
        phone?: string | null;
    } | null>(null);
    const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
    const [paymentInitialRecordId, setPaymentInitialRecordId] = useState('');
    const [paymentClient, setPaymentClient] = useState<{
        id: string;
        displayName: string;
        serviceRecords: PaymentServiceRecordOption[];
        currency: string;
        defaultPaidAtLocal: string;
    } | null>(null);
    const [reopenAfterModal, setReopenAfterModal] = useState(false);

    const handleCopy = async (field: 'phone' | 'email', value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopiedField(field);
            toast.success(
                field === 'phone' ? 'Phone number copied.' : 'Email copied.',
            );
            window.setTimeout(() => {
                setCopiedField((curr) => (curr === field ? null : curr));
            }, 1800);
        } catch {
            toast.error('Could not copy to clipboard.');
        }
    };

    const loadPreview = useCallback(
        (targetId: string, signal: AbortSignal) => {
            setLoading(true);
            setError(null);

            fetch(previewClient.url(targetId), {
                method: 'GET',
                headers: { Accept: 'application/json' },
                credentials: 'same-origin',
                signal,
            })
                .then(async (response) => {
                    if (!response.ok) {
                        const message =
                            response.status === 403 || response.status === 404
                                ? `This ${labels.client.toLowerCase()} record could not be accessed.`
                                : `Could not load ${labels.client.toLowerCase()} preview.`;
                        throw new Error(message);
                    }

                    return (await response.json()) as ClientPreviewPayload;
                })
                .then((payload) => {
                    if (!signal.aborted) {
                        setData(payload);
                        setLoading(false);
                    }
                })
                .catch((err: unknown) => {
                    if (
                        signal.aborted ||
                        (err instanceof DOMException &&
                            err.name === 'AbortError')
                    ) {
                        return;
                    }

                    setError(
                        err instanceof Error
                            ? err.message
                            : 'Could not load preview.',
                    );
                    setLoading(false);
                });
        },
        [labels.client],
    );

    useEffect(() => {
        if (!open || !clientId || isTourSampleId(clientId)) {
            return;
        }

        const controller = new AbortController();
        loadPreview(clientId, controller.signal);

        return () => controller.abort();
    }, [open, clientId, reloadKey, loadPreview]);

    const handleOpenLogService = () => {
        if (!data) {
            return;
        }

        setLogServiceClient({
            id: data.client.id,
            displayName: data.client.full_name,
            phone: data.client.phone,
        });
        setReopenAfterModal(true);
        onOpenChange(false);
        setLogServiceOpen(true);
    };

    const handleOpenCollectPayment = (serviceRecordId = '') => {
        if (!data) {
            return;
        }

        setPaymentClient({
            id: data.client.id,
            displayName: data.client.full_name,
            serviceRecords: data.payment_service_records,
            currency: data.currency,
            defaultPaidAtLocal: data.default_paid_at_local,
        });
        setPaymentInitialRecordId(serviceRecordId);
        setReopenAfterModal(true);
        onOpenChange(false);
        setPaymentDialogOpen(true);
    };

    const handleInPlaceSaved = () => {
        setReloadKey((k) => k + 1);
        router.reload({
            preserveUrl: true,
        });
    };

    const hasUnpaidBalance =
        (data?.financials.unpaid_balance_centavos ?? 0) > 0;

    return (
        <>
            <Sheet open={open} onOpenChange={onOpenChange}>
                <SheetContent
                    side="right"
                    className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-lg"
                >
                    <SheetHeader className="shrink-0 gap-3 border-b border-dashed border-border/80 bg-card px-5 py-4 pr-12 text-left">
                        {loading && !data ? (
                            <div className="space-y-2">
                                <Skeleton className="h-6 w-48" />
                                <Skeleton className="h-4 w-64" />
                            </div>
                        ) : data ? (
                            <>
                                <div className="flex flex-wrap items-center gap-2">
                                    <SheetTitle className="truncate text-lg font-semibold text-foreground">
                                        {data.client.full_name}
                                    </SheetTitle>
                                    {data.client.is_archived && (
                                        <Badge variant="warning">
                                            Archived
                                        </Badge>
                                    )}
                                    {data.client.has_signed_intake && (
                                        <Badge variant="success">
                                            Signed Intake
                                        </Badge>
                                    )}
                                </div>

                                <SheetDescription className="sr-only">
                                    Quick-view summary for{' '}
                                    {data.client.full_name}
                                </SheetDescription>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                                    {data.client.phone && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                void handleCopy(
                                                    'phone',
                                                    data.client.phone!,
                                                )
                                            }
                                            className="inline-flex cursor-pointer items-center gap-1 rounded px-1 py-0.5 font-medium text-foreground/85 tabular-nums transition-colors hover:bg-muted hover:text-foreground"
                                        >
                                            <Phone className="size-3 text-muted-foreground" />
                                            <span>
                                                {formatPhPhoneDisplay(
                                                    data.client.phone,
                                                )}
                                            </span>
                                            {copiedField === 'phone' ? (
                                                <Check className="size-3 text-emerald-500" />
                                            ) : (
                                                <Copy className="size-3 text-muted-foreground/70" />
                                            )}
                                        </button>
                                    )}

                                    {data.client.email && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                void handleCopy(
                                                    'email',
                                                    data.client.email!,
                                                )
                                            }
                                            className="inline-flex min-w-0 cursor-pointer items-center gap-1 rounded px-1 py-0.5 text-foreground/85 transition-colors hover:bg-muted hover:text-foreground"
                                        >
                                            <Mail className="size-3 shrink-0 text-muted-foreground" />
                                            <span className="truncate">
                                                {data.client.email}
                                            </span>
                                            {copiedField === 'email' ? (
                                                <Check className="size-3 shrink-0 text-emerald-500" />
                                            ) : (
                                                <Copy className="size-3 shrink-0 text-muted-foreground/70" />
                                            )}
                                        </button>
                                    )}

                                    {data.client.age !== null && (
                                        <Badge variant="tag">
                                            Age {data.client.age}
                                        </Badge>
                                    )}
                                </div>

                                <div>
                                    <Button
                                        asChild
                                        size="sm"
                                        variant="outline"
                                        className="h-8 text-xs"
                                    >
                                        <Link
                                            href={data.full_profile_url}
                                            prefetch
                                            onClick={() => onOpenChange(false)}
                                        >
                                            <span>Open Full Profile</span>
                                            <ArrowUpRight
                                                aria-hidden="true"
                                                className="size-3.5"
                                            />
                                        </Link>
                                    </Button>
                                </div>
                            </>
                        ) : (
                            <>
                                <SheetTitle className="text-base font-semibold">
                                    {labels.client} Quick View
                                </SheetTitle>
                                <SheetDescription className="text-xs">
                                    Preview balances, alerts, and recent
                                    activity.
                                </SheetDescription>
                            </>
                        )}
                    </SheetHeader>

                    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
                        {loading ? (
                            <div className="space-y-4">
                                <Skeleton className="h-16 w-full rounded-xl" />
                                <div className="grid grid-cols-2 gap-3">
                                    <Skeleton className="h-20 w-full rounded-xl" />
                                    <Skeleton className="h-20 w-full rounded-xl" />
                                </div>
                                <Skeleton className="h-32 w-full rounded-xl" />
                                <Skeleton className="h-32 w-full rounded-xl" />
                            </div>
                        ) : error ? (
                            <Alert variant="destructive">
                                <AlertCircle aria-hidden="true" />
                                <AlertDescription className="flex flex-col gap-3">
                                    <span>{error}</span>
                                    {clientId && (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="w-fit"
                                            onClick={() =>
                                                setReloadKey((k) => k + 1)
                                            }
                                        >
                                            <RefreshCw
                                                aria-hidden="true"
                                                className="size-3.5"
                                            />
                                            <span>Retry</span>
                                        </Button>
                                    )}
                                </AlertDescription>
                            </Alert>
                        ) : data ? (
                            <>
                                {data.client.pinned_alert && (
                                    <ClientAlertBanner
                                        alerts={data.client.pinned_alert}
                                        compact
                                    />
                                )}

                                {/* Summary Strip */}
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
                                        <p className="text-[11px] font-medium text-muted-foreground">
                                            Remaining Balance
                                        </p>
                                        {hasUnpaidBalance ? (
                                            <div className="mt-1 space-y-1">
                                                <p className="text-lg font-semibold text-amber-600 tabular-nums dark:text-amber-400">
                                                    {formatMinorAmount(
                                                        data.financials
                                                            .unpaid_balance_centavos,
                                                        data.currency,
                                                    )}
                                                </p>
                                                <p className="text-[11px] text-muted-foreground tabular-nums">
                                                    {
                                                        data.financials
                                                            .unpaid_record_count
                                                    }{' '}
                                                    unpaid{' '}
                                                    {data.financials
                                                        .unpaid_record_count ===
                                                    1
                                                        ? labels.serviceRecord.toLowerCase()
                                                        : labels.serviceRecords.toLowerCase()}
                                                </p>
                                            </div>
                                        ) : (
                                            <div className="mt-1.5 flex items-center gap-1.5">
                                                <Badge variant="success">
                                                    <CheckCircle2
                                                        aria-hidden="true"
                                                        className="size-3"
                                                    />
                                                    All settled
                                                </Badge>
                                            </div>
                                        )}
                                    </div>

                                    <div className="rounded-xl border border-border/80 bg-muted/25 p-3">
                                        <p className="text-[11px] font-medium text-muted-foreground">
                                            Total {labels.serviceRecords}
                                        </p>
                                        <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                                            {data.financials.total_visits_count}
                                        </p>
                                        <p className="text-[11px] text-muted-foreground tabular-nums">
                                            Paid:{' '}
                                            {formatMinorAmount(
                                                data.financials
                                                    .total_paid_centavos,
                                                data.currency,
                                            )}
                                        </p>
                                    </div>
                                </div>

                                {data.accepts_third_party_payers &&
                                    (data.financials.unpaid_third_party_count ??
                                        0) > 0 && (
                                        <div className="flex items-center justify-between rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                                            <span>
                                                Pending{' '}
                                                {labels.receivables.toLowerCase()}
                                            </span>
                                            <Badge
                                                variant="warning"
                                                className="tabular-nums"
                                            >
                                                {
                                                    data.financials
                                                        .unpaid_third_party_count
                                                }
                                            </Badge>
                                        </div>
                                    )}

                                {data.upcoming_appointment && (
                                    <div className="flex items-start gap-3 rounded-xl border border-primary/25 bg-primary/5 p-3">
                                        <CalendarDays
                                            aria-hidden="true"
                                            className="mt-0.5 size-4 shrink-0 text-primary"
                                        />
                                        <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="truncate text-xs font-semibold text-foreground">
                                                    {
                                                        data
                                                            .upcoming_appointment
                                                            .title
                                                    }
                                                </span>
                                                <Badge variant="info">
                                                    {appointmentStatusLabel(
                                                        data
                                                            .upcoming_appointment
                                                            .status,
                                                    )}
                                                </Badge>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                                                {data.upcoming_appointment
                                                    .scheduled_start_at && (
                                                    <FormattedTimestamp
                                                        iso={
                                                            data
                                                                .upcoming_appointment
                                                                .scheduled_start_at
                                                        }
                                                        className="tabular-nums"
                                                    />
                                                )}
                                                {data.upcoming_appointment
                                                    .provider_name && (
                                                    <span>
                                                        ·{' '}
                                                        {
                                                            data
                                                                .upcoming_appointment
                                                                .provider_name
                                                        }
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}

                                <Separator className="border-dashed" />

                                {/* Recent Service Records */}
                                <section className="space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                                            <FileText
                                                aria-hidden="true"
                                                className="size-3.5"
                                            />
                                            <span>
                                                Recent {labels.serviceRecords}
                                            </span>
                                        </h3>
                                        <span className="text-[11px] text-muted-foreground tabular-nums">
                                            Last{' '}
                                            {data.recent_service_records.length}
                                        </span>
                                    </div>

                                    {data.recent_service_records.length ===
                                    0 ? (
                                        <p className="rounded-lg border border-dashed py-4 text-center text-xs text-muted-foreground">
                                            No{' '}
                                            {labels.serviceRecords.toLowerCase()}{' '}
                                            logged yet.
                                        </p>
                                    ) : (
                                        <div className="divide-y divide-dashed divide-border/80 rounded-xl border border-border/80">
                                            {data.recent_service_records.map(
                                                (record) => {
                                                    const badge =
                                                        paymentStatusBadge(
                                                            record.payment_status,
                                                        );

                                                    return (
                                                        <div
                                                            key={record.id}
                                                            className="flex items-start justify-between gap-3 px-3 py-2.5"
                                                        >
                                                            <div className="min-w-0 space-y-0.5">
                                                                <p className="truncate text-xs font-medium text-foreground">
                                                                    {
                                                                        record.title
                                                                    }
                                                                </p>
                                                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
                                                                    {record.occurred_at && (
                                                                        <FormattedTimestamp
                                                                            iso={
                                                                                record.occurred_at
                                                                            }
                                                                            includeTime={
                                                                                false
                                                                            }
                                                                            className="tabular-nums"
                                                                        />
                                                                    )}
                                                                    {record.provider_name && (
                                                                        <span>
                                                                            ·{' '}
                                                                            {
                                                                                record.provider_name
                                                                            }
                                                                        </span>
                                                                    )}
                                                                </div>
                                                            </div>
                                                            <div className="flex shrink-0 flex-col items-end gap-1">
                                                                <span className="text-xs font-semibold text-foreground tabular-nums">
                                                                    {formatMinorAmount(
                                                                        record.net_payable_centavos,
                                                                        data.currency,
                                                                    )}
                                                                </span>
                                                                <div className="flex items-center gap-1.5">
                                                                    <Badge
                                                                        variant={
                                                                            badge.variant
                                                                        }
                                                                    >
                                                                        {
                                                                            badge.label
                                                                        }
                                                                    </Badge>
                                                                    {!data
                                                                        .client
                                                                        .is_archived &&
                                                                        permissions.createPayments &&
                                                                        (record.payment_status ===
                                                                            'unpaid' ||
                                                                            record.payment_status ===
                                                                                'partial') && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={() =>
                                                                                    handleOpenCollectPayment(
                                                                                        record.id,
                                                                                    )
                                                                                }
                                                                                className="cursor-pointer rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-primary transition-colors hover:bg-primary/10"
                                                                            >
                                                                                Collect
                                                                            </button>
                                                                        )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                },
                                            )}
                                        </div>
                                    )}
                                </section>

                                {/* Recent Payments */}
                                <section className="space-y-2.5">
                                    <div className="flex items-center justify-between">
                                        <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                                            <CreditCard
                                                aria-hidden="true"
                                                className="size-3.5"
                                            />
                                            <span>Recent Payments</span>
                                        </h3>
                                        <span className="text-[11px] text-muted-foreground tabular-nums">
                                            Last {data.recent_payments.length}
                                        </span>
                                    </div>

                                    {data.recent_payments.length === 0 ? (
                                        <p className="rounded-lg border border-dashed py-4 text-center text-xs text-muted-foreground">
                                            No payments recorded yet.
                                        </p>
                                    ) : (
                                        <div className="divide-y divide-dashed divide-border/80 rounded-xl border border-border/80">
                                            {data.recent_payments.map(
                                                (payment) => {
                                                    const badge =
                                                        paymentStatusBadge(
                                                            payment.status,
                                                        );

                                                    return (
                                                        <div
                                                            key={payment.id}
                                                            className="flex items-start justify-between gap-3 px-3 py-2.5"
                                                        >
                                                            <div className="min-w-0 space-y-0.5">
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    <span className="text-xs font-medium text-foreground">
                                                                        {
                                                                            payment.method_label
                                                                        }
                                                                    </span>
                                                                    {payment.receipt_number && (
                                                                        <span className="font-mono text-[10px] text-muted-foreground">
                                                                            {
                                                                                payment.receipt_number
                                                                            }
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
                                                                    {payment.paid_at && (
                                                                        <FormattedTimestamp
                                                                            iso={
                                                                                payment.paid_at
                                                                            }
                                                                            includeTime={
                                                                                false
                                                                            }
                                                                            className="tabular-nums"
                                                                        />
                                                                    )}
                                                                    {payment.receipt_url && (
                                                                        <a
                                                                            href={
                                                                                payment.receipt_url
                                                                            }
                                                                            target="_blank"
                                                                            rel="noreferrer"
                                                                            className="inline-flex items-center gap-0.5 text-primary hover:underline"
                                                                        >
                                                                            <Receipt
                                                                                aria-hidden="true"
                                                                                className="size-3"
                                                                            />
                                                                            <span>
                                                                                Receipt
                                                                            </span>
                                                                        </a>
                                                                    )}
                                                                </div>
                                                            </div>
                                                            <div className="flex shrink-0 flex-col items-end gap-1">
                                                                <span className="text-xs font-semibold text-foreground tabular-nums">
                                                                    {formatMinorAmount(
                                                                        payment.amount_centavos,
                                                                        data.currency,
                                                                    )}
                                                                </span>
                                                                <Badge
                                                                    variant={
                                                                        badge.variant
                                                                    }
                                                                >
                                                                    {
                                                                        badge.label
                                                                    }
                                                                </Badge>
                                                            </div>
                                                        </div>
                                                    );
                                                },
                                            )}
                                        </div>
                                    )}
                                </section>
                            </>
                        ) : null}
                    </div>

                    {data &&
                        !data.client.is_archived &&
                        (permissions.manageServiceRecords ||
                            permissions.createPayments) && (
                            <SheetFooter className="shrink-0 flex-row flex-wrap gap-2 border-t border-border/80 bg-card px-5 py-3.5">
                                {permissions.manageServiceRecords && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="flex-1"
                                        onClick={handleOpenLogService}
                                    >
                                        <Plus aria-hidden="true" />
                                        <span>Log {labels.serviceRecord}</span>
                                    </Button>
                                )}
                                {permissions.createPayments && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        className="flex-1"
                                        onClick={() =>
                                            handleOpenCollectPayment('')
                                        }
                                    >
                                        <Plus aria-hidden="true" />
                                        <span>Collect Payment</span>
                                    </Button>
                                )}
                            </SheetFooter>
                        )}
                </SheetContent>
            </Sheet>

            {logServiceClient && (
                <LogServiceRecordDialog
                    open={logServiceOpen}
                    onOpenChange={(nextOpen) => {
                        setLogServiceOpen(nextOpen);
                        if (!nextOpen) {
                            setLogServiceClient(null);
                            if (reopenAfterModal) {
                                setReopenAfterModal(false);
                                onOpenChange(true);
                            }
                        }
                    }}
                    fixedClient={logServiceClient}
                    onSaved={handleInPlaceSaved}
                />
            )}

            {paymentClient && (
                <CollectPaymentDialog
                    open={paymentDialogOpen}
                    onOpenChange={(nextOpen) => {
                        setPaymentDialogOpen(nextOpen);
                        if (!nextOpen) {
                            setPaymentClient(null);
                            setPaymentInitialRecordId('');
                            if (reopenAfterModal) {
                                setReopenAfterModal(false);
                                onOpenChange(true);
                            }
                        }
                    }}
                    client={{
                        id: paymentClient.id,
                        displayName: paymentClient.displayName,
                    }}
                    serviceRecords={paymentClient.serviceRecords}
                    initialServiceRecordId={paymentInitialRecordId}
                    currency={paymentClient.currency}
                    defaultPaidAtLocal={paymentClient.defaultPaidAtLocal}
                    onSaved={handleInPlaceSaved}
                />
            )}
        </>
    );
}
