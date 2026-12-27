import { Head, Link, router, setLayoutProps, useForm } from '@inertiajs/react';
import { Bell, CalendarClock, Check, Loader2, Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    index as clientsIndex,
    show as showClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import {
    index as followUpsIndex,
    print as printFollowUps,
    sendBulkReminders as sendBulkFollowUpReminders,
    sendReminder as sendFollowUpReminder,
} from '@/actions/App/Http/Controllers/Workspace/FollowUpController';
import {
    BulkClientReminderDialog,
    type BulkReminderItem,
} from '@/components/bulk-client-reminder-dialog';
import {
    SendClientMessageDialog,
    type ClientMessageWarning,
} from '@/components/send-client-message-dialog';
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
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { EmptyState } from '@/components/workspace/empty-state';
import { isModifiedClick } from '@/components/workspace/client-quick-view-sheet';
import { FollowUpDetailSheet } from '@/components/workspace/follow-up-detail-sheet';
import type { WorkspaceRecordSheetTab } from '@/components/workspace/workspace-record-sheet';
import { isInteractiveRowClick } from '@/lib/row-click';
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
import {
    complete as completeFollowUp,
    reschedule as rescheduleFollowUp,
} from '@/routes/workspace/service-records/follow-up';

type FollowUpTab =
    'overdue' | 'due_today' | 'upcoming' | 'all_open' | 'completed';

type FollowUpPageItem = {
    id: string;
    clientId: string;
    clientName: string;
    clientPhone: string | null;
    clientEmail?: string | null;
    title: string;
    summary: string | null;
    occurredAtLocal: string;
    nextFollowUpAt: string;
    followUpNote: string | null;
    followUpCompletedAt: string | null;
    followUpCompletedAtLocal: string | null;
    lastFollowUpRemindedAt?: string | null;
    lastFollowUpRemindedAtLocal?: string | null;
    reminderMessage?: { subject: string; body: string } | null;
    bucket: 'overdue' | 'due_today' | 'upcoming' | 'completed';
};

type FollowUpsIndexProps = {
    filters: {
        tab: FollowUpTab;
        search: string;
        perPage?: number;
    };
    counts: {
        overdue: number;
        due_today: number;
        upcoming: number;
        all_open: number;
        completed: number;
    };
    timezone: string;
    todayDateLocal: string;
    followUps: {
        data: FollowUpPageItem[];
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

const BUCKET_META: Record<
    FollowUpPageItem['bucket'],
    { label: string; variant: 'danger' | 'warning' | 'info' | 'success' }
> = {
    overdue: { label: 'Overdue', variant: 'danger' },
    due_today: { label: 'Due Today', variant: 'warning' },
    upcoming: { label: 'Upcoming', variant: 'info' },
    completed: { label: 'Completed', variant: 'success' },
};

export default function FollowUpsIndex({
    filters,
    counts,
    timezone,
    todayDateLocal,
    followUps,
}: FollowUpsIndexProps) {
    const { organization, labels } = useWorkspaceOrganization();
    const [searchInput, setSearchInput] = useState(filters.search);
    const [completingItem, setCompletingItem] =
        useState<FollowUpPageItem | null>(null);
    const [completingPending, setCompletingPending] = useState(false);
    const [reschedulingItem, setReschedulingItem] =
        useState<FollowUpPageItem | null>(null);
    const [remindingItem, setRemindingItem] = useState<FollowUpPageItem | null>(
        null,
    );
    const [remindingWarnings, setRemindingWarnings] = useState<
        ClientMessageWarning[]
    >([]);
    const [sendingReminderEmail, setSendingReminderEmail] = useState(false);
    const [bulkReminderOpen, setBulkReminderOpen] = useState(false);
    const [bulkReminderItems, setBulkReminderItems] = useState<
        BulkReminderItem[]
    >([]);
    const [bulkEmailSubmitting, setBulkEmailSubmitting] = useState(false);
    const [detailItem, setDetailItem] = useState<FollowUpPageItem | null>(null);
    const [detailInitialTab, setDetailInitialTab] =
        useState<WorkspaceRecordSheetTab>('details');

    const openFollowUpDetail = (
        item: FollowUpPageItem,
        tab: WorkspaceRecordSheetTab = 'details',
    ) => {
        setDetailInitialTab(tab);
        setDetailItem(item);
    };

    const { data, setData, patch, processing, errors, reset, clearErrors } =
        useForm({
            next_follow_up_at: '',
            follow_up_note: '',
        });

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Follow-Ups',
                    href: followUpsIndex(),
                },
            ],
        });
    }, []);

    useEffect(() => {
        setSearchInput(filters.search);
    }, [filters.search]);

    const buildQuery = (
        overrides: { tab?: FollowUpTab; search?: string } = {},
    ) => {
        const merged: Record<string, string | number> = {};
        const nextTab = overrides.tab ?? filters.tab;
        const nextSearch = overrides.search ?? searchInput;

        if (nextTab && nextTab !== 'all_open') {
            merged.tab = nextTab;
        }
        if (nextSearch.trim() !== '') {
            merged.search = nextSearch.trim();
        }
        const nextPerPage = filters.perPage ?? 10;
        if (nextPerPage !== 10) {
            merged.per_page = nextPerPage;
        }

        return merged;
    };

    const [isFetching, setIsFetching] = useState(false);
    const { cellPaddingClass, headPaddingClass } = useTableDensity();
    const followUpIds = followUps.data.map((f) => f.id);
    const {
        selectedIds,
        allSelected,
        someSelected,
        isSelected,
        toggleRow,
        toggleAll,
        clearSelection,
    } = useTableSelection(followUpIds);

    const visitWithFilters = (
        overrides?: Partial<{
            tab: FollowUpTab;
            search: string;
            per_page: number;
        }>,
    ) => {
        const query = buildQuery({
            tab: overrides?.tab,
            search: overrides?.search,
        });
        if (overrides?.per_page !== undefined) {
            if (overrides.per_page !== 10) {
                query.per_page = overrides.per_page;
            } else {
                delete query.per_page;
            }
        }

        router.get(
            followUpsIndex.url({ query }),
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

    const clearSearch = () => {
        setSearchInput('');
        visitWithFilters({ search: '' });
    };

    const activeFilterChips: ActiveFilterChip[] = [];
    if (filters.search !== '') {
        activeFilterChips.push({
            key: 'search',
            label: 'Search',
            value: `"${filters.search}"`,
            onRemove: clearSearch,
        });
    }

    const tourActive = useWorkflowTourStore((state) => state.tourActive);
    const activeTourId = useWorkflowTourStore((state) => state.activeTourId);
    const showTourSample = shouldShowTourSample(tourActive, activeTourId, [
        'daily-monthly-closeout',
        'reminders-retention',
    ]);
    const sampleService = getVerticalSampleService(organization?.presetKey);

    const buildPrintUrl = (ids?: (string | number)[]) =>
        printFollowUps.url({
            query: ids
                ? { ids: ids.join(',') }
                : buildQuery({ tab: filters.tab, search: filters.search }),
        });

    const openReminderDialog = (item: FollowUpPageItem) => {
        const warnings: ClientMessageWarning[] = [];
        if (item.lastFollowUpRemindedAt) {
            const elapsedMs =
                Date.now() - new Date(item.lastFollowUpRemindedAt).getTime();
            if (elapsedMs >= 0 && elapsedMs < 48 * 60 * 60 * 1000) {
                const hours = Math.floor(elapsedMs / (60 * 60 * 1000));
                const agoLabel =
                    hours < 1
                        ? 'less than an hour ago'
                        : `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
                warnings.push({
                    key: 'recently-reminded',
                    message: `Already reminded ${agoLabel}${item.lastFollowUpRemindedAtLocal ? ` (${item.lastFollowUpRemindedAtLocal})` : ''}.`,
                    variant: 'warning',
                });
            }
        }
        setRemindingWarnings(warnings);
        setRemindingItem(item);
    };

    const openBulkReminderDialog = () => {
        const nowMs = Date.now();
        const selected = followUps.data.filter((item) =>
            selectedIds.includes(item.id),
        );
        const mapped: BulkReminderItem[] = selected.map((item) => {
            const bucketMeta = BUCKET_META[item.bucket];
            const remindedMs = item.lastFollowUpRemindedAt
                ? nowMs - new Date(item.lastFollowUpRemindedAt).getTime()
                : -1;
            const recentlyReminded =
                remindedMs >= 0 && remindedMs < 48 * 60 * 60 * 1000;
            return {
                id: item.id,
                clientName: item.clientName,
                clientEmail: item.clientEmail ?? null,
                clientPhone: item.clientPhone ?? null,
                subtitle: `${item.title} · Due ${item.nextFollowUpAt}`,
                statusLabel: bucketMeta.label,
                statusVariant: bucketMeta.variant,
                eligible: item.bucket !== 'completed',
                bucketKey: item.bucket,
                bucketLabel: bucketMeta.label,
                recentlyReminded,
                lastRemindedLabel: item.lastFollowUpRemindedAtLocal ?? null,
                defaultSubject: item.reminderMessage?.subject ?? '',
                defaultMessage: item.reminderMessage?.body ?? '',
            };
        });
        setBulkReminderItems(mapped);
        setBulkReminderOpen(true);
    };

    const openReschedule = (item: FollowUpPageItem) => {
        clearErrors();
        setData({
            next_follow_up_at: item.nextFollowUpAt,
            follow_up_note: item.followUpNote ?? '',
        });
        setReschedulingItem(item);
    };

    const handleRescheduleSubmit = (
        event: React.FormEvent<HTMLFormElement>,
    ) => {
        event.preventDefault();

        if (!reschedulingItem) {
            return;
        }

        patch(rescheduleFollowUp.url(reschedulingItem.id), {
            preserveScroll: true,
            onSuccess: () => {
                setReschedulingItem(null);
                reset();
            },
        });
    };

    const handleMarkDoneConfirm = () => {
        if (!completingItem) {
            return;
        }

        setCompletingPending(true);
        router.post(
            completeFollowUp.url(completingItem.id),
            {},
            {
                preserveScroll: true,
                onSuccess: () => setCompletingItem(null),
                onFinish: () => setCompletingPending(false),
            },
        );
    };

    const tabs: Array<{ key: FollowUpTab; label: string; count: number }> = [
        { key: 'overdue', label: 'Overdue', count: counts.overdue },
        { key: 'due_today', label: 'Due Today', count: counts.due_today },
        { key: 'upcoming', label: 'Upcoming', count: counts.upcoming },
        { key: 'all_open', label: 'All Open', count: counts.all_open },
        { key: 'completed', label: 'Completed', count: counts.completed },
    ];

    const isCompletedTab = filters.tab === 'completed';

    return (
        <>
            <Head title="Follow-Ups" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div>
                    <h1
                        data-tour="follow-ups-header"
                        className="text-2xl font-semibold tracking-tight text-foreground"
                    >
                        Follow-Ups
                    </h1>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                        Scheduled follow-ups based on today ({todayDateLocal},{' '}
                        {timezone}).
                    </p>
                </div>

                <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-muted/70 p-1">
                    {tabs.map((tab) => {
                        const isActive = filters.tab === tab.key;

                        return (
                            <Link
                                key={tab.key}
                                href={followUpsIndex.url({
                                    query: buildQuery({ tab: tab.key }),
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
                            searchPlaceholder={`Search by ${labels.client.toLowerCase()} name, phone, or note…`}
                            searchAriaLabel="Search follow-ups"
                            isLoading={isFetching}
                            selectedCount={selectedIds.length}
                            onClearSelection={clearSelection}
                            onPrintSelected={() =>
                                router.visit(buildPrintUrl(selectedIds))
                            }
                            selectionActions={
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={openBulkReminderDialog}
                                >
                                    <Bell aria-hidden="true" />
                                    <span>Send Reminders</span>
                                </Button>
                            }
                            printMenu={
                                <TablePrintMenu
                                    currentViewIds={followUpIds}
                                    selectedIds={selectedIds}
                                    buildPrintUrl={buildPrintUrl}
                                />
                            }
                        />

                        <TableActiveFilters
                            filters={activeFilterChips}
                            totalResults={followUps.total}
                            onClearAll={clearSearch}
                        />
                    </CardContent>
                </Card>

                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {followUps.data.length === 0 && !showTourSample ? (
                            <EmptyState
                                icon={CalendarClock}
                                title="No follow-ups in this queue"
                                description={`Schedule a follow-up date when logging or revising a ${labels.serviceRecord.toLowerCase()}.`}
                                action={
                                    <Button asChild size="sm" variant="outline">
                                        <Link href={clientsIndex()}>
                                            <span>Open {labels.clients}</span>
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
                                                    aria-label="Select all follow-ups on page"
                                                />
                                            </th>
                                            <th className={headPaddingClass}>
                                                {labels.client}
                                            </th>
                                            <th className={headPaddingClass}>
                                                {labels.serviceRecord}
                                            </th>
                                            <th className={headPaddingClass}>
                                                Follow-Up Date
                                            </th>
                                            <th className={headPaddingClass}>
                                                Note
                                            </th>
                                            <th
                                                className={`${headPaddingClass} text-right`}
                                            >
                                                {isCompletedTab
                                                    ? 'Completed'
                                                    : 'Actions'}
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
                                                        aria-label="Sample follow-up row"
                                                    />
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
                                                    <span className="font-medium text-foreground">
                                                        {sampleService.title}
                                                    </span>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <Badge variant="warning">
                                                        Due Today
                                                    </Badge>
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} text-xs text-muted-foreground`}
                                                >
                                                    {sampleService.followUpNote}
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} text-right`}
                                                >
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            data-tour="sample-followup-done-btn"
                                                            onClick={
                                                                notifyTourSampleAction
                                                            }
                                                        >
                                                            Mark Done
                                                        </Button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                        {followUps.data.map((item) => {
                                            const bucket =
                                                BUCKET_META[item.bucket];

                                            return (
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
                                                        openFollowUpDetail(
                                                            item,
                                                            'details',
                                                        );
                                                    }}
                                                    className={cn(
                                                        'cursor-pointer align-top transition-colors hover:bg-muted/35',
                                                        isSelected(item.id) &&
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
                                                                item.id,
                                                            )}
                                                            onCheckedChange={(
                                                                checked,
                                                            ) =>
                                                                toggleRow(
                                                                    item.id,
                                                                    checked ===
                                                                        true,
                                                                )
                                                            }
                                                            aria-label={`Select ${item.clientName}`}
                                                        />
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <div className="flex flex-col gap-0.5">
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
                                                                        openFollowUpDetail(
                                                                            item,
                                                                            'client',
                                                                        );
                                                                    }
                                                                }}
                                                                className="font-medium text-foreground underline-offset-4 hover:underline"
                                                            >
                                                                {
                                                                    item.clientName
                                                                }
                                                            </Link>
                                                            {item.clientPhone && (
                                                                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                                                    <Phone
                                                                        aria-hidden="true"
                                                                        className="size-3 shrink-0"
                                                                    />
                                                                    {formatPhPhoneDisplay(
                                                                        item.clientPhone,
                                                                    )}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <div className="flex flex-col gap-0.5">
                                                            <span className="font-medium text-foreground">
                                                                {item.title}
                                                            </span>
                                                            <span className="text-xs text-muted-foreground tabular-nums">
                                                                {
                                                                    item.occurredAtLocal
                                                                }
                                                            </span>
                                                            {item.summary && (
                                                                <span className="line-clamp-1 max-w-xs text-xs text-muted-foreground">
                                                                    {
                                                                        item.summary
                                                                    }
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} whitespace-nowrap`}
                                                    >
                                                        <div className="flex flex-col items-start gap-1">
                                                            <span className="text-xs font-medium text-foreground tabular-nums">
                                                                {
                                                                    item.nextFollowUpAt
                                                                }
                                                            </span>
                                                            <Badge
                                                                variant={
                                                                    bucket.variant
                                                                }
                                                            >
                                                                {bucket.label}
                                                            </Badge>
                                                        </div>
                                                    </td>
                                                    <td className="max-w-xs px-4 py-3 text-xs text-muted-foreground">
                                                        {item.followUpNote ??
                                                            '—'}
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} text-right whitespace-nowrap`}
                                                    >
                                                        {isCompletedTab ? (
                                                            <span className="text-xs text-muted-foreground tabular-nums">
                                                                {item.followUpCompletedAtLocal ??
                                                                    '—'}
                                                            </span>
                                                        ) : (
                                                            <div className="inline-flex flex-nowrap items-center justify-end gap-1.5">
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    onClick={() =>
                                                                        setCompletingItem(
                                                                            item,
                                                                        )
                                                                    }
                                                                >
                                                                    <Check aria-hidden="true" />
                                                                    <span>
                                                                        Mark
                                                                        Done
                                                                    </span>
                                                                </Button>
                                                                <Tooltip>
                                                                    <TooltipTrigger
                                                                        asChild
                                                                    >
                                                                        <Button
                                                                            type="button"
                                                                            size="icon"
                                                                            variant="outline"
                                                                            className="size-8 shrink-0"
                                                                            aria-label={`Send reminder to ${item.clientName}`}
                                                                            onClick={() =>
                                                                                openReminderDialog(
                                                                                    item,
                                                                                )
                                                                            }
                                                                        >
                                                                            <Bell aria-hidden="true" />
                                                                        </Button>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent>
                                                                        Send
                                                                        Reminder
                                                                    </TooltipContent>
                                                                </Tooltip>
                                                                <Tooltip>
                                                                    <TooltipTrigger
                                                                        asChild
                                                                    >
                                                                        <Button
                                                                            type="button"
                                                                            size="icon"
                                                                            variant="outline"
                                                                            className="size-8 shrink-0"
                                                                            aria-label={`Reschedule follow-up for ${item.clientName}`}
                                                                            onClick={() =>
                                                                                openReschedule(
                                                                                    item,
                                                                                )
                                                                            }
                                                                        >
                                                                            <CalendarClock aria-hidden="true" />
                                                                        </Button>
                                                                    </TooltipTrigger>
                                                                    <TooltipContent>
                                                                        Reschedule
                                                                    </TooltipContent>
                                                                </Tooltip>
                                                            </div>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <TablePaginationBar
                            currentPage={followUps.currentPage}
                            lastPage={followUps.lastPage}
                            total={followUps.total}
                            from={followUps.from}
                            to={followUps.to}
                            perPage={filters.perPage ?? followUps.perPage ?? 10}
                            onPerPageChange={(perPage) =>
                                visitWithFilters({ per_page: perPage })
                            }
                            onPageChange={(url) => {
                                if (url) {
                                    router.visit(url, { preserveScroll: true });
                                }
                            }}
                            prevPageUrl={followUps.prevPageUrl}
                            nextPageUrl={followUps.nextPageUrl}
                            itemLabel="follow-ups"
                        />
                    </CardContent>
                </Card>
            </div>

            <Dialog
                open={reschedulingItem !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setReschedulingItem(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Reschedule Follow-Up</DialogTitle>
                        <DialogDescription>
                            Update the next follow-up date for{' '}
                            {reschedulingItem?.clientName ?? labels.client}.
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={handleRescheduleSubmit}
                        className="flex flex-col gap-4"
                    >
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="fu-reschedule-date">
                                Next follow-up date
                            </Label>
                            <Input
                                id="fu-reschedule-date"
                                type="date"
                                required
                                value={data.next_follow_up_at}
                                onChange={(event) =>
                                    setData(
                                        'next_follow_up_at',
                                        event.target.value,
                                    )
                                }
                            />
                            {errors.next_follow_up_at && (
                                <p className="text-xs text-destructive">
                                    {errors.next_follow_up_at}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="fu-reschedule-note">
                                Follow-up note (optional)
                            </Label>
                            <Input
                                id="fu-reschedule-note"
                                type="text"
                                maxLength={500}
                                placeholder="e.g. Confirm appointment or check progress"
                                value={data.follow_up_note}
                                onChange={(event) =>
                                    setData(
                                        'follow_up_note',
                                        event.target.value,
                                    )
                                }
                            />
                            {errors.follow_up_note && (
                                <p className="text-xs text-destructive">
                                    {errors.follow_up_note}
                                </p>
                            )}
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setReschedulingItem(null)}
                                disabled={processing}
                            >
                                Cancel
                            </Button>
                            <Button type="submit" disabled={processing}>
                                {processing && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>Save Date</span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog
                open={completingItem !== null}
                onOpenChange={(open) => {
                    if (!open && !completingPending) {
                        setCompletingItem(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Mark Follow-Up Done</DialogTitle>
                        <DialogDescription>
                            {completingItem
                                ? `Mark the follow-up for ${completingItem.clientName} (${completingItem.title}, due ${completingItem.nextFollowUpAt}) as completed?`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setCompletingItem(null)}
                            disabled={completingPending}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={handleMarkDoneConfirm}
                            disabled={completingPending}
                        >
                            {completingPending && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            <span>Confirm Done</span>
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <SendClientMessageDialog
                open={remindingItem !== null}
                onOpenChange={(open) => {
                    if (!open && !sendingReminderEmail) {
                        setRemindingItem(null);
                    }
                }}
                title="Send Follow-Up Reminder"
                description={
                    remindingItem
                        ? `${remindingItem.title} · Due ${remindingItem.nextFollowUpAt}`
                        : undefined
                }
                badgeLabel={
                    remindingItem
                        ? BUCKET_META[remindingItem.bucket].label
                        : undefined
                }
                clientName={remindingItem?.clientName ?? ''}
                clientEmail={remindingItem?.clientEmail ?? null}
                clientPhone={remindingItem?.clientPhone ?? null}
                defaultSubject={remindingItem?.reminderMessage?.subject ?? ''}
                defaultMessage={remindingItem?.reminderMessage?.body ?? ''}
                warnings={remindingWarnings}
                sendingEmail={sendingReminderEmail}
                onSendEmail={({ recipientEmail, subject, message }) => {
                    if (!remindingItem) {
                        return;
                    }
                    setSendingReminderEmail(true);
                    router.post(
                        sendFollowUpReminder.url(remindingItem.id),
                        {
                            channel: 'email',
                            recipient_email: recipientEmail,
                            subject,
                            message,
                        },
                        {
                            preserveScroll: true,
                            onSuccess: () => setRemindingItem(null),
                            onFinish: () => setSendingReminderEmail(false),
                        },
                    );
                }}
                onLogChannel={({ channel, subject, message }) => {
                    if (!remindingItem) {
                        return;
                    }
                    router.post(
                        sendFollowUpReminder.url(remindingItem.id),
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

            <BulkClientReminderDialog
                open={bulkReminderOpen}
                onOpenChange={setBulkReminderOpen}
                title="Send Follow-Up Reminders"
                description="Send personalized email reminders in batch, or step through SMS and Messenger one client at a time."
                items={bulkReminderItems}
                skippedLabel="completed follow-ups"
                duplicateWindowLabel="48 hours"
                batchEmailSubmitting={bulkEmailSubmitting}
                onSendBatchEmails={(eligibleIds) => {
                    setBulkEmailSubmitting(true);
                    router.post(
                        sendBulkFollowUpReminders.url(),
                        { service_record_ids: eligibleIds },
                        {
                            preserveScroll: true,
                            onSuccess: () => {
                                setBulkReminderOpen(false);
                                clearSelection();
                            },
                            onFinish: () => setBulkEmailSubmitting(false),
                        },
                    );
                }}
                onMarkSingleSent={(item, channel, message) =>
                    new Promise<void>((resolve) => {
                        router.post(
                            sendFollowUpReminder.url(item.id),
                            {
                                channel,
                                subject: item.defaultSubject,
                                message,
                            },
                            {
                                preserveScroll: true,
                                onFinish: () => resolve(),
                            },
                        );
                    })
                }
            />

            <FollowUpDetailSheet
                item={detailItem}
                open={detailItem !== null}
                initialTab={detailInitialTab}
                onOpenChange={(open) => {
                    if (!open) {
                        setDetailItem(null);
                    }
                }}
                onMarkDone={(item) => setCompletingItem(item)}
                onRemind={(item) => openReminderDialog(item)}
                onReschedule={(item) => openReschedule(item)}
            />
        </>
    );
}
