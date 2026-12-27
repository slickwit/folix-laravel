import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import {
    ArrowUpRight,
    CreditCard,
    FileText,
    Mail,
    Paperclip,
    Phone,
    Plus,
    Printer,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import {
    index as serviceRecordsIndex,
    print as printServiceRecords,
} from '@/actions/App/Http/Controllers/Workspace/ServiceRecordController';
import { show as printServiceRecord } from '@/actions/App/Http/Controllers/Workspace/ServiceRecordPrintController';
import {
    TableActiveFilters,
    type ActiveFilterChip,
} from '@/components/data-table/table-active-filters';
import { TableFilterBar } from '@/components/data-table/table-filter-bar';
import { TablePaginationBar } from '@/components/data-table/table-pagination-bar';
import { TablePrintMenu } from '@/components/data-table/table-print-menu';
import { useTableDensity } from '@/components/data-table/use-table-density';
import { useTableSelection } from '@/components/data-table/use-table-selection';
import { DentalServiceRecordBadge } from '@/components/modules/dental/dental-service-record-badge';
import {
    SendServiceRecordDialog,
    type SendSummaryTarget,
} from '@/components/send-service-record-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { isModifiedClick } from '@/components/workspace/client-quick-view-sheet';
import { ServiceRecordDetailSheet } from '@/components/workspace/service-record-detail-sheet';
import type { WorkspaceRecordSheetTab } from '@/components/workspace/workspace-record-sheet';
import { isInteractiveRowClick } from '@/lib/row-click';
import { isTourSampleId } from '@/lib/workflow-sample-data';
import { CollectPaymentDialog } from '@/components/workspace/collect-payment-dialog';
import { EmptyState } from '@/components/workspace/empty-state';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { LogServiceRecordDialog } from '@/components/workspace/log-service-record-dialog';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { formatDiscountBadgeLabel } from '@/lib/discount-calculator';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { cn } from '@/lib/utils';
import {
    getVerticalSampleService,
    notifyTourSampleAction,
    shouldShowTourSample,
    TOUR_SAMPLE_CLIENT_NAME,
    TOUR_SAMPLE_CLIENT_PHONE,
} from '@/lib/workflow-sample-data';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';
import type {
    MetadataMap,
    ProviderOption,
    ServiceRecordAttachmentItem,
} from '@/types';

type FollowUpFilter = 'all' | 'open' | 'completed' | 'none';
type BillingStatusFilter = 'all' | 'paid' | 'partial' | 'unpaid';

type ServiceRecordListItem = {
    id: string;
    clientId: string;
    clientName: string;
    clientPhone: string | null;
    clientEmail?: string | null;
    title: string;
    summary: string | null;
    notes?: string | null;
    occurredAt: string;
    occurredAtLocal: string;
    metadata: MetadataMap | null;
    recordedByName: string | null;
    assignedUserId?: string | null;
    assignedUserName?: string | null;
    nextFollowUpAt: string | null;
    followUpNote?: string | null;
    followUpCompletedAt: string | null;
    followUpBucket: 'overdue' | 'due_today' | 'upcoming' | 'completed' | 'none';
    billedAmountMinor?: number | null;
    grossAmountMinor?: number | null;
    discountType?: string | null;
    discountValue?: number | null;
    vatExemptAmountMinor?: number;
    discountAmountMinor?: number;
    isVatExemptApplied?: boolean;
    discountIdNumber?: string | null;
    discountReason?: string | null;
    confirmedPaidMinor?: number;
    pendingPaidMinor?: number;
    remainingBalanceMinor?: number;
    isFullyPaid?: boolean;
    billingStatus?: 'paid' | 'partial' | 'unpaid' | 'no_charge';
    summarySentAt?: string | null;
    summarySentCount?: number;
    summaryLastChannel?: string | null;
    summaryLastRecipient?: string | null;
    attachments?: ServiceRecordAttachmentItem[];
    paymentSummary: {
        confirmedMinor: number;
        pendingMinor: number;
        voidedCount: number;
        currency: string;
        status: 'paid' | 'pending' | 'voided' | 'unpaid';
    };
};

type ServiceRecordsIndexProps = {
    filters: {
        search: string;
        date_from: string;
        date_to: string;
        follow_up: FollowUpFilter;
        billing_status?: BillingStatusFilter;
        provider: string;
        perPage?: number;
    };
    providers: ProviderOption[];
    counts: {
        all: number;
        open: number;
        completed: number;
        none: number;
    };
    billingCounts?: {
        all: number;
        paid: number;
        partial: number;
        unpaid: number;
    };
    currency?: string;
    defaultPaidAtLocal?: string;
    timezone: string;
    records: {
        data: ServiceRecordListItem[];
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

const FOLLOW_UP_META: Record<
    Exclude<ServiceRecordListItem['followUpBucket'], 'none'>,
    { label: string; variant: 'danger' | 'warning' | 'info' | 'success' }
> = {
    overdue: { label: 'Overdue', variant: 'danger' },
    due_today: { label: 'Due Today', variant: 'warning' },
    upcoming: { label: 'Upcoming', variant: 'info' },
    completed: { label: 'Completed', variant: 'success' },
};

function billingBadgeMeta(status: ServiceRecordListItem['billingStatus']): {
    label: string;
    variant: 'success' | 'warning' | 'danger' | 'secondary';
} {
    switch (status) {
        case 'paid':
            return { label: 'Paid', variant: 'success' };
        case 'partial':
            return { label: 'Partial', variant: 'warning' };
        case 'unpaid':
            return { label: 'Unpaid', variant: 'danger' };
        default:
            return { label: 'No Charge', variant: 'secondary' };
    }
}

export default function ServiceRecordsIndex({
    filters,
    providers,
    counts,
    billingCounts,
    currency = 'PHP',
    defaultPaidAtLocal = '',
    timezone,
    records,
}: ServiceRecordsIndexProps) {
    const { organization, labels, permissions } = useWorkspaceOrganization();
    const providerLabel = labels.provider ?? 'Provider';
    const isDental = organization?.enabledModules
        ? organization.enabledModules.includes('dental')
        : organization?.presetKey === 'dental';
    const isVatRegistered = Boolean(organization?.isVatRegistered);
    const activeBillingStatus: BillingStatusFilter =
        filters.billing_status ?? 'all';

    const [searchInput, setSearchInput] = useState(filters.search);
    const [dateFromInput, setDateFromInput] = useState(filters.date_from);
    const [dateToInput, setDateToInput] = useState(filters.date_to);
    const [providerInput, setProviderInput] = useState(
        filters.provider || 'all',
    );
    const [followUpInput, setFollowUpInput] = useState<FollowUpFilter>(
        filters.follow_up || 'all',
    );
    const [detailRecord, setDetailRecord] =
        useState<ServiceRecordListItem | null>(null);
    const [detailInitialTab, setDetailInitialTab] =
        useState<WorkspaceRecordSheetTab>('details');
    const [logDialogOpen, setLogDialogOpen] = useState(false);
    const [collectTarget, setCollectTarget] =
        useState<ServiceRecordListItem | null>(null);

    const openRecordDetail = (
        record: ServiceRecordListItem,
        tab: WorkspaceRecordSheetTab = 'details',
    ) => {
        setDetailInitialTab(tab);
        setDetailRecord(record);
    };

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: labels.serviceRecords,
                    href: serviceRecordsIndex(),
                },
            ],
        });
    }, [labels.serviceRecords]);

    useEffect(() => {
        setSearchInput(filters.search);
        setDateFromInput(filters.date_from);
        setDateToInput(filters.date_to);
        setProviderInput(filters.provider || 'all');
        setFollowUpInput(filters.follow_up || 'all');
    }, [
        filters.search,
        filters.date_from,
        filters.date_to,
        filters.provider,
        filters.follow_up,
    ]);

    const buildQuery = (overrides: Record<string, string | undefined> = {}) => {
        const query: Record<string, string | number> = {};
        const nextFollowUp = overrides.follow_up ?? filters.follow_up;
        const nextBilling = overrides.billing_status ?? activeBillingStatus;
        const nextSearch = overrides.search ?? searchInput;
        const nextDateFrom = overrides.date_from ?? dateFromInput;
        const nextDateTo = overrides.date_to ?? dateToInput;
        const nextProvider = overrides.provider ?? providerInput;

        if (nextFollowUp && nextFollowUp !== 'all') {
            query.follow_up = nextFollowUp;
        }
        if (nextBilling && nextBilling !== 'all') {
            query.billing_status = nextBilling;
        }
        if (nextProvider && nextProvider !== 'all') {
            query.provider = nextProvider;
        }
        if (nextSearch.trim() !== '') {
            query.search = nextSearch.trim();
        }
        if (nextDateFrom !== '') {
            query.date_from = nextDateFrom;
        }
        if (nextDateTo !== '') {
            query.date_to = nextDateTo;
        }
        const nextPerPage = filters.perPage ?? 10;
        if (nextPerPage !== 10) {
            query.per_page = nextPerPage;
        }

        return query;
    };

    const [isFetching, setIsFetching] = useState(false);
    const [sendSummaryTarget, setSendSummaryTarget] =
        useState<SendSummaryTarget | null>(null);
    const { isDense } = useTableDensity();
    const recordIds = records.data.map((r) => r.id);
    const {
        selectedIds,
        allSelected,
        someSelected,
        isSelected,
        toggleRow,
        toggleAll,
        clearSelection,
    } = useTableSelection(recordIds);

    const visitWithFilters = (
        overrides?: Partial<{
            follow_up: FollowUpFilter;
            billing_status: BillingStatusFilter;
            search: string;
            date_from: string;
            date_to: string;
            provider: string;
            per_page: number;
        }>,
    ) => {
        const query = buildQuery({
            follow_up: overrides?.follow_up,
            billing_status: overrides?.billing_status,
            search: overrides?.search,
            date_from: overrides?.date_from,
            date_to: overrides?.date_to,
            provider: overrides?.provider,
        });
        if (overrides?.per_page !== undefined) {
            if (overrides.per_page !== 10) {
                query.per_page = overrides.per_page;
            } else {
                delete query.per_page;
            }
        }

        router.get(
            serviceRecordsIndex.url({ query }),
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
        setProviderInput('all');
        setFollowUpInput('all');
        router.get(
            serviceRecordsIndex.url(),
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

    const refreshCurrentPage = () => {
        router.reload({
            preserveUrl: true,
        });
    };

    const activeFilterChips: ActiveFilterChip[] = [];
    if (activeBillingStatus !== 'all') {
        activeFilterChips.push({
            key: 'billing_status',
            label: 'Billing',
            value:
                activeBillingStatus.charAt(0).toUpperCase() +
                activeBillingStatus.slice(1),
            onRemove: () => visitWithFilters({ billing_status: 'all' }),
        });
    }
    if (filters.follow_up !== 'all') {
        activeFilterChips.push({
            key: 'follow_up',
            label: 'Follow-Up',
            value:
                filters.follow_up === 'open'
                    ? 'Has Open Follow-Up'
                    : filters.follow_up === 'completed'
                      ? 'Completed'
                      : 'No Follow-Up',
            onRemove: () => {
                setFollowUpInput('all');
                visitWithFilters({ follow_up: 'all' });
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
    if (filters.provider && filters.provider !== 'all') {
        activeFilterChips.push({
            key: 'provider',
            label: providerLabel,
            value:
                filters.provider === 'unassigned'
                    ? 'Unassigned'
                    : (providers.find((p) => p.id === filters.provider)?.name ??
                      filters.provider),
            onRemove: () => {
                setProviderInput('all');
                visitWithFilters({ provider: 'all' });
            },
        });
    }
    if (filters.date_from !== '' || filters.date_to !== '') {
        activeFilterChips.push({
            key: 'dates',
            label: 'Dates',
            value: `${filters.date_from || '…'} to ${filters.date_to || '…'}`,
            onRemove: () => {
                setDateFromInput('');
                setDateToInput('');
                visitWithFilters({ date_from: '', date_to: '' });
            },
        });
    }

    const tourActive = useWorkflowTourStore((state) => state.tourActive);
    const activeTourId = useWorkflowTourStore((state) => state.activeTourId);
    const showTourSample = shouldShowTourSample(tourActive, activeTourId, [
        'daily-monthly-closeout',
    ]);
    const sampleService = getVerticalSampleService(organization?.presetKey);

    const buildPrintUrl = (ids?: (string | number)[]) =>
        printServiceRecords.url({
            query: ids ? { ids: ids.join(',') } : buildQuery(),
        });

    const billingTabs: Array<{
        key: BillingStatusFilter;
        label: string;
        count: number;
    }> = [
        { key: 'all', label: 'All', count: billingCounts?.all ?? counts.all },
        { key: 'paid', label: 'Paid', count: billingCounts?.paid ?? 0 },
        {
            key: 'partial',
            label: 'Partial',
            count: billingCounts?.partial ?? 0,
        },
        { key: 'unpaid', label: 'Unpaid', count: billingCounts?.unpaid ?? 0 },
    ];

    const openSendSummaryFor = (record: ServiceRecordListItem) => {
        setSendSummaryTarget({
            id: record.id,
            title: record.title,
            occurredAtLabel: record.occurredAtLocal,
            providerName: record.assignedUserName ?? null,
            summary: record.summary,
            notes: record.notes ?? null,
            nextFollowUpAt: record.nextFollowUpAt,
            followUpNote: record.followUpNote ?? null,
            clientName: record.clientName,
            clientEmail: record.clientEmail ?? null,
            clientPhone: record.clientPhone ?? null,
            billedAmountMinor: record.billedAmountMinor ?? null,
            grossAmountMinor: record.grossAmountMinor ?? null,
            discountType: record.discountType ?? null,
            discountValue: record.discountValue ?? null,
            vatExemptAmountMinor: record.vatExemptAmountMinor ?? 0,
            discountAmountMinor: record.discountAmountMinor ?? 0,
            isVatExemptApplied: record.isVatExemptApplied ?? false,
            discountIdNumber: record.discountIdNumber ?? null,
            confirmedPaidMinor:
                record.confirmedPaidMinor ??
                record.paymentSummary.confirmedMinor,
            pendingPaidMinor:
                record.pendingPaidMinor ?? record.paymentSummary.pendingMinor,
            remainingBalanceMinor: record.remainingBalanceMinor ?? 0,
            isFullyPaid: record.isFullyPaid ?? true,
            currency: record.paymentSummary.currency,
            summarySentAt: record.summarySentAt ?? null,
            summarySentCount: record.summarySentCount ?? 0,
            summaryLastChannel: record.summaryLastChannel ?? null,
            summaryLastRecipient: record.summaryLastRecipient ?? null,
        });
    };

    return (
        <>
            <Head title={`${labels.serviceRecords} & Billing`} />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                {/* Header */}
                <div
                    data-tour="service-records-page-header"
                    className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"
                >
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            {labels.serviceRecords} &amp; Billing
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Visit logging with exact PH SC/PWD &amp; VAT-exempt
                            math (
                            {isVatRegistered ? 'VAT-Registered 12%' : 'Non-VAT'}{' '}
                            · {timezone}).
                        </p>
                    </div>

                    {permissions.manageServiceRecords && (
                        <Button
                            type="button"
                            onClick={() => setLogDialogOpen(true)}
                            className="shrink-0"
                        >
                            <Plus aria-hidden="true" />
                            <span>Log {labels.serviceRecord}</span>
                        </Button>
                    )}
                </div>

                {/* Billing Status Pills */}
                <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-muted/70 p-1">
                    {billingTabs.map((tab) => {
                        const isActive = activeBillingStatus === tab.key;

                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() =>
                                    visitWithFilters({
                                        billing_status: tab.key,
                                    })
                                }
                                className={cn(
                                    'inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors sm:text-sm',
                                    isActive
                                        ? 'bg-primary text-primary-foreground shadow-xs'
                                        : 'text-muted-foreground hover:bg-card/80 hover:text-foreground',
                                )}
                            >
                                <span>{tab.label}</span>
                                <span
                                    className={cn(
                                        'rounded-md px-1.5 py-0.5 text-[11px] tabular-nums',
                                        isActive
                                            ? 'bg-primary-foreground/20 text-primary-foreground'
                                            : 'bg-background/80 text-muted-foreground',
                                    )}
                                >
                                    {tab.count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* Filter Toolbar */}
                <Card className="relative py-4">
                    <CardContent className="space-y-3 px-4 sm:px-5">
                        <TableFilterBar
                            searchValue={searchInput}
                            onSearchChange={setSearchInput}
                            onDebouncedSearch={(value) =>
                                visitWithFilters({ search: value })
                            }
                            searchPlaceholder={`Search by ${labels.client.toLowerCase()} name, service, phone, or notes…`}
                            searchAriaLabel={`Search ${labels.serviceRecords.toLowerCase()}`}
                            isLoading={isFetching}
                            selectedCount={selectedIds.length}
                            onClearSelection={clearSelection}
                            onPrintSelected={() =>
                                router.visit(buildPrintUrl(selectedIds))
                            }
                            printMenu={
                                <TablePrintMenu
                                    currentViewIds={recordIds}
                                    selectedIds={selectedIds}
                                    buildPrintUrl={buildPrintUrl}
                                />
                            }
                        >
                            <Select
                                value={followUpInput}
                                onValueChange={(value) => {
                                    const next = value as FollowUpFilter;
                                    setFollowUpInput(next);
                                    visitWithFilters({ follow_up: next });
                                }}
                            >
                                <SelectTrigger
                                    id="sr-follow-up-filter"
                                    className="h-9 w-full sm:w-[165px]"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All follow-ups ({counts.all})
                                    </SelectItem>
                                    <SelectItem value="open">
                                        Open follow-up ({counts.open})
                                    </SelectItem>
                                    <SelectItem value="completed">
                                        Completed ({counts.completed})
                                    </SelectItem>
                                    <SelectItem value="none">
                                        None ({counts.none})
                                    </SelectItem>
                                </SelectContent>
                            </Select>

                            <Input
                                id="sr-date-from"
                                type="date"
                                aria-label="From date"
                                value={dateFromInput}
                                onChange={(event) => {
                                    const next = event.target.value;
                                    setDateFromInput(next);
                                    visitWithFilters({ date_from: next });
                                }}
                                className="h-9 min-w-[136px] flex-1 sm:w-[148px] sm:flex-none"
                            />

                            <Input
                                id="sr-date-to"
                                type="date"
                                aria-label="To date"
                                value={dateToInput}
                                onChange={(event) => {
                                    const next = event.target.value;
                                    setDateToInput(next);
                                    visitWithFilters({ date_to: next });
                                }}
                                className="h-9 min-w-[136px] flex-1 sm:w-[148px] sm:flex-none"
                            />

                            <Select
                                value={providerInput}
                                onValueChange={(value) => {
                                    setProviderInput(value);
                                    visitWithFilters({ provider: value });
                                }}
                            >
                                <SelectTrigger
                                    id="sr-provider-filter"
                                    className="h-9 w-full sm:w-[165px]"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All {providerLabel.toLowerCase()}s
                                    </SelectItem>
                                    <SelectItem value="unassigned">
                                        Unassigned
                                    </SelectItem>
                                    {providers.map((member) => (
                                        <SelectItem
                                            key={member.id}
                                            value={member.id}
                                        >
                                            {member.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </TableFilterBar>

                        <TableActiveFilters
                            filters={activeFilterChips}
                            totalResults={records.total}
                            onClearAll={clearFilters}
                        />
                    </CardContent>
                </Card>

                {/* Desktop-Style Scannable Service Records List */}
                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {records.data.length === 0 && !showTourSample ? (
                            <EmptyState
                                icon={FileText}
                                title={`No ${labels.serviceRecords.toLowerCase()} found`}
                                description={
                                    activeFilterChips.length > 0
                                        ? 'Try clearing or adjusting your active filters.'
                                        : `Log your first ${labels.serviceRecord.toLowerCase()} with optional SC/PWD, percentage, or fixed discount.`
                                }
                                action={
                                    permissions.manageServiceRecords ? (
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() =>
                                                setLogDialogOpen(true)
                                            }
                                        >
                                            <Plus aria-hidden="true" />
                                            <span>
                                                Log {labels.serviceRecord}
                                            </span>
                                        </Button>
                                    ) : undefined
                                }
                            />
                        ) : (
                            <div>
                                {/* Select-all Header */}
                                {records.data.length > 0 && (
                                    <div className="flex items-center gap-3 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">
                                        <Checkbox
                                            checked={
                                                allSelected
                                                    ? true
                                                    : someSelected
                                                      ? 'indeterminate'
                                                      : false
                                            }
                                            onCheckedChange={(checked) =>
                                                toggleAll(checked === true)
                                            }
                                            aria-label={`Select all ${labels.serviceRecords.toLowerCase()} on page`}
                                        />
                                        <span>
                                            {labels.serviceRecords} (
                                            {records.total})
                                        </span>
                                    </div>
                                )}

                                <div className="divide-y divide-dashed divide-border/80">
                                    {showTourSample && (
                                        <div className="flex flex-col gap-3 border-l-2 border-l-primary bg-primary/[0.03] p-4 lg:flex-row lg:items-center lg:justify-between">
                                            <div className="flex min-w-0 items-start gap-3">
                                                <Checkbox
                                                    disabled
                                                    className="mt-1"
                                                    aria-label="Sample tour row"
                                                />
                                                <div className="min-w-0 space-y-1">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-semibold text-foreground">
                                                            {
                                                                sampleService.title
                                                            }
                                                        </span>
                                                        <Badge variant="warning">
                                                            Partial
                                                        </Badge>
                                                        <Badge
                                                            variant="outline"
                                                            className="border-primary/40 bg-primary/10 px-1.5 py-0 text-[10px] font-medium text-primary"
                                                        >
                                                            Tour Sample
                                                        </Badge>
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
                                                        <span className="font-medium text-foreground/85">
                                                            {
                                                                TOUR_SAMPLE_CLIENT_NAME
                                                            }
                                                        </span>
                                                        <span>
                                                            {
                                                                TOUR_SAMPLE_CLIENT_PHONE
                                                            }
                                                        </span>
                                                        <span>· Today</span>
                                                        <Badge variant="tag">
                                                            {providerLabel}
                                                        </Badge>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    data-tour="sample-service-record-send-btn"
                                                    onClick={
                                                        notifyTourSampleAction
                                                    }
                                                >
                                                    <Mail aria-hidden="true" />
                                                    <span>Send Summary</span>
                                                </Button>
                                            </div>
                                        </div>
                                    )}

                                    {records.data.map((record) => {
                                        const billedMinor =
                                            record.billedAmountMinor ?? 0;
                                        const grossMinor =
                                            record.grossAmountMinor ??
                                            billedMinor;
                                        const remainingMinor =
                                            record.remainingBalanceMinor ?? 0;
                                        const rowCurrency =
                                            record.paymentSummary.currency ||
                                            currency;
                                        const effectiveBillingStatus =
                                            record.billingStatus ??
                                            (billedMinor === 0
                                                ? 'no_charge'
                                                : remainingMinor === 0
                                                  ? 'paid'
                                                  : (record.confirmedPaidMinor ??
                                                          0) > 0
                                                    ? 'partial'
                                                    : 'unpaid');
                                        const billingMeta = billingBadgeMeta(
                                            effectiveBillingStatus,
                                        );
                                        const discountLabel =
                                            formatDiscountBadgeLabel(
                                                record.discountType,
                                                record.discountValue,
                                                record.discountAmountMinor ?? 0,
                                                rowCurrency,
                                            );
                                        const fuMeta =
                                            record.followUpBucket !== 'none'
                                                ? FOLLOW_UP_META[
                                                      record.followUpBucket
                                                  ]
                                                : null;
                                        const canCollect =
                                            permissions.createPayments &&
                                            (effectiveBillingStatus ===
                                                'unpaid' ||
                                                effectiveBillingStatus ===
                                                    'partial') &&
                                            remainingMinor > 0;

                                        return (
                                            <div
                                                key={record.id}
                                                onClick={(event) => {
                                                    if (
                                                        isInteractiveRowClick(
                                                            event,
                                                        )
                                                    ) {
                                                        return;
                                                    }
                                                    openRecordDetail(
                                                        record,
                                                        'details',
                                                    );
                                                }}
                                                className={cn(
                                                    'flex cursor-pointer flex-col gap-3 transition-colors hover:bg-muted/35 lg:flex-row lg:items-center lg:justify-between',
                                                    isDense
                                                        ? 'px-4 py-2.5'
                                                        : 'p-4',
                                                    isSelected(record.id) &&
                                                        'bg-primary/[0.04]',
                                                )}
                                            >
                                                {/* Left: Title, Badges & Sub-line */}
                                                <div className="flex min-w-0 flex-1 items-start gap-3">
                                                    <Checkbox
                                                        checked={isSelected(
                                                            record.id,
                                                        )}
                                                        onCheckedChange={(
                                                            checked,
                                                        ) =>
                                                            toggleRow(
                                                                record.id,
                                                                checked ===
                                                                    true,
                                                            )
                                                        }
                                                        className="mt-1"
                                                        aria-label={`Select ${record.title}`}
                                                    />
                                                    <div className="min-w-0 flex-1 space-y-1">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="font-semibold text-foreground">
                                                                {record.title}
                                                            </span>
                                                            <Badge
                                                                variant={
                                                                    billingMeta.variant
                                                                }
                                                            >
                                                                {
                                                                    billingMeta.label
                                                                }
                                                            </Badge>
                                                            {discountLabel && (
                                                                <Badge variant="tagAccent">
                                                                    {
                                                                        discountLabel
                                                                    }
                                                                </Badge>
                                                            )}
                                                            {(record.attachments
                                                                ?.length ?? 0) >
                                                                0 && (
                                                                <Badge
                                                                    variant="secondary"
                                                                    className="gap-1 px-1.5 py-0 text-[10px] tabular-nums"
                                                                    title={`${record.attachments?.length} attachment(s)`}
                                                                >
                                                                    <Paperclip
                                                                        aria-hidden="true"
                                                                        className="size-3"
                                                                    />
                                                                    <span>
                                                                        {
                                                                            record
                                                                                .attachments
                                                                                ?.length
                                                                        }
                                                                    </span>
                                                                </Badge>
                                                            )}
                                                            {fuMeta &&
                                                                record.nextFollowUpAt && (
                                                                    <Badge
                                                                        variant={
                                                                            fuMeta.variant
                                                                        }
                                                                        className="text-[10px]"
                                                                    >
                                                                        {
                                                                            fuMeta.label
                                                                        }
                                                                        :{' '}
                                                                        {
                                                                            record.nextFollowUpAt
                                                                        }
                                                                    </Badge>
                                                                )}
                                                        </div>

                                                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                                                            <Link
                                                                href={showClient.url(
                                                                    record.clientId,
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
                                                                            record.clientId,
                                                                        )
                                                                    ) {
                                                                        event.preventDefault();
                                                                        openRecordDetail(
                                                                            record,
                                                                            'client',
                                                                        );
                                                                    }
                                                                }}
                                                                className="font-medium text-foreground/90 underline-offset-4 hover:text-primary hover:underline"
                                                            >
                                                                {
                                                                    record.clientName
                                                                }
                                                            </Link>
                                                            {record.clientPhone && (
                                                                <span className="inline-flex items-center gap-1 tabular-nums">
                                                                    <Phone
                                                                        aria-hidden="true"
                                                                        className="size-3 shrink-0"
                                                                    />
                                                                    {formatPhPhoneDisplay(
                                                                        record.clientPhone,
                                                                    )}
                                                                </span>
                                                            )}
                                                            <span>·</span>
                                                            <FormattedTimestamp
                                                                iso={
                                                                    record.occurredAt
                                                                }
                                                                className="tabular-nums"
                                                            />
                                                            {record.assignedUserName && (
                                                                <Badge variant="tag">
                                                                    {
                                                                        record.assignedUserName
                                                                    }
                                                                </Badge>
                                                            )}
                                                            {record.discountIdNumber && (
                                                                <span className="font-mono text-[11px]">
                                                                    ID:{' '}
                                                                    {
                                                                        record.discountIdNumber
                                                                    }
                                                                </span>
                                                            )}
                                                        </div>

                                                        {isDental && (
                                                            <DentalServiceRecordBadge
                                                                metadata={
                                                                    record.metadata
                                                                }
                                                                verticalConfig={
                                                                    organization?.verticalConfig ??
                                                                    null
                                                                }
                                                                hideFindingsIfMatchesSummary={
                                                                    record.summary
                                                                }
                                                            />
                                                        )}

                                                        {record.summary && (
                                                            <p className="line-clamp-1 text-xs text-muted-foreground">
                                                                {record.summary}
                                                            </p>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* Right: Amount, Due, Collect & Secondary Actions */}
                                                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 pl-7 lg:flex-nowrap lg:justify-end lg:pl-0">
                                                    <div className="text-left lg:text-right">
                                                        {grossMinor >
                                                            billedMinor && (
                                                            <p className="font-mono text-[11px] text-muted-foreground line-through tabular-nums">
                                                                {formatMinorAmount(
                                                                    grossMinor,
                                                                    rowCurrency,
                                                                )}
                                                            </p>
                                                        )}
                                                        <p className="font-mono text-sm font-bold text-foreground tabular-nums">
                                                            {formatMinorAmount(
                                                                billedMinor,
                                                                rowCurrency,
                                                            )}
                                                        </p>
                                                        {(effectiveBillingStatus ===
                                                            'unpaid' ||
                                                            effectiveBillingStatus ===
                                                                'partial') &&
                                                            remainingMinor >
                                                                0 && (
                                                                <p className="font-mono text-[11px] font-medium text-amber-600 tabular-nums dark:text-amber-400">
                                                                    Due{' '}
                                                                    {formatMinorAmount(
                                                                        remainingMinor,
                                                                        rowCurrency,
                                                                    )}
                                                                </p>
                                                            )}
                                                    </div>

                                                    <div className="flex items-center gap-1">
                                                        {canCollect && (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                onClick={() =>
                                                                    setCollectTarget(
                                                                        record,
                                                                    )
                                                                }
                                                            >
                                                                <CreditCard
                                                                    aria-hidden="true"
                                                                    className="size-3.5"
                                                                />
                                                                <span>
                                                                    Collect
                                                                </span>
                                                            </Button>
                                                        )}

                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            title={
                                                                (record.summarySentCount ??
                                                                    0) > 0
                                                                    ? 'Resend Visit Summary'
                                                                    : 'Send Summary'
                                                            }
                                                            aria-label="Send Summary"
                                                            onClick={() =>
                                                                openSendSummaryFor(
                                                                    record,
                                                                )
                                                            }
                                                        >
                                                            <Mail aria-hidden="true" />
                                                        </Button>

                                                        <Button
                                                            asChild
                                                            variant="ghost"
                                                            size="icon"
                                                            title="Print Summary"
                                                        >
                                                            <Link
                                                                href={printServiceRecord.url(
                                                                    record.id,
                                                                )}
                                                                aria-label="Print Summary"
                                                            >
                                                                <Printer aria-hidden="true" />
                                                            </Link>
                                                        </Button>

                                                        <Button
                                                            asChild
                                                            variant="ghost"
                                                            size="icon"
                                                            title={`Open ${labels.client} Profile`}
                                                        >
                                                            <Link
                                                                href={showClient.url(
                                                                    record.clientId,
                                                                )}
                                                                prefetch
                                                                aria-label={`Open full profile for ${record.clientName}`}
                                                            >
                                                                <ArrowUpRight aria-hidden="true" />
                                                            </Link>
                                                        </Button>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <TablePaginationBar
                            currentPage={records.currentPage}
                            lastPage={records.lastPage}
                            total={records.total}
                            from={records.from}
                            to={records.to}
                            perPage={filters.perPage ?? records.perPage ?? 10}
                            onPerPageChange={(perPage) =>
                                visitWithFilters({ per_page: perPage })
                            }
                            onPageChange={(url) => {
                                if (url) {
                                    router.visit(url, { preserveScroll: true });
                                }
                            }}
                            prevPageUrl={records.prevPageUrl}
                            nextPageUrl={records.nextPageUrl}
                            itemLabel={labels.serviceRecords.toLowerCase()}
                        />
                    </CardContent>
                </Card>
            </div>

            <LogServiceRecordDialog
                open={logDialogOpen}
                onOpenChange={setLogDialogOpen}
                onSaved={refreshCurrentPage}
            />

            {collectTarget && (
                <CollectPaymentDialog
                    open={collectTarget !== null}
                    onOpenChange={(nextOpen) => {
                        if (!nextOpen) {
                            setCollectTarget(null);
                        }
                    }}
                    client={{
                        id: collectTarget.clientId,
                        displayName: collectTarget.clientName,
                    }}
                    serviceRecords={[
                        {
                            id: collectTarget.id,
                            title: collectTarget.title,
                            occurredAt: collectTarget.occurredAt,
                            billedAmountMinor:
                                collectTarget.billedAmountMinor ?? 0,
                            balanceDueMinor:
                                collectTarget.remainingBalanceMinor ?? 0,
                        },
                    ]}
                    initialServiceRecordId={collectTarget.id}
                    currency={collectTarget.paymentSummary.currency || currency}
                    defaultPaidAtLocal={defaultPaidAtLocal}
                    onSaved={refreshCurrentPage}
                />
            )}

            <SendServiceRecordDialog
                open={sendSummaryTarget !== null}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setSendSummaryTarget(null);
                    }
                }}
                target={sendSummaryTarget}
            />

            <ServiceRecordDetailSheet
                record={detailRecord}
                open={detailRecord !== null}
                currency={currency}
                initialTab={detailInitialTab}
                onOpenChange={(open) => {
                    if (!open) {
                        setDetailRecord(null);
                    }
                }}
                onCollectPayment={(record) =>
                    setCollectTarget(record as ServiceRecordListItem)
                }
                onSendSummary={(record) =>
                    openSendSummaryFor(record as ServiceRecordListItem)
                }
            />
        </>
    );
}
