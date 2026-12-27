import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import {
    Ban,
    Check,
    Download,
    Eye,
    Mail,
    MoreHorizontal,
    Pencil,
    Plus,
    Printer,
    Receipt,
    RefreshCw,
    Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
    search as searchClients,
    show as showClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import {
    index as paymentsIndex,
    print as printPayments,
} from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import { show as printPayment } from '@/actions/App/Http/Controllers/Workspace/PaymentPrintController';
import {
    send as sendPaymentReceipt,
    show as showPaymentReceipt,
} from '@/actions/App/Http/Controllers/Workspace/PaymentReceiptController';
import {
    SendClientMessageDialog,
    type ClientMessageWarning,
} from '@/components/send-client-message-dialog';
import { buildPaymentReceiptMessage } from '@/lib/payment-receipt-message';
import {
    TableActiveFilters,
    type ActiveFilterChip,
} from '@/components/data-table/table-active-filters';
import { TableFilterBar } from '@/components/data-table/table-filter-bar';
import { TablePaginationBar } from '@/components/data-table/table-pagination-bar';
import { TablePrintMenu } from '@/components/data-table/table-print-menu';
import { useTableDensity } from '@/components/data-table/use-table-density';
import { useTableSelection } from '@/components/data-table/use-table-selection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/workspace/empty-state';
import { index as checkoutIndex } from '@/actions/App/Http/Controllers/Workspace/CounterCheckoutController';
import { isModifiedClick } from '@/components/workspace/client-quick-view-sheet';
import { PaymentDetailSheet } from '@/components/workspace/payment-detail-sheet';
import type { WorkspaceRecordSheetTab } from '@/components/workspace/workspace-record-sheet';
import { isInteractiveRowClick } from '@/lib/row-click';
import { isTourSampleId } from '@/lib/workflow-sample-data';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import {
    PaymentFormDialog,
    type EditablePendingPayment,
} from '@/components/workspace/payment-form-dialog';
import {
    ConfirmPaymentDialog,
    ReplacePaymentDialog,
    VoidPaymentDialog,
} from '@/components/workspace/payment-lifecycle-dialogs';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import {
    getVerticalSampleService,
    notifyTourSampleAction,
    shouldShowTourSample,
    TOUR_SAMPLE_CLIENT_NAME,
} from '@/lib/workflow-sample-data';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';
import { cn } from '@/lib/utils';
import { exportMethod as exportPayments } from '@/routes/workspace/payments';
import type { PaymentItem, PaymentServiceRecordOption } from '@/types';

type PaymentPreset =
    'today' | 'last_7_days' | 'this_month' | 'all_time' | 'custom';

type PaymentsIndexProps = {
    filters: {
        preset: PaymentPreset;
        date_from: string;
        date_to: string;
        status: string;
        method: string;
        search: string;
        perPage?: number;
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
    const { organization, labels, permissions } = useWorkspaceOrganization();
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
    const [receiptTarget, setReceiptTarget] = useState<{
        payment: PaymentItem;
        subject: string;
        body: string;
        warnings: ClientMessageWarning[];
    } | null>(null);
    const [sendingReceipt, setSendingReceipt] = useState(false);
    const [detailPayment, setDetailPayment] = useState<PaymentItem | null>(
        null,
    );
    const [detailInitialTab, setDetailInitialTab] =
        useState<WorkspaceRecordSheetTab>('details');

    const openPaymentDetail = (
        payment: PaymentItem,
        tab: WorkspaceRecordSheetTab = 'details',
    ) => {
        setDetailInitialTab(tab);
        setDetailPayment(payment);
    };

    const openSendReceipt = (payment: PaymentItem) => {
        const msg = buildPaymentReceiptMessage(payment, organization);
        const warnings: ClientMessageWarning[] = [];
        if (payment.lastReceiptSentAt) {
            const elapsedMs =
                new Date().getTime() -
                new Date(payment.lastReceiptSentAt).getTime();
            const hours = Math.max(0, Math.floor(elapsedMs / (60 * 60 * 1000)));
            const ago =
                hours < 1
                    ? 'less than an hour ago'
                    : hours < 24
                      ? `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
                      : `${Math.floor(hours / 24)} ${Math.floor(hours / 24) === 1 ? 'day' : 'days'} ago`;
            warnings.push({
                key: 'already-sent',
                message: `Receipt already sent ${ago}. You can still send it again.`,
                variant: 'warning',
            });
        }
        setReceiptTarget({
            payment,
            subject: msg.subject,
            body: msg.body,
            warnings,
        });
    };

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
    const [editingPayment, setEditingPayment] =
        useState<EditablePendingPayment | null>(null);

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
        const query: Record<string, string | number> = {};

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

    const [isFetching, setIsFetching] = useState(false);
    const { cellPaddingClass, headPaddingClass } = useTableDensity();
    const paymentIds = payments.data.map((p) => p.id);
    const {
        selectedIds,
        allSelected,
        someSelected,
        isSelected,
        toggleRow,
        toggleAll,
        clearSelection,
    } = useTableSelection(paymentIds);

    const visitWithFilters = (
        overrides?: Partial<{
            preset: PaymentPreset;
            date_from: string;
            date_to: string;
            status: string;
            method: string;
            search: string;
            per_page: number;
        }>,
    ) => {
        const nextDateFrom = overrides?.date_from ?? dateFromInput;
        const nextDateTo = overrides?.date_to ?? dateToInput;
        const nextStatus = overrides?.status ?? statusInput;
        const nextMethod = overrides?.method ?? methodInput;
        const nextSearch = (overrides?.search ?? searchInput).trim();
        const nextPerPage = overrides?.per_page ?? filters.perPage ?? 10;

        const query: Record<string, string | number> = {};
        if (overrides?.preset) {
            query.preset = overrides.preset;
        } else if (nextDateFrom !== '' || nextDateTo !== '') {
            query.preset = 'custom';
            if (nextDateFrom !== '') {
                query.date_from = nextDateFrom;
            }
            if (nextDateTo !== '') {
                query.date_to = nextDateTo;
            }
        } else {
            query.preset = 'all_time';
        }
        if (nextStatus !== 'all') {
            query.status = nextStatus;
        }
        if (nextMethod !== 'all') {
            query.method = nextMethod;
        }
        if (nextSearch !== '') {
            query.search = nextSearch;
        }
        if (nextPerPage !== 10) {
            query.per_page = nextPerPage;
        }

        router.get(
            paymentsIndex.url({ query }),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setIsFetching(true),
                onFinish: () => setIsFetching(false),
            },
        );
    };

    const clearFilters = () => {
        setSearchInput('');
        setDateFromInput('');
        setDateToInput('');
        setStatusInput('all');
        setMethodInput('all');

        router.get(
            paymentsIndex.url(),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setIsFetching(true),
                onFinish: () => setIsFetching(false),
            },
        );
    };

    const activeFilterChips: ActiveFilterChip[] = [];
    if (filters.preset !== 'all_time') {
        activeFilterChips.push({
            key: 'dates',
            label: 'Dates',
            value:
                filters.preset === 'custom'
                    ? `${filters.date_from || '…'} to ${filters.date_to || '…'}`
                    : (DATE_PRESETS.find((p) => p.key === filters.preset)
                          ?.label ?? filters.preset),
            onRemove: () => {
                setDateFromInput('');
                setDateToInput('');
                visitWithFilters({
                    preset: 'all_time',
                    date_from: '',
                    date_to: '',
                });
            },
        });
    }
    if (filters.status !== 'all') {
        activeFilterChips.push({
            key: 'status',
            label: 'Status',
            value: filters.status,
            onRemove: () => {
                setStatusInput('all');
                visitWithFilters({ status: 'all' });
            },
        });
    }
    if (filters.method !== 'all') {
        activeFilterChips.push({
            key: 'method',
            label: 'Method',
            value:
                methodOptions.find((m) => m.value === filters.method)?.label ??
                filters.method,
            onRemove: () => {
                setMethodInput('all');
                visitWithFilters({ method: 'all' });
            },
        });
    }
    if (filters.search !== '') {
        activeFilterChips.push({
            key: 'search',
            label: 'Search',
            value: `"${filters.search}"`,
            onRemove: () => {
                setSearchInput('');
                visitWithFilters({ search: '' });
            },
        });
    }

    const tourActive = useWorkflowTourStore((state) => state.tourActive);
    const activeTourId = useWorkflowTourStore((state) => state.activeTourId);
    const showTourSample = shouldShowTourSample(tourActive, activeTourId, [
        'record-payments',
    ]);
    const sampleService = getVerticalSampleService(organization?.presetKey);

    const buildPrintUrl = (ids?: (string | number)[]) =>
        printPayments.url({
            query: ids
                ? { ids: ids.join(',') }
                : {
                      ...(filters.preset !== 'all_time'
                          ? { preset: filters.preset }
                          : {}),
                      ...(filters.date_from !== ''
                          ? { date_from: filters.date_from }
                          : {}),
                      ...(filters.date_to !== ''
                          ? { date_to: filters.date_to }
                          : {}),
                      ...(filters.status !== 'all'
                          ? { status: filters.status }
                          : {}),
                      ...(filters.method !== 'all'
                          ? { method: filters.method }
                          : {}),
                      ...(filters.search !== ''
                          ? { search: filters.search }
                          : {}),
                  },
        });

    return (
        <>
            <Head title="Payment Ledger" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div
                    data-tour="payments-page-header"
                    className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center"
                >
                    <div className="min-w-0">
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            Payment Ledger
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Browse, confirm, void/replace, and export payments
                            in {timezone}.
                        </p>
                    </div>

                    <div
                        data-tour="payments-export-print"
                        className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end"
                    >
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

                <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-muted/70 p-1">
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
                                    'inline-flex h-8 items-center rounded-lg px-3 text-xs font-medium transition-colors sm:text-sm',
                                    isActive
                                        ? 'bg-primary text-primary-foreground shadow-xs'
                                        : 'text-muted-foreground hover:bg-card/80 hover:text-foreground',
                                )}
                            >
                                {preset.label}
                            </Link>
                        );
                    })}
                </div>

                <Card className="py-4">
                    <CardContent className="px-4 sm:px-5">
                        <div className="relative space-y-3">
                            <TableFilterBar
                                searchValue={searchInput}
                                onSearchChange={setSearchInput}
                                onDebouncedSearch={(value) =>
                                    visitWithFilters({ search: value })
                                }
                                searchPlaceholder={`${labels.client}, payer, or reference…`}
                                searchAriaLabel="Search payments"
                                isLoading={isFetching}
                                selectedCount={selectedIds.length}
                                onClearSelection={clearSelection}
                                onPrintSelected={() =>
                                    router.visit(buildPrintUrl(selectedIds))
                                }
                                printMenu={
                                    <TablePrintMenu
                                        currentViewIds={paymentIds}
                                        selectedIds={selectedIds}
                                        buildPrintUrl={buildPrintUrl}
                                    />
                                }
                            >
                                <Input
                                    id="payments-date-from"
                                    type="date"
                                    aria-label="From date"
                                    value={dateFromInput}
                                    onChange={(event) => {
                                        const next = event.target.value;
                                        setDateFromInput(next);
                                        visitWithFilters({
                                            preset: 'custom',
                                            date_from: next,
                                        });
                                    }}
                                    className="h-9 min-w-[136px] flex-1 sm:w-[150px] sm:flex-none"
                                />

                                <Input
                                    id="payments-date-to"
                                    type="date"
                                    aria-label="To date"
                                    value={dateToInput}
                                    onChange={(event) => {
                                        const next = event.target.value;
                                        setDateToInput(next);
                                        visitWithFilters({
                                            preset: 'custom',
                                            date_to: next,
                                        });
                                    }}
                                    className="h-9 min-w-[136px] flex-1 sm:w-[150px] sm:flex-none"
                                />

                                <Select
                                    value={statusInput}
                                    onValueChange={(value) => {
                                        setStatusInput(value);
                                        visitWithFilters({ status: value });
                                    }}
                                >
                                    <SelectTrigger
                                        id="payments-status"
                                        className="h-9 w-full sm:w-[145px]"
                                    >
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

                                <Select
                                    value={methodInput}
                                    onValueChange={(value) => {
                                        setMethodInput(value);
                                        visitWithFilters({ method: value });
                                    }}
                                >
                                    <SelectTrigger
                                        id="payments-method"
                                        className="h-9 w-full sm:w-[145px]"
                                    >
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
                            </TableFilterBar>

                            <TableActiveFilters
                                filters={activeFilterChips}
                                totalResults={payments.total}
                                onClearAll={clearFilters}
                            />
                        </div>
                    </CardContent>
                </Card>

                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {payments.data.length === 0 && !showTourSample ? (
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
                                            <th
                                                className={`w-10 ${headPaddingClass}`}
                                            >
                                                <Checkbox
                                                    checked={
                                                        allSelected
                                                            ? true
                                                            : someSelected
                                                              ? 'indeterminate'
                                                              : false
                                                    }
                                                    onCheckedChange={(
                                                        checked,
                                                    ) =>
                                                        toggleAll(
                                                            checked === true,
                                                        )
                                                    }
                                                    aria-label="Select all payments on page"
                                                />
                                            </th>
                                            <th className={headPaddingClass}>
                                                Date / Time
                                            </th>
                                            <th className={headPaddingClass}>
                                                {labels.client}
                                            </th>
                                            <th className={headPaddingClass}>
                                                Method &amp; Details
                                            </th>
                                            <th className={headPaddingClass}>
                                                Status
                                            </th>
                                            <th
                                                className={`${headPaddingClass} text-right`}
                                            >
                                                Amount
                                            </th>
                                            <th
                                                className={`${headPaddingClass} text-right`}
                                            >
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
                                        {showTourSample && (
                                            <>
                                                <tr className="border-l-2 border-l-primary bg-primary/[0.03] align-top">
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <Checkbox
                                                            disabled
                                                            aria-label="Sample pending payment row"
                                                        />
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} text-xs whitespace-nowrap text-muted-foreground tabular-nums`}
                                                    >
                                                        <div className="flex flex-col gap-0.5">
                                                            <span>Today</span>
                                                            <span className="text-[11px]">
                                                                Created
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <div className="flex flex-col gap-0.5">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <span className="font-medium text-foreground">
                                                                    {
                                                                        TOUR_SAMPLE_CLIENT_NAME
                                                                    }
                                                                </span>
                                                                <Badge variant="tagAccent">
                                                                    Tour Sample
                                                                </Badge>
                                                            </div>
                                                            <span className="text-xs text-muted-foreground">
                                                                {
                                                                    sampleService.title
                                                                }
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <Badge variant="tag">
                                                            GCash
                                                        </Badge>
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <Badge variant="warning">
                                                            Pending
                                                        </Badge>
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} text-right font-medium text-foreground tabular-nums`}
                                                    >
                                                        {formatMinorAmount(
                                                            50000,
                                                            currency,
                                                        )}
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} text-right`}
                                                    >
                                                        <div className="flex items-center justify-end gap-1">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                data-tour="sample-payment-edit-btn"
                                                                onClick={
                                                                    notifyTourSampleAction
                                                                }
                                                            >
                                                                <Pencil aria-hidden="true" />
                                                                <span>
                                                                    Edit
                                                                </span>
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="default"
                                                                data-tour="sample-payment-confirm-btn"
                                                                onClick={
                                                                    notifyTourSampleAction
                                                                }
                                                            >
                                                                <Check aria-hidden="true" />
                                                                <span>
                                                                    Confirm
                                                                </span>
                                                            </Button>
                                                        </div>
                                                    </td>
                                                </tr>
                                                {organization?.currentRole ===
                                                    'owner' && (
                                                    <tr className="border-l-2 border-l-primary bg-primary/[0.03] align-top">
                                                        <td
                                                            className={
                                                                cellPaddingClass
                                                            }
                                                        >
                                                            <Checkbox
                                                                disabled
                                                                aria-label="Sample confirmed payment row"
                                                            />
                                                        </td>
                                                        <td
                                                            className={`${cellPaddingClass} text-xs whitespace-nowrap text-muted-foreground tabular-nums`}
                                                        >
                                                            <div className="flex flex-col gap-0.5">
                                                                <span>
                                                                    Today
                                                                </span>
                                                                <span className="text-[11px]">
                                                                    Paid
                                                                </span>
                                                            </div>
                                                        </td>
                                                        <td
                                                            className={
                                                                cellPaddingClass
                                                            }
                                                        >
                                                            <div className="flex flex-col gap-0.5">
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    <span className="font-medium text-foreground">
                                                                        {
                                                                            TOUR_SAMPLE_CLIENT_NAME
                                                                        }
                                                                    </span>
                                                                    <Badge variant="tagAccent">
                                                                        Tour
                                                                        Sample
                                                                    </Badge>
                                                                </div>
                                                                <span className="text-xs text-muted-foreground">
                                                                    {
                                                                        sampleService.title
                                                                    }
                                                                </span>
                                                            </div>
                                                        </td>
                                                        <td
                                                            className={
                                                                cellPaddingClass
                                                            }
                                                        >
                                                            <Badge variant="tag">
                                                                Cash
                                                            </Badge>
                                                        </td>
                                                        <td
                                                            className={
                                                                cellPaddingClass
                                                            }
                                                        >
                                                            <Badge variant="success">
                                                                Confirmed
                                                            </Badge>
                                                        </td>
                                                        <td
                                                            className={`${cellPaddingClass} text-right font-medium text-foreground tabular-nums`}
                                                        >
                                                            {formatMinorAmount(
                                                                100000,
                                                                currency,
                                                            )}
                                                        </td>
                                                        <td
                                                            className={`${cellPaddingClass} text-right`}
                                                        >
                                                            <div className="flex items-center justify-end gap-1">
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    data-tour="sample-payment-void-replace-btn"
                                                                    onClick={
                                                                        notifyTourSampleAction
                                                                    }
                                                                >
                                                                    <RefreshCw aria-hidden="true" />
                                                                    <span>
                                                                        Void /
                                                                        Replace
                                                                    </span>
                                                                </Button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                )}
                                            </>
                                        )}
                                        {payments.data.map((payment) => {
                                            const isVoided =
                                                payment.status === 'voided';

                                            return (
                                                <tr
                                                    key={payment.id}
                                                    onClick={(event) => {
                                                        if (
                                                            isInteractiveRowClick(
                                                                event,
                                                            )
                                                        ) {
                                                            return;
                                                        }
                                                        openPaymentDetail(
                                                            payment,
                                                            'details',
                                                        );
                                                    }}
                                                    className={cn(
                                                        'cursor-pointer align-top transition-colors hover:bg-muted/35',
                                                        isSelected(
                                                            payment.id,
                                                        ) &&
                                                            'bg-primary/[0.04]',
                                                    )}
                                                >
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <Checkbox
                                                            checked={isSelected(
                                                                payment.id,
                                                            )}
                                                            onCheckedChange={(
                                                                checked,
                                                            ) =>
                                                                toggleRow(
                                                                    payment.id,
                                                                    checked ===
                                                                        true,
                                                                )
                                                            }
                                                            aria-label={`Select payment ${payment.id}`}
                                                        />
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} text-xs whitespace-nowrap text-muted-foreground tabular-nums`}
                                                    >
                                                        <div className="flex flex-col gap-0.5">
                                                            <FormattedTimestamp
                                                                iso={
                                                                    payment.paidAt ??
                                                                    payment.createdAt
                                                                }
                                                            />
                                                            <span className="text-[11px]">
                                                                {payment.paidAt
                                                                    ? 'Paid'
                                                                    : 'Created'}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <div className="flex flex-col gap-0.5">
                                                            <Link
                                                                href={showClient.url(
                                                                    payment.clientId,
                                                                )}
                                                                prefetch
                                                                onClick={(
                                                                    event,
                                                                ) => {
                                                                    if (
                                                                        !isModifiedClick(
                                                                            event,
                                                                        ) &&
                                                                        !isTourSampleId(
                                                                            payment.clientId,
                                                                        )
                                                                    ) {
                                                                        event.preventDefault();
                                                                        openPaymentDetail(
                                                                            payment,
                                                                            'client',
                                                                        );
                                                                    }
                                                                }}
                                                                className="font-medium text-foreground underline-offset-4 hover:underline"
                                                            >
                                                                {payment.clientName ??
                                                                    '—'}
                                                            </Link>
                                                            {payment.serviceRecordTitle && (
                                                                <span className="text-xs text-muted-foreground">
                                                                    {
                                                                        payment.serviceRecordTitle
                                                                    }
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <Badge variant="tag">
                                                                {
                                                                    payment.methodLabel
                                                                }
                                                            </Badge>
                                                            {payment.replacesPaymentId && (
                                                                <Badge variant="tagAccent">
                                                                    Replacement
                                                                </Badge>
                                                            )}
                                                            {payment.counterSaleSlipNumber && (
                                                                <Link
                                                                    href={checkoutIndex.url(
                                                                        {
                                                                            query: {
                                                                                tab: 'slips',
                                                                                search: payment.counterSaleSlipNumber,
                                                                            },
                                                                        },
                                                                    )}
                                                                    className="inline-flex items-center rounded-md border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-muted"
                                                                >
                                                                    Slip:{' '}
                                                                    {
                                                                        payment.counterSaleSlipNumber
                                                                    }
                                                                </Link>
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
                                                        <div className="inline-flex flex-nowrap items-center justify-end gap-1">
                                                            {payment.status ===
                                                                'pending' &&
                                                                permissions.confirmPayments && (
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

                                                            {payment.status ===
                                                                'pending' &&
                                                                !permissions.confirmPayments &&
                                                                permissions.createPayments && (
                                                                    <Button
                                                                        type="button"
                                                                        variant="outline"
                                                                        size="sm"
                                                                        onClick={() =>
                                                                            setEditingPayment(
                                                                                payment,
                                                                            )
                                                                        }
                                                                    >
                                                                        <Pencil aria-hidden="true" />
                                                                        <span>
                                                                            Edit
                                                                        </span>
                                                                    </Button>
                                                                )}

                                                            {payment.status ===
                                                                'confirmed' && (
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() =>
                                                                        openSendReceipt(
                                                                            payment,
                                                                        )
                                                                    }
                                                                >
                                                                    <Mail aria-hidden="true" />
                                                                    <span>
                                                                        Receipt
                                                                    </span>
                                                                </Button>
                                                            )}

                                                            <DropdownMenu>
                                                                <DropdownMenuTrigger
                                                                    asChild
                                                                >
                                                                    <Button
                                                                        type="button"
                                                                        size="icon-sm"
                                                                        variant="ghost"
                                                                        aria-label={`More actions for payment ${payment.id}`}
                                                                    >
                                                                        <MoreHorizontal
                                                                            aria-hidden="true"
                                                                            className="size-4"
                                                                        />
                                                                    </Button>
                                                                </DropdownMenuTrigger>
                                                                <DropdownMenuContent
                                                                    align="end"
                                                                    className="w-48"
                                                                >
                                                                    <DropdownMenuItem
                                                                        onSelect={() =>
                                                                            openPaymentDetail(
                                                                                payment,
                                                                                'details',
                                                                            )
                                                                        }
                                                                    >
                                                                        <Eye
                                                                            aria-hidden="true"
                                                                            className="mr-2 size-4"
                                                                        />
                                                                        View
                                                                        Details
                                                                    </DropdownMenuItem>

                                                                    {payment.status ===
                                                                        'pending' &&
                                                                        (permissions.createPayments ||
                                                                            permissions.confirmPayments) && (
                                                                            <DropdownMenuItem
                                                                                onSelect={() =>
                                                                                    setEditingPayment(
                                                                                        payment,
                                                                                    )
                                                                                }
                                                                            >
                                                                                <Pencil
                                                                                    aria-hidden="true"
                                                                                    className="mr-2 size-4"
                                                                                />
                                                                                Edit
                                                                                Payment
                                                                            </DropdownMenuItem>
                                                                        )}

                                                                    {payment.status ===
                                                                        'confirmed' && (
                                                                        <DropdownMenuItem
                                                                            asChild
                                                                        >
                                                                            <a
                                                                                href={showPaymentReceipt.url(
                                                                                    payment.id,
                                                                                )}
                                                                                target="_blank"
                                                                                rel="noreferrer"
                                                                            >
                                                                                <Receipt
                                                                                    aria-hidden="true"
                                                                                    className="mr-2 size-4"
                                                                                />
                                                                                Print
                                                                                Receipt
                                                                            </a>
                                                                        </DropdownMenuItem>
                                                                    )}

                                                                    {permissions.createPayments && (
                                                                        <DropdownMenuItem
                                                                            asChild
                                                                        >
                                                                            <Link
                                                                                href={printPayment.url(
                                                                                    payment.id,
                                                                                )}
                                                                            >
                                                                                <Printer
                                                                                    aria-hidden="true"
                                                                                    className="mr-2 size-4"
                                                                                />
                                                                                Print
                                                                                Summary
                                                                            </Link>
                                                                        </DropdownMenuItem>
                                                                    )}

                                                                    {permissions.voidOrReplacePayments &&
                                                                        payment.status !==
                                                                            'voided' &&
                                                                        (payment.counterSaleId ? (
                                                                            <>
                                                                                <DropdownMenuSeparator />
                                                                                <DropdownMenuItem
                                                                                    asChild
                                                                                >
                                                                                    <Link
                                                                                        href={checkoutIndex.url(
                                                                                            {
                                                                                                query: {
                                                                                                    tab: 'slips',
                                                                                                    search:
                                                                                                        payment.counterSaleSlipNumber ??
                                                                                                        '',
                                                                                                },
                                                                                            },
                                                                                        )}
                                                                                    >
                                                                                        <Receipt
                                                                                            aria-hidden="true"
                                                                                            className="mr-2 size-4"
                                                                                        />
                                                                                        Void
                                                                                        in
                                                                                        Counter
                                                                                        Checkout
                                                                                    </Link>
                                                                                </DropdownMenuItem>
                                                                            </>
                                                                        ) : (
                                                                            <>
                                                                                <DropdownMenuSeparator />
                                                                                {payment.status ===
                                                                                    'confirmed' && (
                                                                                    <DropdownMenuItem
                                                                                        onSelect={() =>
                                                                                            setReplacingPayment(
                                                                                                payment,
                                                                                            )
                                                                                        }
                                                                                    >
                                                                                        <RefreshCw
                                                                                            aria-hidden="true"
                                                                                            className="mr-2 size-4"
                                                                                        />
                                                                                        Replace
                                                                                        Payment
                                                                                    </DropdownMenuItem>
                                                                                )}
                                                                                <DropdownMenuItem
                                                                                    className="text-destructive focus:text-destructive"
                                                                                    onSelect={() =>
                                                                                        setVoidingPayment(
                                                                                            payment,
                                                                                        )
                                                                                    }
                                                                                >
                                                                                    <Ban
                                                                                        aria-hidden="true"
                                                                                        className="mr-2 size-4"
                                                                                    />
                                                                                    Void
                                                                                    Payment
                                                                                </DropdownMenuItem>
                                                                            </>
                                                                        ))}
                                                                </DropdownMenuContent>
                                                            </DropdownMenu>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <TablePaginationBar
                            currentPage={payments.currentPage}
                            lastPage={payments.lastPage}
                            total={payments.total}
                            from={payments.from}
                            to={payments.to}
                            perPage={filters.perPage ?? payments.perPage ?? 10}
                            onPerPageChange={(perPage) =>
                                visitWithFilters({ per_page: perPage })
                            }
                            onPageChange={(url) => {
                                if (url) {
                                    router.visit(url, { preserveScroll: true });
                                }
                            }}
                            prevPageUrl={payments.prevPageUrl}
                            nextPageUrl={payments.nextPageUrl}
                            itemLabel="payments"
                        />
                    </CardContent>
                </Card>
            </div>

            <PaymentFormDialog
                open={recordPaymentOpen || editingPayment !== null}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setRecordPaymentOpen(false);
                        setEditingPayment(null);
                    }
                }}
                editingPayment={editingPayment}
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

            <SendClientMessageDialog
                open={receiptTarget !== null}
                onOpenChange={(open) => {
                    if (!open && !sendingReceipt) {
                        setReceiptTarget(null);
                    }
                }}
                title="Send Acknowledgment Receipt"
                description={
                    receiptTarget
                        ? `${formatMinorAmount(receiptTarget.payment.amountMinor, receiptTarget.payment.currency)} · ${receiptTarget.payment.methodLabel}`
                        : undefined
                }
                clientName={receiptTarget?.payment.clientName ?? ''}
                clientEmail={receiptTarget?.payment.clientEmail ?? null}
                clientPhone={receiptTarget?.payment.clientPhone ?? null}
                defaultSubject={receiptTarget?.subject ?? ''}
                defaultMessage={receiptTarget?.body ?? ''}
                warnings={receiptTarget?.warnings ?? []}
                sendingEmail={sendingReceipt}
                onSendEmail={({ recipientEmail, subject, message }) => {
                    if (!receiptTarget) {
                        return;
                    }
                    setSendingReceipt(true);
                    router.post(
                        sendPaymentReceipt.url(receiptTarget.payment.id),
                        {
                            channel: 'email',
                            recipient_email: recipientEmail,
                            subject,
                            message,
                        },
                        {
                            preserveScroll: true,
                            onSuccess: () => setReceiptTarget(null),
                            onFinish: () => setSendingReceipt(false),
                        },
                    );
                }}
                onLogChannel={({ channel, subject, message }) => {
                    if (!receiptTarget) {
                        return;
                    }
                    router.post(
                        sendPaymentReceipt.url(receiptTarget.payment.id),
                        {
                            channel,
                            subject,
                            message,
                        },
                        {
                            preserveScroll: true,
                        },
                    );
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

            <PaymentDetailSheet
                payment={detailPayment}
                open={detailPayment !== null}
                initialTab={detailInitialTab}
                onOpenChange={(open) => {
                    if (!open) {
                        setDetailPayment(null);
                    }
                }}
                onConfirm={(payment) => setConfirmingPayment(payment)}
                onEdit={(payment) => setEditingPayment(payment)}
                onSendReceipt={(payment) => openSendReceipt(payment)}
                onReplace={(payment) => setReplacingPayment(payment)}
                onVoid={(payment) => setVoidingPayment(payment)}
            />
        </>
    );
}
