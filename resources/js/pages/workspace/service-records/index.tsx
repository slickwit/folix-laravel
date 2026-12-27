import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import { FileText, Mail, Paperclip, Phone, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    index as clientsIndex,
    show as showClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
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
import {
    SendServiceRecordDialog,
    type SendSummaryTarget,
} from '@/components/send-service-record-dialog';
import { EmptyState } from '@/components/workspace/empty-state';
import {
    ClientQuickViewSheet,
    shouldInterceptClientPreviewClick,
} from '@/components/workspace/client-quick-view-sheet';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import {
    getVerticalSampleService,
    notifyTourSampleAction,
    shouldShowTourSample,
    TOUR_SAMPLE_CLIENT_NAME,
    TOUR_SAMPLE_CLIENT_PHONE,
} from '@/lib/workflow-sample-data';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { cn } from '@/lib/utils';
import type {
    MetadataMap,
    ProviderOption,
    ServiceRecordAttachmentItem,
} from '@/types';

type FollowUpFilter = 'all' | 'open' | 'completed' | 'none';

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

export default function ServiceRecordsIndex({
    filters,
    providers,
    counts,
    timezone,
    records,
}: ServiceRecordsIndexProps) {
    const { organization, labels } = useWorkspaceOrganization();
    const providerLabel = labels.provider ?? 'Provider';
    const isDental = organization?.presetKey === 'dental';
    const [searchInput, setSearchInput] = useState(filters.search);
    const [dateFromInput, setDateFromInput] = useState(filters.date_from);
    const [dateToInput, setDateToInput] = useState(filters.date_to);
    const [providerInput, setProviderInput] = useState(
        filters.provider || 'all',
    );
    const [quickViewClientId, setQuickViewClientId] = useState<string | null>(
        null,
    );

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
    }, [filters.search, filters.date_from, filters.date_to, filters.provider]);

    const buildQuery = (overrides: Record<string, string | undefined> = {}) => {
        const query: Record<string, string | number> = {};
        const nextFollowUp = overrides.follow_up ?? filters.follow_up;
        const nextSearch = overrides.search ?? searchInput;
        const nextDateFrom = overrides.date_from ?? dateFromInput;
        const nextDateTo = overrides.date_to ?? dateToInput;
        const nextProvider = overrides.provider ?? providerInput;

        if (nextFollowUp && nextFollowUp !== 'all') {
            query.follow_up = nextFollowUp;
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
    const { cellPaddingClass, headPaddingClass } = useTableDensity();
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
            search: string;
            date_from: string;
            date_to: string;
            provider: string;
            per_page: number;
        }>,
    ) => {
        const query = buildQuery({
            follow_up: overrides?.follow_up,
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

    const activeFilterChips: ActiveFilterChip[] = [];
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
            onRemove: () => visitWithFilters({ follow_up: 'all' }),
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
            query: ids
                ? { ids: ids.join(',') }
                : buildQuery({
                      follow_up: filters.follow_up,
                      search: filters.search,
                      date_from: filters.date_from,
                      date_to: filters.date_to,
                  }),
        });

    const tabs: Array<{ key: FollowUpFilter; label: string; count: number }> = [
        { key: 'all', label: 'All', count: counts.all },
        { key: 'open', label: 'Has Open Follow-Up', count: counts.open },
        {
            key: 'completed',
            label: 'Completed Follow-Up',
            count: counts.completed,
        },
        { key: 'none', label: 'None', count: counts.none },
    ];

    return (
        <>
            <Head title={labels.serviceRecords} />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div data-tour="service-records-page-header">
                    <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                        {labels.serviceRecords}
                    </h1>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                        Chronological log of all{' '}
                        {labels.serviceRecords.toLowerCase()} across{' '}
                        {labels.clients.toLowerCase()} ({timezone}).
                    </p>
                </div>

                <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-muted/70 p-1">
                    {tabs.map((tab) => {
                        const isActive = filters.follow_up === tab.key;

                        return (
                            <Link
                                key={tab.key}
                                href={serviceRecordsIndex.url({
                                    query: buildQuery({ follow_up: tab.key }),
                                })}
                                preserveScroll
                                className={cn(
                                    'inline-flex h-8 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors sm:text-sm',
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
                            </Link>
                        );
                    })}
                </div>

                <Card className="relative py-4">
                    <CardContent className="space-y-3 px-4 sm:px-5">
                        <TableFilterBar
                            searchValue={searchInput}
                            onSearchChange={setSearchInput}
                            onDebouncedSearch={(value) =>
                                visitWithFilters({ search: value })
                            }
                            searchPlaceholder={`Search by ${labels.client.toLowerCase()} name, phone, or notes…`}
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
                                className="h-9 min-w-[136px] flex-1 sm:w-[150px] sm:flex-none"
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
                                className="h-9 min-w-[136px] flex-1 sm:w-[150px] sm:flex-none"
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
                                    className="h-9 w-full sm:w-[170px]"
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

                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {records.data.length === 0 && !showTourSample ? (
                            <EmptyState
                                icon={FileText}
                                title={`No ${labels.serviceRecords.toLowerCase()} yet`}
                                description={`Open a ${labels.client.toLowerCase()} profile to log their first ${labels.serviceRecord.toLowerCase()}.`}
                                action={
                                    <Button asChild size="sm" variant="outline">
                                        <Link href={clientsIndex()}>
                                            <span>Go to {labels.clients}</span>
                                        </Link>
                                    </Button>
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
                                                    aria-label={`Select all ${labels.serviceRecords.toLowerCase()} on page`}
                                                />
                                            </th>
                                            <th className={headPaddingClass}>
                                                Date / Time
                                            </th>
                                            <th className={headPaddingClass}>
                                                {labels.client}
                                            </th>
                                            <th className={headPaddingClass}>
                                                {labels.serviceRecord}
                                            </th>
                                            <th className={headPaddingClass}>
                                                Follow-Up
                                            </th>
                                            <th className={headPaddingClass}>
                                                Payment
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
                                            <tr className="border-l-2 border-l-primary bg-primary/[0.03] align-top">
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <Checkbox
                                                        disabled
                                                        aria-label="Sample tour row"
                                                    />
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} text-xs whitespace-nowrap text-muted-foreground tabular-nums`}
                                                >
                                                    <div className="flex flex-col gap-0.5">
                                                        <span>Today</span>
                                                        <span className="text-[11px] font-medium text-foreground">
                                                            {providerLabel}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <div className="flex flex-col gap-0.5">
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
                                                        <span className="text-xs text-muted-foreground tabular-nums">
                                                            {
                                                                TOUR_SAMPLE_CLIENT_PHONE
                                                            }
                                                        </span>
                                                    </div>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <div className="flex flex-col gap-0.5">
                                                        <span className="font-medium text-foreground">
                                                            {
                                                                sampleService.title
                                                            }
                                                        </span>
                                                        <span className="text-xs text-muted-foreground">
                                                            {
                                                                sampleService.summary
                                                            }
                                                        </span>
                                                    </div>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <Badge variant="warning">
                                                        Due Today
                                                    </Badge>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <Badge variant="warning">
                                                        Partial
                                                    </Badge>
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} text-right`}
                                                >
                                                    <div className="flex items-center justify-end gap-1">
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
                                                            <span>
                                                                Send Summary
                                                            </span>
                                                        </Button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                        {records.data.map((record) => {
                                            const fuMeta =
                                                record.followUpBucket !== 'none'
                                                    ? FOLLOW_UP_META[
                                                          record.followUpBucket
                                                      ]
                                                    : null;

                                            return (
                                                <tr
                                                    key={record.id}
                                                    className={cn(
                                                        'align-top transition-colors hover:bg-muted/35',
                                                        isSelected(record.id) &&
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
                                                            aria-label={`Select ${record.title}`}
                                                        />
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} text-xs whitespace-nowrap text-muted-foreground tabular-nums`}
                                                    >
                                                        <div className="flex flex-col gap-0.5">
                                                            <FormattedTimestamp
                                                                iso={
                                                                    record.occurredAt
                                                                }
                                                            />
                                                            {record.assignedUserName ? (
                                                                <span className="text-[11px] font-medium text-foreground">
                                                                    {
                                                                        record.assignedUserName
                                                                    }
                                                                </span>
                                                            ) : (
                                                                record.recordedByName && (
                                                                    <span className="text-[11px]">
                                                                        {
                                                                            record.recordedByName
                                                                        }
                                                                    </span>
                                                                )
                                                            )}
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
                                                                    record.clientId,
                                                                )}
                                                                prefetch
                                                                onClick={(
                                                                    event,
                                                                ) => {
                                                                    if (
                                                                        shouldInterceptClientPreviewClick(
                                                                            event,
                                                                            record.clientId,
                                                                        )
                                                                    ) {
                                                                        setQuickViewClientId(
                                                                            record.clientId,
                                                                        );
                                                                    }
                                                                }}
                                                                className="font-medium text-foreground underline-offset-4 hover:underline"
                                                            >
                                                                {
                                                                    record.clientName
                                                                }
                                                            </Link>
                                                            {record.clientPhone && (
                                                                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                                                    <Phone
                                                                        aria-hidden="true"
                                                                        className="size-3 shrink-0"
                                                                    />
                                                                    {formatPhPhoneDisplay(
                                                                        record.clientPhone,
                                                                    )}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={`max-w-sm ${cellPaddingClass}`}
                                                    >
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <p className="font-medium text-foreground">
                                                                {record.title}
                                                            </p>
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
                                                        </div>
                                                        {isDental && (
                                                            <div className="mt-1">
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
                                                            </div>
                                                        )}
                                                        {record.summary && (
                                                            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                                                                {record.summary}
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        {fuMeta &&
                                                        record.nextFollowUpAt ? (
                                                            <div className="flex flex-col items-start gap-1">
                                                                <Badge
                                                                    variant={
                                                                        fuMeta.variant
                                                                    }
                                                                >
                                                                    {
                                                                        fuMeta.label
                                                                    }
                                                                </Badge>
                                                                <span className="text-xs text-muted-foreground tabular-nums">
                                                                    {
                                                                        record.nextFollowUpAt
                                                                    }
                                                                </span>
                                                            </div>
                                                        ) : (
                                                            <span className="text-xs text-muted-foreground">
                                                                —
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        {record.paymentSummary
                                                            .status ===
                                                        'paid' ? (
                                                            <div className="flex flex-col items-start gap-1">
                                                                <Badge variant="success">
                                                                    Paid
                                                                </Badge>
                                                                <span className="text-xs font-medium text-foreground tabular-nums">
                                                                    {formatMinorAmount(
                                                                        record
                                                                            .paymentSummary
                                                                            .confirmedMinor,
                                                                        record
                                                                            .paymentSummary
                                                                            .currency,
                                                                    )}
                                                                </span>
                                                            </div>
                                                        ) : record
                                                              .paymentSummary
                                                              .status ===
                                                          'pending' ? (
                                                            <div className="flex flex-col items-start gap-1">
                                                                <Badge variant="warning">
                                                                    Pending
                                                                </Badge>
                                                                <span className="text-xs text-muted-foreground tabular-nums">
                                                                    {formatMinorAmount(
                                                                        record
                                                                            .paymentSummary
                                                                            .pendingMinor,
                                                                        record
                                                                            .paymentSummary
                                                                            .currency,
                                                                    )}
                                                                </span>
                                                            </div>
                                                        ) : record
                                                              .paymentSummary
                                                              .status ===
                                                          'voided' ? (
                                                            <Badge variant="danger">
                                                                Voided
                                                            </Badge>
                                                        ) : (
                                                            <span className="text-xs text-muted-foreground">
                                                                Unbilled
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                                        <div className="inline-flex items-center justify-end gap-1.5">
                                                            <Button
                                                                asChild
                                                                variant="outline"
                                                                size="sm"
                                                            >
                                                                <Link
                                                                    href={showClient.url(
                                                                        record.clientId,
                                                                    )}
                                                                    prefetch
                                                                >
                                                                    Open Profile
                                                                </Link>
                                                            </Button>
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
                                                                    setSendSummaryTarget(
                                                                        {
                                                                            id: record.id,
                                                                            title: record.title,
                                                                            occurredAtLabel:
                                                                                record.occurredAtLocal,
                                                                            providerName:
                                                                                record.assignedUserName ??
                                                                                null,
                                                                            summary:
                                                                                record.summary,
                                                                            notes:
                                                                                record.notes ??
                                                                                null,
                                                                            nextFollowUpAt:
                                                                                record.nextFollowUpAt,
                                                                            followUpNote:
                                                                                record.followUpNote ??
                                                                                null,
                                                                            clientName:
                                                                                record.clientName,
                                                                            clientEmail:
                                                                                record.clientEmail ??
                                                                                null,
                                                                            clientPhone:
                                                                                record.clientPhone ??
                                                                                null,
                                                                            billedAmountMinor:
                                                                                record.billedAmountMinor ??
                                                                                null,
                                                                            grossAmountMinor:
                                                                                record.grossAmountMinor ??
                                                                                null,
                                                                            discountType:
                                                                                record.discountType ??
                                                                                null,
                                                                            discountValue:
                                                                                record.discountValue ??
                                                                                null,
                                                                            vatExemptAmountMinor:
                                                                                record.vatExemptAmountMinor ??
                                                                                0,
                                                                            discountAmountMinor:
                                                                                record.discountAmountMinor ??
                                                                                0,
                                                                            isVatExemptApplied:
                                                                                record.isVatExemptApplied ??
                                                                                false,
                                                                            discountIdNumber:
                                                                                record.discountIdNumber ??
                                                                                null,
                                                                            confirmedPaidMinor:
                                                                                record.confirmedPaidMinor ??
                                                                                record
                                                                                    .paymentSummary
                                                                                    .confirmedMinor,
                                                                            pendingPaidMinor:
                                                                                record.pendingPaidMinor ??
                                                                                record
                                                                                    .paymentSummary
                                                                                    .pendingMinor,
                                                                            remainingBalanceMinor:
                                                                                record.remainingBalanceMinor ??
                                                                                0,
                                                                            isFullyPaid:
                                                                                record.isFullyPaid ??
                                                                                true,
                                                                            currency:
                                                                                record
                                                                                    .paymentSummary
                                                                                    .currency,
                                                                            summarySentAt:
                                                                                record.summarySentAt ??
                                                                                null,
                                                                            summarySentCount:
                                                                                record.summarySentCount ??
                                                                                0,
                                                                            summaryLastChannel:
                                                                                record.summaryLastChannel ??
                                                                                null,
                                                                            summaryLastRecipient:
                                                                                record.summaryLastRecipient ??
                                                                                null,
                                                                        },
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

            <SendServiceRecordDialog
                open={sendSummaryTarget !== null}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setSendSummaryTarget(null);
                    }
                }}
                target={sendSummaryTarget}
            />

            <ClientQuickViewSheet
                clientId={quickViewClientId}
                open={quickViewClientId !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setQuickViewClientId(null);
                    }
                }}
            />
        </>
    );
}
