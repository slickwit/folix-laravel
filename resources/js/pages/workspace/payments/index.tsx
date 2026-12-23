import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import {
    Ban,
    Check,
    Download,
    Plus,
    Printer,
    RefreshCw,
    Search,
    Wallet,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
    search as searchClients,
    show as showClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { index as paymentsIndex } from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import { show as printPayment } from '@/actions/App/Http/Controllers/Workspace/PaymentPrintController';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { EmptyState } from '@/components/workspace/empty-state';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { PaymentFormDialog } from '@/components/workspace/payment-form-dialog';
import {
    ConfirmPaymentDialog,
    ReplacePaymentDialog,
    VoidPaymentDialog,
} from '@/components/workspace/payment-lifecycle-dialogs';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';
import { exportMethod as exportPayments } from '@/routes/workspace/payments';
import type { PaymentItem, PaymentServiceRecordOption } from '@/types';

type PaymentPreset =
    | 'today'
    | 'last_7_days'
    | 'this_month'
    | 'all_time'
    | 'custom';

type PaymentsIndexProps = {
    filters: {
        preset: PaymentPreset;
        date_from: string;
        date_to: string;
        status: string;
        method: string;
        search: string;
    };
    summary: {
        confirmedTotalMinor: number;
        confirmedCount: number;
        pendingTotalMinor: number;
        pendingCount: number;
        voidedTotalMinor: number;
        voidedCount: number;
    };
    currency: string;
    timezone: string;
    todayDateLocal: string;
    defaultPaidAtLocal: string;
    methodOptions: Array<{ value: string; label: string }>;
    payments: {
        data: PaymentItem[];
        currentPage: number;
        lastPage: number;
        perPage: number;
        total: number;
        from: number | null;
        to: number | null;
        prevPageUrl: string | null;
        nextPageUrl: string | null;
    };
};

const DATE_PRESETS: Array<{ key: PaymentPreset; label: string }> = [
    { key: 'today', label: 'Today' },
    { key: 'last_7_days', label: 'Last 7 Days' },
    { key: 'this_month', label: 'This Month' },
    { key: 'all_time', label: 'All Time' },
];

function statusBadgeVariant(
    status: PaymentItem['status'],
): 'success' | 'warning' | 'danger' {
    switch (status) {
        case 'confirmed':
            return 'success';
        case 'pending':
            return 'warning';
        case 'failed':
        case 'voided':
            return 'danger';
    }
}

function statusLabel(status: PaymentItem['status']): string {
    switch (status) {
        case 'confirmed':
            return 'Confirmed';
        case 'pending':
            return 'Pending';
        case 'failed':
            return 'Failed';
        case 'voided':
            return 'Voided';
    }
}

export default function PaymentsIndex({
    filters,
    summary,
    currency,
    timezone,
    defaultPaidAtLocal,
    methodOptions,
    payments,
}: PaymentsIndexProps) {
    const { labels, permissions } = useWorkspaceOrganization();
    const [searchInput, setSearchInput] = useState(filters.search);
    const [dateFromInput, setDateFromInput] = useState(filters.date_from);
    const [dateToInput, setDateToInput] = useState(filters.date_to);
    const [statusInput, setStatusInput] = useState(filters.status);
    const [methodInput, setMethodInput] = useState(filters.method);

    const [recordPaymentOpen, setRecordPaymentOpen] = useState(false);
    const [confirmingPayment, setConfirmingPayment] =
        useState<PaymentItem | null>(null);
    const [replacingPayment, setReplacingPayment] =
        useState<PaymentItem | null>(null);
    const [voidingPayment, setVoidingPayment] = useState<PaymentItem | null>(
        null,
    );

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Payment Ledger',
                    href: paymentsIndex(),
                },
            ],
        });
    }, []);

    useEffect(() => {
        setSearchInput(filters.search);
        setDateFromInput(filters.date_from);
        setDateToInput(filters.date_to);
        setStatusInput(filters.status);
        setMethodInput(filters.method);
    }, [
        filters.search,
        filters.date_from,
        filters.date_to,
        filters.status,
        filters.method,
    ]);

    const [replaceServiceRecords, setReplaceServiceRecords] = useState<
        PaymentServiceRecordOption[]
    >([]);

    useEffect(() => {
        if (!replacingPayment) {
            setReplaceServiceRecords([]);
            return;
        }

        const controller = new AbortController();
        const url = searchClients.url({
            query: {
                ...(replacingPayment.clientName
                    ? { q: replacingPayment.clientName }
                    : {}),
                include_service_records: '1',
            },
        });

        fetch(url, {
            headers: { Accept: 'application/json' },
            signal: controller.signal,
        })
            .then((res) => (res.ok ? res.json() : null))
            .then(
                (
                    json: {
                        clients?: Array<{
                            id: string;
                            serviceRecords?: PaymentServiceRecordOption[];
                        }>;
                    } | null,
                ) => {
                    const matched = json?.clients?.find(
                        (c) => c.id === replacingPayment.clientId,
                    );
                    setReplaceServiceRecords(matched?.serviceRecords ?? []);
                },
            )
            .catch(() => {});

        return () => controller.abort();
    }, [replacingPayment]);

    const exportUrl = useMemo(() => {
        const query: Record<string, string> = {};

        if (filters.preset === 'all_time') {
            query.all_time = '1';
        } else {
            if (filters.date_from !== '') {
                query.date_from = filters.date_from;
            }
            if (filters.date_to !== '') {
                query.date_to = filters.date_to;
            }
        }

        if (filters.status !== 'all') {
            query.status = filters.status;
        }
        if (filters.method !== 'all') {
            query.method = filters.method;
        }

        return exportPayments.url({ query });
    }, [
        filters.preset,
        filters.date_from,
        filters.date_to,
        filters.status,
        filters.method,
    ]);

    const buildPresetQuery = (preset: PaymentPreset) => {
        const query: Record<string, string> = { preset };

        if (filters.status !== 'all') {
            query.status = filters.status;
        }
        if (filters.method !== 'all') {
            query.method = filters.method;
        }
        if (filters.search !== '') {
            query.search = filters.search;
        }

        return query;
    };

    const applyFilters = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        const query: Record<string, string> = {};
        if (dateFromInput !== '' || dateToInput !== '') {
            query.preset = 'custom';
            if (dateFromInput !== '') {
                query.date_from = dateFromInput;
            }
            if (dateToInput !== '') {
                query.date_to = dateToInput;
            }
        } else {
            query.preset = 'all_time';
        }
        if (statusInput !== 'all') {
            query.status = statusInput;
        }
        if (methodInput !== 'all') {
            query.method = methodInput;
        }
        if (searchInput.trim() !== '') {
            query.search = searchInput.trim();
        }

        router.get(paymentsIndex.url({ query }), {}, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    const clearFilters = () => {
        setSearchInput('');
        setDateFromInput('');
        setDateToInput('');
        setStatusInput('all');
        setMethodInput('all');

        router.get(paymentsIndex.url(), {}, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    const hasActiveFilters =
        filters.preset !== 'all_time' ||
        filters.status !== 'all' ||
        filters.method !== 'all' ||
        filters.search !== '';

    return (
        <>
            <Head title="Payment Ledger" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            Payment Ledger
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Browse, confirm, void/replace, and export payments
                            in {timezone}.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {permissions.createPayments && (
                            <Button asChild variant="outline">
                                <a href={exportUrl}>
                                    <Download aria-hidden="true" />
                                    <span>Export CSV</span>
                                </a>
                            </Button>
                        )}

                        {permissions.createPayments && (
                            <Button
                                type="button"
                                onClick={() => setRecordPaymentOpen(true)}
                            >
                                <Plus aria-hidden="true" />
                                <span>Record Payment</span>
                            </Button>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <Card className="gap-1.5 py-4">
                        <CardHeader className="px-5 pb-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Confirmed Total
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="px-5">
                            <div className="text-2xl font-semibold tracking-tight tabular-nums">
                                {formatMinorAmount(
                                    summary.confirmedTotalMinor,
                                    currency,
                                )}
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                                {summary.confirmedCount}{' '}
                                {summary.confirmedCount === 1
                                    ? 'payment'
                                    : 'payments'}
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="gap-1.5 py-4">
                        <CardHeader className="px-5 pb-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Pending Total
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="px-5">
                            <div className="text-2xl font-semibold tracking-tight tabular-nums">
                                {formatMinorAmount(
                                    summary.pendingTotalMinor,
                                    currency,
                                )}
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                                {summary.pendingCount}{' '}
                                {summary.pendingCount === 1
                                    ? 'payment awaiting confirmation'
                                    : 'payments awaiting confirmation'}
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="gap-1.5 py-4">
                        <CardHeader className="px-5 pb-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Voided
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="px-5">
                            <div className="text-2xl font-semibold tracking-tight tabular-nums">
                                {summary.voidedCount}
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                                {formatMinorAmount(
                                    summary.voidedTotalMinor,
                                    currency,
                                )}{' '}
                                excluded from totals
                            </p>
                        </CardContent>
                    </Card>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {DATE_PRESETS.map((preset) => {
                        const isActive = filters.preset === preset.key;

                        return (
                            <Link
                                key={preset.key}
                                href={paymentsIndex.url({
                                    query: buildPresetQuery(preset.key),
                                })}
                                preserveScroll
                                className={cn(
                                    'inline-flex items-center rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
                                    isActive
                                        ? 'border-primary bg-primary text-primary-foreground'
                                        : 'border-border bg-card text-foreground hover:bg-accent',
                                )}
                            >
                                {preset.label}
                            </Link>
                        );
                    })}
                </div>

                <Card className="py-4">
                    <CardContent className="px-4 sm:px-5">
                        <form
                            onSubmit={applyFilters}
                            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_150px_150px_150px_150px_auto] lg:items-end"
                        >
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="payments-search">Search</Label>
                                <div className="relative">
                                    <Search
                                        aria-hidden="true"
                                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                    />
                                    <Input
                                        id="payments-search"
                                        type="search"
                                        placeholder={`${labels.client}, payer, or reference…`}
                                        value={searchInput}
                                        onChange={(event) =>
                                            setSearchInput(event.target.value)
                                        }
                                        className="pl-9"
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="payments-date-from">From</Label>
                                <Input
                                    id="payments-date-from"
                                    type="date"
                                    value={dateFromInput}
                                    onChange={(event) =>
                                        setDateFromInput(event.target.value)
                                    }
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="payments-date-to">To</Label>
                                <Input
                                    id="payments-date-to"
                                    type="date"
                                    value={dateToInput}
                                    onChange={(event) =>
                                        setDateToInput(event.target.value)
                                    }
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="payments-status">Status</Label>
                                <Select
                                    value={statusInput}
                                    onValueChange={setStatusInput}
                                >
                                    <SelectTrigger id="payments-status">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            All statuses
                                        </SelectItem>
                                        <SelectItem value="confirmed">
                                            Confirmed
                                        </SelectItem>
                                        <SelectItem value="pending">
                                            Pending
                                        </SelectItem>
                                        <SelectItem value="voided">
                                            Voided
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="payments-method">Method</Label>
                                <Select
                                    value={methodInput}
                                    onValueChange={setMethodInput}
                                >
                                    <SelectTrigger id="payments-method">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            All methods
                                        </SelectItem>
                                        {methodOptions.map((option) => (
                                            <SelectItem
                                                key={option.value}
                                                value={option.value}
                                            >
                                                {option.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex items-center gap-2">
                                <Button type="submit">Apply</Button>
                                {hasActiveFilters && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        onClick={clearFilters}
                                        title="Clear filters"
                                        aria-label="Clear filters"
                                    >
                                        <X aria-hidden="true" />
                                    </Button>
                                )}
                            </div>
                        </form>
                    </CardContent>
                </Card>

                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {payments.data.length === 0 ? (
                            <EmptyState
                                icon={Wallet}
                                title="No payments found"
                                description="Record a client payment or adjust your date and status filters to view transactions."
                                action={
                                    permissions.createPayments ? (
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() =>
                                                setRecordPaymentOpen(true)
                                            }
                                        >
                                            <Plus aria-hidden="true" />
                                            <span>Record Payment</span>
                                        </Button>
                                    ) : undefined
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                                        <tr>
                                            <th className="px-4 py-3">
                                                Date / Time
                                            </th>
                                            <th className="px-4 py-3">
                                                {labels.client}
                                            </th>
                                            <th className="px-4 py-3">
                                                Method &amp; Details
                                            </th>
                                            <th className="px-4 py-3">
                                                Status
                                            </th>
                                            <th className="px-4 py-3 text-right">
                                                Amount
                                            </th>
                                            <th className="px-4 py-3 text-right">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
                                        {payments.data.map((payment) => {
                                            const isVoided =
                                                payment.status === 'voided';

                                            return (
                                                <tr
                                                    key={payment.id}
                                                    className="align-top"
                                                >
                                                    <td className="px-4 py-3 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                                                        <FormattedTimestamp
                                                            iso={
                                                                payment.paidAt ??
                                                                payment.createdAt
                                                            }
                                                        />
                                                        <p className="mt-0.5 text-[11px]">
                                                            {payment.paidAt
                                                                ? 'Paid'
                                                                : 'Created'}
                                                        </p>
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <Link
                                                            href={showClient.url(
                                                                payment.clientId,
                                                            )}
                                                            prefetch
                                                            className="font-medium text-foreground underline-offset-4 hover:underline"
                                                        >
                                                            {payment.clientName ??
                                                                '—'}
                                                        </Link>
                                                        {payment.serviceRecordTitle && (
                                                            <p className="mt-0.5 text-xs text-muted-foreground">
                                                                {
                                                                    payment.serviceRecordTitle
                                                                }
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <Badge variant="outline">
                                                                {
                                                                    payment.methodLabel
                                                                }
                                                            </Badge>
                                                            {payment.replacesPaymentId && (
                                                                <Badge variant="info">
                                                                    Replacement
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                                                            {payment.payerType ===
                                                                'third_party' &&
                                                                payment.payerName && (
                                                                    <span>
                                                                        Payer:{' '}
                                                                        {
                                                                            payment.payerName
                                                                        }
                                                                    </span>
                                                                )}
                                                            {payment.providerReference && (
                                                                <span className="tabular-nums">
                                                                    Ref:{' '}
                                                                    {
                                                                        payment.providerReference
                                                                    }
                                                                </span>
                                                            )}
                                                        </div>
                                                        {isVoided &&
                                                            payment.voidReason && (
                                                                <p className="mt-1 text-xs text-muted-foreground">
                                                                    Voided
                                                                    {payment.voidedByName
                                                                        ? ` by ${payment.voidedByName}`
                                                                        : ''}
                                                                    :{' '}
                                                                    {
                                                                        payment.voidReason
                                                                    }
                                                                </p>
                                                            )}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        <Badge
                                                            variant={statusBadgeVariant(
                                                                payment.status,
                                                            )}
                                                        >
                                                            {statusLabel(
                                                                payment.status,
                                                            )}
                                                        </Badge>
                                                    </td>
                                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                                        <span
                                                            className={cn(
                                                                'font-semibold tabular-nums',
                                                                isVoided
                                                                    ? 'text-muted-foreground line-through'
                                                                    : 'text-foreground',
                                                            )}
                                                        >
                                                            {formatMinorAmount(
                                                                payment.amountMinor,
                                                                payment.currency,
                                                            )}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                                        <div className="inline-flex items-center justify-end gap-1">
                                                            {permissions.createPayments && (
                                                                <Button
                                                                    asChild
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    title="Print Summary"
                                                                >
                                                                    <Link
                                                                        href={printPayment.url(
                                                                            payment.id,
                                                                        )}
                                                                        aria-label="Print Summary"
                                                                    >
                                                                        <Printer aria-hidden="true" />
                                                                    </Link>
                                                                </Button>
                                                            )}

                                                            {permissions.confirmPayments &&
                                                                payment.status ===
                                                                    'pending' && (
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        onClick={() =>
                                                                            setConfirmingPayment(
                                                                                payment,
                                                                            )
                                                                        }
                                                                    >
                                                                        <Check aria-hidden="true" />
                                                                        <span>
                                                                            Confirm
                                                                        </span>
                                                                    </Button>
                                                                )}

                                                            {permissions.voidOrReplacePayments &&
                                                                payment.status ===
                                                                    'confirmed' && (
                                                                    <Button
                                                                        type="button"
                                                                        variant="outline"
                                                                        size="sm"
                                                                        onClick={() =>
                                                                            setReplacingPayment(
                                                                                payment,
                                                                            )
                                                                        }
                                                                    >
                                                                        <RefreshCw aria-hidden="true" />
                                                                        <span>
                                                                            Replace
                                                                        </span>
                                                                    </Button>
                                                                )}

                                                            {permissions.voidOrReplacePayments &&
                                                                payment.status !==
                                                                    'voided' && (
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        onClick={() =>
                                                                            setVoidingPayment(
                                                                                payment,
                                                                            )
                                                                        }
                                                                    >
                                                                        <Ban aria-hidden="true" />
                                                                        <span>
                                                                            Void
                                                                        </span>
                                                                    </Button>
                                                                )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {payments.total > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                        <span className="tabular-nums">
                            Showing {payments.from ?? 0}–{payments.to ?? 0} of{' '}
                            {payments.total} payments
                        </span>

                        <div className="flex items-center gap-2">
                            {payments.prevPageUrl ? (
                                <Button asChild variant="outline" size="sm">
                                    <Link
                                        href={payments.prevPageUrl}
                                        preserveScroll
                                    >
                                        Previous
                                    </Link>
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled
                                >
                                    Previous
                                </Button>
                            )}

                            {payments.nextPageUrl ? (
                                <Button asChild variant="outline" size="sm">
                                    <Link
                                        href={payments.nextPageUrl}
                                        preserveScroll
                                    >
                                        Next
                                    </Link>
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled
                                >
                                    Next
                                </Button>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <PaymentFormDialog
                open={recordPaymentOpen}
                onOpenChange={setRecordPaymentOpen}
                currency={currency}
                defaultPaidAtLocal={defaultPaidAtLocal}
            />

            <ConfirmPaymentDialog
                payment={confirmingPayment}
                defaultPaidAtLocal={defaultPaidAtLocal}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setConfirmingPayment(null);
                    }
                }}
            />

            <ReplacePaymentDialog
                payment={replacingPayment}
                serviceRecords={replaceServiceRecords}
                defaultPaidAtLocal={defaultPaidAtLocal}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setReplacingPayment(null);
                    }
                }}
            />

            <VoidPaymentDialog
                payment={voidingPayment}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setVoidingPayment(null);
                    }
                }}
            />
        </>
    );
}
