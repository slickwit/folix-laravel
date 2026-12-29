import { Head, Link, router, setLayoutProps, useForm } from '@inertiajs/react';
import { AlertTriangle, Building2, Clock, Loader2, Pencil } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { index as paymentsIndex } from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import {
    batchConfirm,
    index as receivablesIndex,
    print as printReceivables,
    updateReference,
} from '@/actions/App/Http/Controllers/Workspace/ReceivablesController';
import {
    TableActiveFilters,
    type ActiveFilterChip,
} from '@/components/data-table/table-active-filters';
import { TableFilterBar } from '@/components/data-table/table-filter-bar';
import { TablePaginationBar } from '@/components/data-table/table-pagination-bar';
import { TablePrintMenu } from '@/components/data-table/table-print-menu';
import { useTableDensity } from '@/components/data-table/use-table-density';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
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
import {
    PaymentFormDialog,
    type EditablePendingPayment,
} from '@/components/workspace/payment-form-dialog';
import { ConfirmPaymentDialog } from '@/components/workspace/payment-lifecycle-dialogs';
import { ReceivableDetailSheet } from '@/components/workspace/receivable-detail-sheet';
import { isModifiedClick } from '@/components/workspace/client-quick-view-sheet';
import type { WorkspaceRecordSheetTab } from '@/components/workspace/workspace-record-sheet';
import { isInteractiveRowClick } from '@/lib/row-click';
import type { PaymentItem } from '@/types';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import {
    getVerticalSampleService,
    notifyTourSampleAction,
    shouldShowTourSample,
    TOUR_SAMPLE_CLIENT_NAME,
} from '@/lib/workflow-sample-data';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';
import { cn } from '@/lib/utils';
import { edit as editOrganization } from '@/routes/organization';

type PayerSummary = {
    payerName: string;
    pendingCount: number;
    totalPendingMinor: number;
    oldestCreatedAt: string | null;
    oldestDays: number;
};

type ReceivableItem = {
    id: string;
    clientId: string;
    clientName: string | null;
    serviceRecordId: string | null;
    serviceRecordTitle: string | null;
    amountMinor: number;
    currency: string;
    method: string;
    methodLabel: string;
    payerName: string;
    providerReference: string | null;
    status: 'pending' | 'confirmed' | 'failed' | 'voided';
    paidAtLocal: string | null;
    createdAt: string | null;
    ageDays: number;
};

type ReceivablesIndexProps = {
    filters: {
        status: string;
        payer: string;
        aging: string;
        search: string;
        perPage?: number;
    };
    currency: string;
    timezone: string;
    defaultPaidAtLocal: string;
    summary: {
        totalPendingCount: number;
        totalPendingMinor: number;
    };
    payerSummaries: PayerSummary[];
    availablePayers: string[];
    receivables: {
        data: ReceivableItem[];
        currentPage: number;
        lastPage: number;
        total: number;
        from: number | null;
        to: number | null;
        prevPageUrl: string | null;
        nextPageUrl: string | null;
    };
};

function statusBadgeVariant(
    status: ReceivableItem['status'],
): 'warning' | 'success' | 'danger' | 'outline' {
    switch (status) {
        case 'pending':
            return 'warning';
        case 'confirmed':
            return 'success';
        case 'voided':
        case 'failed':
            return 'danger';
    }
}

export default function ReceivablesIndex({
    filters,
    currency,
    timezone,
    defaultPaidAtLocal,
    summary,
    payerSummaries,
    availablePayers,
    receivables,
}: ReceivablesIndexProps) {
    const { organization, labels, permissions } = useWorkspaceOrganization();
    const [statusInput, setStatusInput] = useState(filters.status);
    const [payerInput, setPayerInput] = useState(filters.payer);
    const [agingInput, setAgingInput] = useState(filters.aging);
    const [searchInput, setSearchInput] = useState(filters.search);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);

    const [editingRefItem, setEditingRefItem] = useState<ReceivableItem | null>(
        null,
    );
    const refForm = useForm({
        provider_reference: '',
    });

    const batchForm = useForm({
        payment_ids: [] as string[],
        payout_reference: '',
        paid_at: defaultPaidAtLocal,
    });

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: labels.receivables,
                    href: receivablesIndex(),
                },
            ],
        });
    }, [labels.receivables]);

    useEffect(() => {
        setStatusInput(filters.status);
        setPayerInput(filters.payer);
        setAgingInput(filters.aging);
        setSearchInput(filters.search);
        setSelectedIds([]);
    }, [filters.status, filters.payer, filters.aging, filters.search]);

    const pendingOnPage = useMemo(
        () => receivables.data.filter((item) => item.status === 'pending'),
        [receivables.data],
    );

    const allPendingSelected =
        pendingOnPage.length > 0 &&
        pendingOnPage.every((item) => selectedIds.includes(item.id));

    const selectedTotalMinor = useMemo(
        () =>
            receivables.data
                .filter((item) => selectedIds.includes(item.id))
                .reduce((sum, item) => sum + item.amountMinor, 0),
        [receivables.data, selectedIds],
    );

    const buildQuery = (overrides: Record<string, string | undefined> = {}) => {
        const query: Record<string, string | number> = {};
        const nextStatus = overrides.status ?? statusInput;
        const nextPayer = overrides.payer ?? payerInput;
        const nextAging = overrides.aging ?? agingInput;
        const nextSearch = overrides.search ?? searchInput;

        if (nextStatus && nextStatus !== 'pending') {
            query.status = nextStatus;
        }
        if (nextPayer && nextPayer !== 'all') {
            query.payer = nextPayer;
        }
        if (nextAging && nextAging !== 'all') {
            query.aging = nextAging;
        }
        if (nextSearch.trim() !== '') {
            query.search = nextSearch.trim();
        }
        const nextPerPage = filters.perPage ?? 10;
        if (nextPerPage !== 10) {
            query.per_page = nextPerPage;
        }

        return query;
    };

    const [isFetching, setIsFetching] = useState(false);
    const [editingPayment, setEditingPayment] =
        useState<EditablePendingPayment | null>(null);
    const [detailReceivable, setDetailReceivable] =
        useState<ReceivableItem | null>(null);
    const [detailInitialTab, setDetailInitialTab] =
        useState<WorkspaceRecordSheetTab>('details');
    const [confirmingReceivable, setConfirmingReceivable] =
        useState<PaymentItem | null>(null);

    const openReceivableDetail = (
        item: ReceivableItem,
        tab: WorkspaceRecordSheetTab = 'details',
    ) => {
        setDetailInitialTab(tab);
        setDetailReceivable(item);
    };

    const toConfirmPaymentItem = (item: ReceivableItem): PaymentItem => ({
        id: item.id,
        clientId: item.clientId,
        clientName: item.clientName,
        clientEmail: null,
        clientPhone: null,
        serviceRecordId: item.serviceRecordId,
        serviceRecordTitle: item.serviceRecordTitle,
        serviceRecordBilledMinor: null,
        serviceRecordConfirmedPaidMinor: null,
        amountMinor: item.amountMinor,
        amountFormatted: (item.amountMinor / 100).toFixed(2),
        currency: item.currency,
        method: item.method,
        methodLabel: item.methodLabel,
        payerType: 'third_party',
        payerName: item.payerName,
        status: item.status,
        providerReference: item.providerReference,
        paidAt: null,
        paidAtLocal: item.paidAtLocal,
        lastReceiptSentAt: null,
        createdAt: item.createdAt,
        replacesPaymentId: null,
        voidedAt: null,
        voidedByName: null,
        voidReason: null,
    });
    const { cellPaddingClass, headPaddingClass } = useTableDensity();
    const receivableIds = receivables.data.map((r) => r.id);

    const navigateFilters = (
        overrides: Record<string, string | number | undefined> = {},
    ) => {
        const nextQuery = buildQuery(
            overrides as Record<string, string | undefined>,
        );
        if (overrides.per_page !== undefined) {
            if (overrides.per_page !== 10) {
                nextQuery.per_page = String(overrides.per_page);
            } else {
                delete nextQuery.per_page;
            }
        }

        router.get(
            receivablesIndex.url({ query: nextQuery }),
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
        setStatusInput('pending');
        setPayerInput('all');
        setAgingInput('all');
        setSearchInput('');
        router.get(
            receivablesIndex.url(),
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
    if (filters.status !== 'pending') {
        activeFilterChips.push({
            key: 'status',
            label: 'Status',
            value: filters.status === 'all' ? 'All' : filters.status,
            onRemove: () => {
                setStatusInput('pending');
                navigateFilters({ status: 'pending' });
            },
        });
    }
    if (filters.payer !== 'all') {
        activeFilterChips.push({
            key: 'payer',
            label: 'Payer',
            value: filters.payer,
            onRemove: () => {
                setPayerInput('all');
                navigateFilters({ payer: 'all' });
            },
        });
    }
    if (filters.aging !== 'all') {
        activeFilterChips.push({
            key: 'aging',
            label: 'Aging',
            value:
                filters.aging === 'over_7'
                    ? 'Over 7 Days'
                    : filters.aging === 'over_14'
                      ? 'Over 14 Days'
                      : 'Over 30 Days',
            onRemove: () => {
                setAgingInput('all');
                navigateFilters({ aging: 'all' });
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
                navigateFilters({ search: '' });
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
        printReceivables.url({
            query: ids
                ? { ids: ids.join(',') }
                : buildQuery({
                      status: filters.status,
                      payer: filters.payer,
                      aging: filters.aging,
                      search: filters.search,
                  }),
        });

    const toggleSelectAll = () => {
        if (allPendingSelected) {
            setSelectedIds([]);
            return;
        }
        setSelectedIds(pendingOnPage.map((item) => item.id));
    };

    const toggleSelectOne = (id: string) => {
        setSelectedIds((previous) =>
            previous.includes(id)
                ? previous.filter((entry) => entry !== id)
                : [...previous, id],
        );
    };

    const openEditRef = (item: ReceivableItem) => {
        refForm.clearErrors();
        refForm.setData('provider_reference', item.providerReference ?? '');
        setEditingRefItem(item);
    };

    const handleSaveRef = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!editingRefItem) {
            return;
        }

        refForm.patch(updateReference.url(editingRefItem.id), {
            preserveScroll: true,
            onSuccess: () => setEditingRefItem(null),
        });
    };

    const handleBatchConfirm = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (selectedIds.length === 0) {
            return;
        }

        batchForm.transform((data) => ({
            ...data,
            payment_ids: selectedIds,
        }));

        batchForm.post(batchConfirm.url(), {
            preserveScroll: true,
            onSuccess: () => {
                setSelectedIds([]);
                batchForm.setData('payout_reference', '');
            },
        });
    };

    return (
        <>
            <Head title={labels.receivables} />

            <div className="flex w-full flex-col gap-6 p-4 sm:p-6">
                {/* Header */}
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <div>
                        <h1
                            data-tour="receivables-page-header"
                            className="text-2xl font-bold tracking-tight text-foreground"
                        >
                            {labels.receivables}
                        </h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Track third-party claims, update approval / LOA
                            references, and confirm batch payouts ({timezone}).
                        </p>
                    </div>

                    <div className="flex items-center gap-2 rounded-lg border bg-card px-4 py-2.5 text-sm shadow-xs">
                        <span className="text-muted-foreground">
                            Open Pending:
                        </span>
                        <span className="font-semibold text-foreground tabular-nums">
                            {formatMinorAmount(
                                summary.totalPendingMinor,
                                currency,
                            )}
                        </span>
                        <Badge variant="warning" className="tabular-nums">
                            {summary.totalPendingCount}
                        </Badge>
                    </div>
                </div>

                {/* Disabled Third-Party Payers Banner */}
                {organization?.acceptsThirdPartyPayers === false && (
                    <Alert className="border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
                        <AlertTriangle
                            aria-hidden="true"
                            className="size-4 text-amber-600 dark:text-amber-400"
                        />
                        <AlertDescription>
                            HMO / third-party payers are currently disabled in{' '}
                            {permissions.manageOrganization ? (
                                <Link
                                    href={editOrganization()}
                                    className="font-medium underline underline-offset-4"
                                >
                                    Organization Settings
                                </Link>
                            ) : (
                                'Organization Settings'
                            )}
                            . Existing historical claims remain accessible here.
                        </AlertDescription>
                    </Alert>
                )}

                {/* Top Payer Rollup Cards */}
                {payerSummaries.length > 0 && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {payerSummaries.map((payer) => {
                            const isSelected =
                                filters.payer.toLowerCase() ===
                                payer.payerName.toLowerCase();

                            return (
                                <button
                                    key={payer.payerName}
                                    type="button"
                                    onClick={() => {
                                        const nextPayer = isSelected
                                            ? 'all'
                                            : payer.payerName;
                                        setPayerInput(nextPayer);
                                        navigateFilters({
                                            payer: nextPayer,
                                            status: 'pending',
                                        });
                                    }}
                                    className={cn(
                                        'flex flex-col gap-2 rounded-xl border bg-card p-4 text-left transition-all hover:border-primary/50 hover:shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                                        isSelected &&
                                            'border-primary ring-2 ring-primary/20',
                                    )}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                                            <Building2
                                                aria-hidden="true"
                                                className="size-4 text-muted-foreground"
                                            />
                                            {payer.payerName}
                                        </span>
                                        <Badge
                                            variant="warning"
                                            className="tabular-nums"
                                        >
                                            {payer.pendingCount} pending
                                        </Badge>
                                    </div>

                                    <div className="flex items-baseline justify-between gap-2">
                                        <span className="text-xl font-bold text-foreground tabular-nums">
                                            {formatMinorAmount(
                                                payer.totalPendingMinor,
                                                currency,
                                            )}
                                        </span>
                                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                            <Clock
                                                aria-hidden="true"
                                                className="size-3.5"
                                            />
                                            Oldest:{' '}
                                            {payer.oldestDays === 0
                                                ? 'Today'
                                                : `${payer.oldestDays}d`}
                                        </span>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* Filters */}
                <Card className="relative py-4">
                    <CardContent className="space-y-3 px-4 sm:px-5">
                        <TableFilterBar
                            searchValue={searchInput}
                            onSearchChange={setSearchInput}
                            onDebouncedSearch={(value) =>
                                navigateFilters({ search: value })
                            }
                            searchPlaceholder={`Search ${labels.client.toLowerCase()}, payer, or reference / LOA…`}
                            searchAriaLabel="Search receivables"
                            isLoading={isFetching}
                            selectedCount={selectedIds.length}
                            onClearSelection={() => setSelectedIds([])}
                            onPrintSelected={() =>
                                router.visit(buildPrintUrl(selectedIds))
                            }
                            selectionActions={
                                permissions.confirmPayments ? (
                                    <form
                                        onSubmit={handleBatchConfirm}
                                        className="flex items-center gap-2"
                                    >
                                        <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                            Total:{' '}
                                            <strong className="text-foreground">
                                                {formatMinorAmount(
                                                    selectedTotalMinor,
                                                    currency,
                                                )}
                                            </strong>
                                        </span>
                                        <Input
                                            id="batch-payout-ref"
                                            aria-label="Payout or remittance reference"
                                            placeholder="Payout Ref (optional)"
                                            value={
                                                batchForm.data.payout_reference
                                            }
                                            onChange={(event) =>
                                                batchForm.setData(
                                                    'payout_reference',
                                                    event.target.value,
                                                )
                                            }
                                            className="h-8 w-36 bg-background text-xs"
                                        />
                                        <Input
                                            id="batch-paid-at"
                                            type="datetime-local"
                                            aria-label="Received date"
                                            value={batchForm.data.paid_at}
                                            onChange={(event) =>
                                                batchForm.setData(
                                                    'paid_at',
                                                    event.target.value,
                                                )
                                            }
                                            className="h-8 w-40 bg-background text-xs"
                                        />
                                        <Button
                                            type="submit"
                                            size="sm"
                                            disabled={batchForm.processing}
                                            className="h-8"
                                        >
                                            {batchForm.processing && (
                                                <Loader2
                                                    aria-hidden="true"
                                                    className="animate-spin"
                                                />
                                            )}
                                            <span>Batch Confirm</span>
                                        </Button>
                                    </form>
                                ) : undefined
                            }
                            printMenu={
                                <TablePrintMenu
                                    currentViewIds={receivableIds}
                                    selectedIds={selectedIds}
                                    buildPrintUrl={buildPrintUrl}
                                />
                            }
                        >
                            <Select
                                value={statusInput}
                                onValueChange={(value) => {
                                    setStatusInput(value);
                                    navigateFilters({ status: value });
                                }}
                            >
                                <SelectTrigger
                                    id="rec-status"
                                    className="h-9 w-[140px]"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="pending">
                                        Pending
                                    </SelectItem>
                                    <SelectItem value="confirmed">
                                        Confirmed
                                    </SelectItem>
                                    <SelectItem value="all">
                                        All statuses
                                    </SelectItem>
                                </SelectContent>
                            </Select>

                            <Select
                                value={payerInput}
                                onValueChange={(value) => {
                                    setPayerInput(value);
                                    navigateFilters({ payer: value });
                                }}
                            >
                                <SelectTrigger
                                    id="rec-payer"
                                    className="h-9 w-[155px]"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All payers
                                    </SelectItem>
                                    {availablePayers.map((payerName) => (
                                        <SelectItem
                                            key={payerName}
                                            value={payerName}
                                        >
                                            {payerName}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <Select
                                value={agingInput}
                                onValueChange={(value) => {
                                    setAgingInput(value);
                                    navigateFilters({ aging: value });
                                }}
                            >
                                <SelectTrigger
                                    id="rec-aging"
                                    className="h-9 w-[145px]"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All ages
                                    </SelectItem>
                                    <SelectItem value="over_7">
                                        Over 7 Days
                                    </SelectItem>
                                    <SelectItem value="over_14">
                                        Over 14 Days
                                    </SelectItem>
                                    <SelectItem value="over_30">
                                        Over 30 Days
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </TableFilterBar>

                        <TableActiveFilters
                            filters={activeFilterChips}
                            totalResults={receivables.total}
                            onClearAll={clearFilters}
                        />
                    </CardContent>
                </Card>

                {/* Receivables Table */}
                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {receivables.data.length === 0 && !showTourSample ? (
                            <EmptyState
                                icon={Building2}
                                title="No third-party receivables"
                                description="Pending or confirmed third-party payer claims will appear here once recorded."
                                action={
                                    <Button asChild size="sm" variant="outline">
                                        <Link href={paymentsIndex()}>
                                            <span>Open Payment Ledger</span>
                                        </Link>
                                    </Button>
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                                        <tr>
                                            {permissions.confirmPayments && (
                                                <th
                                                    className={`w-10 ${headPaddingClass}`}
                                                >
                                                    <Checkbox
                                                        aria-label="Select all pending receivables on page"
                                                        checked={
                                                            allPendingSelected
                                                        }
                                                        disabled={
                                                            pendingOnPage.length ===
                                                            0
                                                        }
                                                        onCheckedChange={
                                                            toggleSelectAll
                                                        }
                                                    />
                                                </th>
                                            )}
                                            <th className={headPaddingClass}>
                                                Date &amp; Age
                                            </th>
                                            <th className={headPaddingClass}>
                                                {labels.client}
                                            </th>
                                            <th className={headPaddingClass}>
                                                {labels.serviceRecord}
                                            </th>
                                            <th className={headPaddingClass}>
                                                Payer
                                            </th>
                                            <th className={headPaddingClass}>
                                                Reference / LOA
                                            </th>
                                            <th className={headPaddingClass}>
                                                Status
                                            </th>
                                            <th
                                                className={`${headPaddingClass} text-right`}
                                            >
                                                Amount
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
                                        {showTourSample && (
                                            <tr className="border-l-2 border-l-primary bg-primary/[0.03] align-middle">
                                                {permissions.confirmPayments && (
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <Checkbox
                                                            disabled
                                                            aria-label="Sample receivable row"
                                                        />
                                                    </td>
                                                )}
                                                <td
                                                    className={`${cellPaddingClass} text-xs whitespace-nowrap text-muted-foreground tabular-nums`}
                                                >
                                                    <div className="flex flex-col gap-0.5">
                                                        <span>Today</span>
                                                        <span className="text-[11px]">
                                                            0d aging
                                                        </span>
                                                    </div>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-medium text-foreground">
                                                            {
                                                                TOUR_SAMPLE_CLIENT_NAME
                                                            }
                                                        </span>
                                                        <Badge
                                                            variant="outline"
                                                            className="border-primary/40 bg-primary/10 px-1.5 py-0 text-[10px] font-medium text-primary"
                                                        >
                                                            Tour Sample
                                                        </Badge>
                                                    </div>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <span className="text-foreground">
                                                        {sampleService.title}
                                                    </span>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <Badge variant="outline">
                                                        Maxicare
                                                    </Badge>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        variant="outline"
                                                        data-tour="sample-receivable-action"
                                                        onClick={
                                                            notifyTourSampleAction
                                                        }
                                                    >
                                                        LOA-DEMO-2026
                                                    </Button>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <Badge variant="warning">
                                                        Pending
                                                    </Badge>
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} text-right font-medium text-foreground tabular-nums`}
                                                >
                                                    {formatMinorAmount(
                                                        150000,
                                                        currency,
                                                    )}
                                                </td>
                                            </tr>
                                        )}
                                        {receivables.data.map((item) => (
                                            <tr
                                                key={item.id}
                                                onClick={(event) => {
                                                    if (
                                                        isInteractiveRowClick(
                                                            event,
                                                        )
                                                    ) {
                                                        return;
                                                    }
                                                    openReceivableDetail(
                                                        item,
                                                        'details',
                                                    );
                                                }}
                                                className={cn(
                                                    'cursor-pointer align-middle transition-colors hover:bg-muted/35',
                                                    selectedIds.includes(
                                                        item.id,
                                                    ) && 'bg-primary/[0.04]',
                                                )}
                                            >
                                                {permissions.confirmPayments && (
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        {item.status ===
                                                            'pending' && (
                                                            <Checkbox
                                                                aria-label={`Select receivable for ${item.clientName ?? item.payerName}`}
                                                                checked={selectedIds.includes(
                                                                    item.id,
                                                                )}
                                                                onCheckedChange={() =>
                                                                    toggleSelectOne(
                                                                        item.id,
                                                                    )
                                                                }
                                                            />
                                                        )}
                                                    </td>
                                                )}
                                                <td
                                                    className={`${cellPaddingClass} text-xs whitespace-nowrap tabular-nums`}
                                                >
                                                    <div className="flex flex-col gap-0.5">
                                                        {item.createdAt && (
                                                            <FormattedTimestamp
                                                                iso={
                                                                    item.createdAt
                                                                }
                                                                includeTime={
                                                                    false
                                                                }
                                                                className="font-medium text-foreground"
                                                            />
                                                        )}
                                                        {item.status ===
                                                            'pending' && (
                                                            <span className="text-muted-foreground">
                                                                {item.ageDays ===
                                                                0
                                                                    ? 'Today'
                                                                    : `${item.ageDays} days`}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {item.status ===
                                                        'confirmed' &&
                                                        item.paidAtLocal && (
                                                            <p className="mt-0.5 text-muted-foreground">
                                                                Paid{' '}
                                                                {
                                                                    item.paidAtLocal
                                                                }
                                                            </p>
                                                        )}
                                                </td>
                                                <td className="px-4 py-3">
                                                    {item.clientName ? (
                                                        <Link
                                                            href={showClient.url(
                                                                item.clientId,
                                                            )}
                                                            prefetch
                                                            onClick={(
                                                                event,
                                                            ) => {
                                                                if (
                                                                    !isModifiedClick(
                                                                        event,
                                                                    )
                                                                ) {
                                                                    event.preventDefault();
                                                                    openReceivableDetail(
                                                                        item,
                                                                        'client',
                                                                    );
                                                                }
                                                            }}
                                                            className="font-medium text-foreground underline-offset-4 hover:underline"
                                                        >
                                                            {item.clientName}
                                                        </Link>
                                                    ) : (
                                                        '—'
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 text-muted-foreground">
                                                    {item.serviceRecordTitle ??
                                                        'General payment'}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <p className="font-medium text-foreground">
                                                        {item.payerName}
                                                    </p>
                                                    <p className="text-xs text-muted-foreground">
                                                        {item.methodLabel}
                                                    </p>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="text-xs text-foreground tabular-nums">
                                                            {item.providerReference ?? (
                                                                <span className="text-muted-foreground">
                                                                    None
                                                                </span>
                                                            )}
                                                        </span>
                                                        {item.status ===
                                                            'pending' &&
                                                            permissions.confirmPayments && (
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    className="size-7"
                                                                    title="Edit Reference / LOA"
                                                                    aria-label="Edit Reference / LOA"
                                                                    onClick={() =>
                                                                        openEditRef(
                                                                            item,
                                                                        )
                                                                    }
                                                                >
                                                                    <Pencil
                                                                        aria-hidden="true"
                                                                        className="size-3.5"
                                                                    />
                                                                </Button>
                                                            )}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 whitespace-nowrap">
                                                    <Badge
                                                        variant={statusBadgeVariant(
                                                            item.status,
                                                        )}
                                                    >
                                                        {item.status
                                                            .charAt(0)
                                                            .toUpperCase() +
                                                            item.status.slice(
                                                                1,
                                                            )}
                                                    </Badge>
                                                </td>
                                                <td className="px-4 py-3 text-right font-semibold whitespace-nowrap text-foreground tabular-nums">
                                                    <div className="flex items-center justify-end gap-2">
                                                        <span>
                                                            {formatMinorAmount(
                                                                item.amountMinor,
                                                                item.currency,
                                                            )}
                                                        </span>
                                                        {item.status ===
                                                            'pending' &&
                                                            (permissions.createPayments ||
                                                                permissions.confirmPayments) && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    className="h-7 px-2 text-xs font-normal"
                                                                    onClick={() =>
                                                                        setEditingPayment(
                                                                            {
                                                                                id: item.id,
                                                                                clientId:
                                                                                    item.clientId,
                                                                                clientName:
                                                                                    item.clientName,
                                                                                serviceRecordId:
                                                                                    item.serviceRecordId,
                                                                                serviceRecordTitle:
                                                                                    item.serviceRecordTitle,
                                                                                amountMinor:
                                                                                    item.amountMinor,
                                                                                method: item.method,
                                                                                payerType:
                                                                                    'third_party',
                                                                                payerName:
                                                                                    item.payerName,
                                                                                providerReference:
                                                                                    item.providerReference,
                                                                            },
                                                                        )
                                                                    }
                                                                >
                                                                    Edit
                                                                </Button>
                                                            )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </CardContent>

                    <TablePaginationBar
                        currentPage={receivables.currentPage}
                        lastPage={receivables.lastPage}
                        total={receivables.total}
                        from={receivables.from}
                        to={receivables.to}
                        perPage={filters.perPage ?? 10}
                        onPerPageChange={(perPage) =>
                            navigateFilters({ per_page: perPage })
                        }
                        onPageChange={(url) => {
                            if (url) {
                                router.visit(url, { preserveScroll: true });
                            }
                        }}
                        prevPageUrl={receivables.prevPageUrl}
                        nextPageUrl={receivables.nextPageUrl}
                        itemLabel="receivables"
                    />
                </Card>
            </div>

            <PaymentFormDialog
                open={editingPayment !== null}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setEditingPayment(null);
                    }
                }}
                editingPayment={editingPayment}
                currency={currency}
                defaultPaidAtLocal={defaultPaidAtLocal}
            />

            <ConfirmPaymentDialog
                payment={confirmingReceivable}
                defaultPaidAtLocal={defaultPaidAtLocal}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setConfirmingReceivable(null);
                    }
                }}
            />

            <ReceivableDetailSheet
                receivable={detailReceivable}
                open={detailReceivable !== null}
                initialTab={detailInitialTab}
                onOpenChange={(open) => {
                    if (!open) {
                        setDetailReceivable(null);
                    }
                }}
                onConfirmPayout={(item) =>
                    setConfirmingReceivable(toConfirmPaymentItem(item))
                }
                onEditReference={(item) => openEditRef(item)}
                onEditClaim={(item) =>
                    setEditingPayment({
                        id: item.id,
                        clientId: item.clientId,
                        clientName: item.clientName,
                        serviceRecordId: item.serviceRecordId,
                        serviceRecordTitle: item.serviceRecordTitle,
                        amountMinor: item.amountMinor,
                        method: item.method,
                        payerType: 'third_party',
                        payerName: item.payerName,
                        providerReference: item.providerReference,
                    })
                }
            />

            {/* Edit Reference / LOA Dialog */}
            <Dialog
                open={editingRefItem !== null}
                onOpenChange={(open) => {
                    if (!open && !refForm.processing) {
                        setEditingRefItem(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Update Reference / LOA Number</DialogTitle>
                        <DialogDescription>
                            {editingRefItem
                                ? `Update approval or LOA code for ${editingRefItem.clientName ?? editingRefItem.payerName} (${editingRefItem.payerName}).`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={handleSaveRef}
                        className="flex flex-col gap-4"
                    >
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="rec-provider-ref">
                                Reference / LOA Number
                            </Label>
                            <Input
                                id="rec-provider-ref"
                                value={refForm.data.provider_reference}
                                onChange={(event) =>
                                    refForm.setData(
                                        'provider_reference',
                                        event.target.value,
                                    )
                                }
                                placeholder="e.g. LOA-2026-00918"
                            />
                            {refForm.errors.provider_reference && (
                                <p className="text-xs text-destructive">
                                    {refForm.errors.provider_reference}
                                </p>
                            )}
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setEditingRefItem(null)}
                                disabled={refForm.processing}
                            >
                                Cancel
                            </Button>
                            <Button type="submit" disabled={refForm.processing}>
                                {refForm.processing && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>Save Reference</span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}
