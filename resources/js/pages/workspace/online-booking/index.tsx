import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    CalendarClock,
    CalendarDays,
    Check,
    CheckCircle2,
    Compass,
    Copy,
    ExternalLink,
    Globe,
    Info,
    Loader2,
    Mail,
    MessageSquare,
    MoreHorizontal,
    Settings,
    Share2,
    StickyNote,
    UserX,
    XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { index as appointmentsIndex } from '@/actions/App/Http/Controllers/Workspace/AppointmentController';
import {
    complete as completeBookingRoute,
    confirm as confirmBookingRoute,
    decline as declineBookingRoute,
    index as onlineBookingIndex,
    markNoShow as markNoShowBookingRoute,
    reschedule as rescheduleBookingRoute,
    slots as workspaceSlotsRoute,
} from '@/actions/App/Http/Controllers/Workspace/OnlineBookingController';
import {
    TableActiveFilters,
    type ActiveFilterChip,
} from '@/components/data-table/table-active-filters';
import { TableFilterBar } from '@/components/data-table/table-filter-bar';
import { TablePaginationBar } from '@/components/data-table/table-pagination-bar';
import { useTableDensity } from '@/components/data-table/use-table-density';
import { BookingSettingsTab } from '@/components/online-booking/booking-settings-tab';
import { BookingSetupChecklist } from '@/components/online-booking/booking-setup-checklist';
import { BookingShareKit } from '@/components/online-booking/booking-share-kit';
import {
    bookingStatusClass,
    formatBookingMoney,
    SOURCE_LABELS,
    type BookingSlotOption,
    type OnlineBookingRequestItem,
    type OnlineBookingServiceRow,
    type OnlineBookingSettingData,
    type OnlineBookingSetupChecklist,
} from '@/components/online-booking/online-booking-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { postJson } from '@/lib/csrf-fetch';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { buildSmsHref } from '@/lib/sms-link';
import { cn } from '@/lib/utils';
import {
    getVerticalSampleService,
    notifyTourSampleAction,
    shouldShowTourSample,
    TOUR_SAMPLE_CLIENT_NAME,
    TOUR_SAMPLE_CLIENT_PHONE,
} from '@/lib/workflow-sample-data';
import { getWorkflowTourById } from '@/lib/workflow-tours';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';

type PaginatedRequests = {
    data: OnlineBookingRequestItem[];
    currentPage: number;
    lastPage: number;
    perPage: number;
    total: number;
    from: number | null;
    to: number | null;
    prevPageUrl: string | null;
    nextPageUrl: string | null;
};

type OnlineBookingPageProps = {
    setting: OnlineBookingSettingData;
    bookingUrl: string;
    requests: PaginatedRequests;
    counts: {
        pending: number;
        confirmed: number;
        rescheduled: number;
        expired: number;
        declined: number;
        cancelled: number;
        past_due: number;
        all: number;
    };
    filters: {
        status: string;
        source: string;
        datePreset: string;
        dateFrom: string;
        dateTo: string;
        search: string;
        perPage: number;
        sort: string;
        dir: 'asc' | 'desc';
    };
    statusFilter: string;
    services: OnlineBookingServiceRow[];
    setupChecklist: OnlineBookingSetupChecklist;
    organizationId: string;
    canManageSettings: boolean;
    initialTab: 'requests' | 'share' | 'settings';
    timezone: string;
    currency: string;
    organizationName: string;
};

const SOURCE_OPTIONS = [
    { value: 'all', label: 'All sources' },
    { value: 'fb', label: 'Facebook' },
    { value: 'ig', label: 'Instagram' },
    { value: 'sms', label: 'SMS' },
    { value: 'viber', label: 'Viber' },
    { value: 'qr', label: 'QR Card' },
    { value: 'direct', label: 'Direct' },
] as const;

const DATE_PRESET_OPTIONS = [
    { value: 'all', label: 'All dates' },
    { value: 'today', label: 'Today' },
    { value: 'tomorrow', label: 'Tomorrow' },
    { value: 'next_7_days', label: 'Next 7 days' },
    { value: 'past', label: 'Past dates' },
] as const;

const DATE_PRESET_LABELS: Record<string, string> = {
    today: 'Today',
    tomorrow: 'Tomorrow',
    next_7_days: 'Next 7 days',
    past: 'Past dates',
};

const STATUS_LABELS: Record<string, string> = {
    pending: 'Pending',
    confirmed: 'Confirmed',
    rescheduled: 'Rescheduled',
    expired: 'Expired',
    declined: 'Declined',
    cancelled: 'Cancelled',
    past_due: 'Past due',
    all: 'All',
};

export default function OnlineBookingIndexPage({
    setting: initialSetting,
    bookingUrl: initialBookingUrl,
    requests,
    counts,
    filters,
    services,
    setupChecklist,
    organizationId,
    canManageSettings,
    initialTab,
    currency,
    organizationName,
}: OnlineBookingPageProps) {
    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Online Booking',
                    href: onlineBookingIndex(),
                },
            ],
        });
    }, []);

    const { organization, labels } = useWorkspaceOrganization();
    const tourActive = useWorkflowTourStore((state) => state.tourActive);
    const activeTourId = useWorkflowTourStore((state) => state.activeTourId);
    const tourStepIndex = useWorkflowTourStore((state) => state.tourStepIndex);
    const startTour = useWorkflowTourStore((state) => state.startTour);

    const isOnlineBookingTour = tourActive && activeTourId === 'online-booking';
    const currentRole: 'owner' | 'staff' =
        organization?.currentRole === 'owner' ? 'owner' : 'staff';
    const activeTourStep = isOnlineBookingTour
        ? (getWorkflowTourById('online-booking', {
              role: currentRole,
              acceptsThirdPartyPayers:
                  organization?.acceptsThirdPartyPayers !== false,
              retailInventoryActive: Boolean(
                  organization?.enabledModules?.includes('retail_inventory'),
              ),
              counterCheckoutActive: Boolean(
                  organization?.enabledModules?.includes('counter_checkout'),
              ),
              labels,
          })?.steps[tourStepIndex] ?? null)
        : null;
    const tourForcedTab: 'requests' | 'share' | 'settings' | null =
        activeTourStep?.href.includes('tab=settings')
            ? 'settings'
            : activeTourStep?.href.includes('tab=share')
              ? 'share'
              : activeTourStep?.href.includes('tab=requests')
                ? 'requests'
                : null;
    const showTourSample = shouldShowTourSample(tourActive, activeTourId, [
        'online-booking',
    ]);
    const sampleService = getVerticalSampleService(organization?.presetKey);

    const { cellPaddingClass, headPaddingClass } = useTableDensity();
    const [activeTab, setActiveTab] = useState(initialTab);
    const [shareVisited, setShareVisited] = useState<boolean>(() => {
        if (typeof window === 'undefined') {
            return false;
        }
        try {
            return (
                window.localStorage.getItem(
                    `folix:online-booking:share-visited:${organizationId}`,
                ) === '1'
            );
        } catch {
            return false;
        }
    });
    const [bookingUrl, setBookingUrl] = useState(initialBookingUrl);

    function markShareVisited() {
        setShareVisited(true);
        try {
            window.localStorage.setItem(
                `folix:online-booking:share-visited:${organizationId}`,
                '1',
            );
        } catch {
            // Ignore storage errors
        }
    }

    function handleJumpToStep(
        tab: 'settings' | 'share',
        sectionId: string | null,
    ) {
        setActiveTab(tab);
        if (tab === 'share') {
            markShareVisited();
        }
        if (sectionId) {
            window.setTimeout(() => {
                document
                    .getElementById(sectionId)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 60);
        }
    }
    const [isEnabled, setIsEnabled] = useState(initialSetting.is_enabled);
    const [draftState, setDraftState] = useState<{
        dirty: boolean;
        draftEnabled: boolean;
    }>({
        dirty: false,
        draftEnabled: initialSetting.is_enabled,
    });
    const [busyId, setBusyId] = useState<string | null>(null);
    const [isFetching, setIsFetching] = useState(false);
    const [searchInput, setSearchInput] = useState(filters.search);
    const [dateFromInput, setDateFromInput] = useState(filters.dateFrom);
    const [dateToInput, setDateToInput] = useState(filters.dateTo);

    useEffect(() => {
        setIsEnabled(initialSetting.is_enabled);
    }, [initialSetting.is_enabled]);

    useEffect(() => {
        setBookingUrl(initialBookingUrl);
    }, [initialBookingUrl]);

    useEffect(() => {
        setSearchInput(filters.search);
    }, [filters.search]);

    useEffect(() => {
        setDateFromInput(filters.dateFrom);
        setDateToInput(filters.dateTo);
    }, [filters.dateFrom, filters.dateTo]);

    const [rescheduleTarget, setRescheduleTarget] =
        useState<OnlineBookingRequestItem | null>(null);
    const [reschedDate, setReschedDate] = useState('');
    const [reschedTime, setReschedTime] = useState('');
    const [reschedNote, setReschedNote] = useState('');
    const [reschedSlots, setReschedSlots] = useState<BookingSlotOption[]>([]);
    const [loadingReschedSlots, setLoadingReschedSlots] = useState(false);

    const [declineTarget, setDeclineTarget] =
        useState<OnlineBookingRequestItem | null>(null);
    const [declineNote, setDeclineNote] = useState('');

    useEffect(() => {
        if (!rescheduleTarget || !reschedDate) {
            return;
        }
        setLoadingReschedSlots(true);
        setReschedTime('');
        void (async () => {
            try {
                const params = new URLSearchParams({
                    date: reschedDate,
                    ignore_request_id: rescheduleTarget.id,
                });
                if (rescheduleTarget.service_id) {
                    params.set('service_id', rescheduleTarget.service_id);
                }
                const response = await fetch(
                    `${workspaceSlotsRoute.url()}?${params.toString()}`,
                    {
                        headers: { Accept: 'application/json' },
                        credentials: 'same-origin',
                    },
                );
                if (!response.ok) {
                    setReschedSlots([]);
                    return;
                }
                const data = (await response.json()) as {
                    slots: BookingSlotOption[];
                };
                setReschedSlots(data.slots ?? []);
            } catch {
                setReschedSlots([]);
            } finally {
                setLoadingReschedSlots(false);
            }
        })();
    }, [reschedDate, rescheduleTarget]);

    function buildQuery(
        overrides: Partial<{
            status: string;
            source: string;
            date_preset: string;
            date_from: string;
            date_to: string;
            search: string;
            per_page: number;
            sort: string;
            dir: 'asc' | 'desc';
        }> = {},
    ): Record<string, string | number> {
        const nextStatus = overrides.status ?? filters.status;
        const nextSource = overrides.source ?? filters.source;
        const nextDatePreset = overrides.date_preset ?? filters.datePreset;
        const nextDateFrom = overrides.date_from ?? dateFromInput;
        const nextDateTo = overrides.date_to ?? dateToInput;
        const nextSearch = overrides.search ?? searchInput;
        const nextPerPage = overrides.per_page ?? filters.perPage;
        const nextSort = overrides.sort ?? filters.sort;
        const nextDir = overrides.dir ?? filters.dir;

        const query: Record<string, string | number> = {
            status: nextStatus,
        };
        if (nextSource && nextSource !== 'all') {
            query.source = nextSource;
        }
        if (nextDateFrom) {
            query.date_from = nextDateFrom;
        }
        if (nextDateTo) {
            query.date_to = nextDateTo;
        }
        if (
            !nextDateFrom &&
            !nextDateTo &&
            nextDatePreset &&
            nextDatePreset !== 'all'
        ) {
            query.date_preset = nextDatePreset;
        }
        if (nextSearch.trim() !== '') {
            query.search = nextSearch.trim();
        }
        if (nextPerPage !== 10) {
            query.per_page = nextPerPage;
        }
        if (nextSort !== 'requested_start_at') {
            query.sort = nextSort;
        }
        if (nextDir !== 'asc') {
            query.dir = nextDir;
        }

        return query;
    }

    function visitWithFilters(
        overrides: Partial<{
            status: string;
            source: string;
            date_preset: string;
            date_from: string;
            date_to: string;
            search: string;
            per_page: number;
            sort: string;
            dir: 'asc' | 'desc';
        }>,
    ) {
        router.get(
            onlineBookingIndex.url({ query: buildQuery(overrides) }),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setIsFetching(true),
                onFinish: () => setIsFetching(false),
            },
        );
    }

    function handlePageChange(url: string | null) {
        if (!url) {
            return;
        }
        router.get(
            url,
            {},
            {
                preserveState: true,
                preserveScroll: true,
                onStart: () => setIsFetching(true),
                onFinish: () => setIsFetching(false),
            },
        );
    }

    function toggleSort(column: string) {
        const nextDir: 'asc' | 'desc' =
            filters.sort === column && filters.dir === 'asc' ? 'desc' : 'asc';
        visitWithFilters({ sort: column, dir: nextDir });
    }

    function renderSortIcon(column: string) {
        if (filters.sort !== column) {
            return (
                <ArrowUpDown
                    aria-hidden="true"
                    className="size-3.5 text-muted-foreground/60"
                />
            );
        }

        return filters.dir === 'asc' ? (
            <ArrowUp aria-hidden="true" className="size-3.5 text-primary" />
        ) : (
            <ArrowDown aria-hidden="true" className="size-3.5 text-primary" />
        );
    }

    function clearFilters() {
        setSearchInput('');
        setDateFromInput('');
        setDateToInput('');
        visitWithFilters({
            search: '',
            source: 'all',
            date_preset: 'all',
            date_from: '',
            date_to: '',
            status: 'all',
        });
    }

    const activeFilterChips: ActiveFilterChip[] = [];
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
    if (filters.source !== 'all') {
        activeFilterChips.push({
            key: 'source',
            label: 'Source',
            value: SOURCE_LABELS[filters.source] ?? filters.source,
            onRemove: () => visitWithFilters({ source: 'all' }),
        });
    }
    if (filters.datePreset !== 'all') {
        activeFilterChips.push({
            key: 'date_preset',
            label: 'Date',
            value: DATE_PRESET_LABELS[filters.datePreset] ?? filters.datePreset,
            onRemove: () => visitWithFilters({ date_preset: 'all' }),
        });
    }
    if (filters.dateFrom !== '') {
        activeFilterChips.push({
            key: 'date_from',
            label: 'From',
            value: filters.dateFrom,
            onRemove: () => {
                setDateFromInput('');
                visitWithFilters({ date_from: '' });
            },
        });
    }
    if (filters.dateTo !== '') {
        activeFilterChips.push({
            key: 'date_to',
            label: 'To',
            value: filters.dateTo,
            onRemove: () => {
                setDateToInput('');
                visitWithFilters({ date_to: '' });
            },
        });
    }

    async function copyLink(text: string, label: string) {
        try {
            await navigator.clipboard.writeText(text);
            toast.success(`${label} copied.`);
        } catch {
            toast.error('Could not copy to clipboard.');
        }
    }

    async function handleConfirm(item: OnlineBookingRequestItem) {
        setBusyId(item.id);
        const result = await postJson<{ message: string }>(
            confirmBookingRoute.url(item.id),
            {},
        );
        setBusyId(null);
        if (!result.ok) {
            const firstErr = Object.values(result.errors)[0]?.[0];
            toast.error(
                firstErr ?? result.message ?? 'Could not confirm booking.',
            );
            return;
        }
        toast.success(result.data?.message ?? 'Booking confirmed.');
        router.reload({
            only: ['requests', 'counts', 'workspaceOrganization'],
        });
    }

    async function handleMarkNoShow(item: OnlineBookingRequestItem) {
        setBusyId(item.id);
        const result = await postJson<{ message: string }>(
            markNoShowBookingRoute.url(item.id),
            {},
        );
        setBusyId(null);
        if (!result.ok) {
            toast.error(result.message ?? 'Could not mark booking as no-show.');
            return;
        }
        toast.success(result.data?.message ?? 'Booking marked as no-show.');
        router.reload({
            only: ['requests', 'counts', 'workspaceOrganization'],
        });
    }

    async function handleMarkCompleted(item: OnlineBookingRequestItem) {
        setBusyId(item.id);
        const result = await postJson<{ message: string }>(
            completeBookingRoute.url(item.id),
            {},
        );
        setBusyId(null);
        if (!result.ok) {
            toast.error(
                result.message ?? 'Could not mark booking as completed.',
            );
            return;
        }
        toast.success(result.data?.message ?? 'Booking marked as completed.');
        router.reload({
            only: ['requests', 'counts', 'workspaceOrganization'],
        });
    }

    async function handleSubmitReschedule() {
        if (!rescheduleTarget || !reschedDate || !reschedTime) {
            return;
        }
        setBusyId(rescheduleTarget.id);
        const result = await postJson<{ message: string }>(
            rescheduleBookingRoute.url(rescheduleTarget.id),
            {
                date: reschedDate,
                time: reschedTime,
                staff_note: reschedNote.trim() || null,
            },
        );
        setBusyId(null);
        if (!result.ok) {
            const firstErr = Object.values(result.errors)[0]?.[0];
            toast.error(
                firstErr ?? result.message ?? 'Could not reschedule booking.',
            );
            return;
        }
        toast.success(result.data?.message ?? 'Booking rescheduled.');
        setRescheduleTarget(null);
        router.reload({
            only: ['requests', 'counts', 'workspaceOrganization'],
        });
    }

    async function handleSubmitDecline() {
        if (!declineTarget) {
            return;
        }
        setBusyId(declineTarget.id);
        const result = await postJson<{ message: string }>(
            declineBookingRoute.url(declineTarget.id),
            {
                staff_note: declineNote.trim() || null,
            },
        );
        setBusyId(null);
        if (!result.ok) {
            toast.error(result.message ?? 'Could not decline booking.');
            return;
        }
        toast.success(result.data?.message ?? 'Booking declined.');
        setDeclineTarget(null);
        setDeclineNote('');
        router.reload({
            only: ['requests', 'counts', 'workspaceOrganization'],
        });
    }

    const statusPills = [
        { key: 'pending', label: `Pending (${counts.pending})` },
        { key: 'confirmed', label: `Confirmed (${counts.confirmed})` },
        { key: 'rescheduled', label: `Rescheduled (${counts.rescheduled})` },
        { key: 'past_due', label: `Past due (${counts.past_due})` },
        { key: 'expired', label: `Expired (${counts.expired})` },
        { key: 'declined', label: `Declined (${counts.declined})` },
        { key: 'all', label: `All (${counts.all})` },
    ] as const;

    const rows = requests.data;

    return (
        <>
            <Head title="Online Booking" />

            <div className="space-y-6 p-4 md:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <div className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                                <Globe className="size-4" />
                            </div>
                            <h1 className="text-2xl font-semibold tracking-tight">
                                Online Booking
                            </h1>
                            <Badge
                                variant="outline"
                                className={
                                    isEnabled
                                        ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                        : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                }
                            >
                                {isEnabled ? 'Live' : 'Paused'}
                            </Badge>
                            {draftState.dirty &&
                                draftState.draftEnabled !== isEnabled && (
                                    <Badge
                                        variant="outline"
                                        className="border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                    >
                                        {draftState.draftEnabled
                                            ? 'Unsaved — click Save to go live'
                                            : 'Unsaved — click Save to pause'}
                                    </Badge>
                                )}
                        </div>
                        <p className="text-sm text-muted-foreground">
                            Manage incoming online requests, share your booking
                            link, and configure hours &amp; capacity.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => startTour('online-booking')}
                        >
                            <Compass className="mr-1.5 size-3.5" />
                            Walkthrough
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                                void copyLink(bookingUrl, 'Booking link')
                            }
                        >
                            <Copy className="mr-1.5 size-3.5" />
                            Copy Link
                        </Button>
                        <Button variant="outline" size="sm" asChild>
                            <a
                                href={bookingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                <ExternalLink className="mr-1.5 size-3.5" />
                                Open Storefront
                            </a>
                        </Button>
                    </div>
                </div>

                {canManageSettings && (
                    <BookingSetupChecklist
                        organizationId={organizationId}
                        checklist={setupChecklist}
                        shareVisited={shareVisited}
                        forceExpanded={
                            isOnlineBookingTour &&
                            activeTourStep?.key === 'ob-checklist'
                        }
                        onJumpToStep={handleJumpToStep}
                        onMarkShared={markShareVisited}
                    />
                )}

                <Tabs
                    value={tourForcedTab ?? activeTab}
                    onValueChange={(value) => {
                        const next = value as typeof activeTab;
                        setActiveTab(next);
                        if (next === 'share') {
                            markShareVisited();
                        }
                    }}
                    className="space-y-5"
                >
                    <TabsList>
                        <TabsTrigger value="requests">
                            Requests
                            {counts.pending > 0 && (
                                <span className="ml-1.5 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 tabular-nums dark:text-amber-300">
                                    {counts.pending}
                                </span>
                            )}
                        </TabsTrigger>
                        <TabsTrigger value="share">
                            <Share2 className="mr-1.5 size-3.5" />
                            Share &amp; Embed
                        </TabsTrigger>
                        {canManageSettings && (
                            <TabsTrigger value="settings">
                                <Settings className="mr-1.5 size-3.5" />
                                Settings
                                {draftState.dirty && (
                                    <span
                                        aria-label="Unsaved changes"
                                        className="ml-1.5 size-2 rounded-full bg-amber-500"
                                    />
                                )}
                            </TabsTrigger>
                        )}
                    </TabsList>

                    <TabsContent value="requests" className="mt-0 space-y-4">
                        <div
                            data-tour="ob-status-pills"
                            className="flex flex-wrap gap-2"
                        >
                            {statusPills.map((pill) => (
                                <Button
                                    key={pill.key}
                                    size="sm"
                                    variant={
                                        filters.status === pill.key
                                            ? 'default'
                                            : 'outline'
                                    }
                                    onClick={() =>
                                        visitWithFilters({ status: pill.key })
                                    }
                                    className="tabular-nums"
                                >
                                    {pill.label}
                                </Button>
                            ))}
                        </div>

                        <Card
                            data-tour="ob-requests-table"
                            className="gap-0 overflow-hidden border-border/80 py-0"
                        >
                            <div className="border-b border-border/70 p-3 sm:p-4">
                                <TableFilterBar
                                    searchValue={searchInput}
                                    onSearchChange={setSearchInput}
                                    onDebouncedSearch={(value) =>
                                        visitWithFilters({ search: value })
                                    }
                                    searchPlaceholder="Search ref, client, phone, or service…"
                                    searchAriaLabel="Search online bookings"
                                    isLoading={isFetching}
                                >
                                    <Select
                                        value={filters.source}
                                        onValueChange={(value) =>
                                            visitWithFilters({ source: value })
                                        }
                                    >
                                        <SelectTrigger className="h-9 w-[140px] text-xs">
                                            <SelectValue placeholder="Source" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {SOURCE_OPTIONS.map((option) => (
                                                <SelectItem
                                                    key={option.value}
                                                    value={option.value}
                                                >
                                                    {option.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>

                                    <Select
                                        value={
                                            dateFromInput || dateToInput
                                                ? 'all'
                                                : filters.datePreset
                                        }
                                        onValueChange={(value) => {
                                            setDateFromInput('');
                                            setDateToInput('');
                                            visitWithFilters({
                                                date_preset: value,
                                                date_from: '',
                                                date_to: '',
                                            });
                                        }}
                                    >
                                        <SelectTrigger
                                            aria-label="Date preset filter"
                                            className="h-9 w-[140px] text-xs"
                                        >
                                            <SelectValue placeholder="All dates" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {DATE_PRESET_OPTIONS.map(
                                                (option) => (
                                                    <SelectItem
                                                        key={option.value}
                                                        value={option.value}
                                                    >
                                                        {option.label}
                                                    </SelectItem>
                                                ),
                                            )}
                                        </SelectContent>
                                    </Select>

                                    <Input
                                        id="online-booking-date-from"
                                        type="date"
                                        aria-label="From booking date"
                                        value={dateFromInput}
                                        onChange={(event) => {
                                            const next = event.target.value;
                                            setDateFromInput(next);
                                            visitWithFilters({
                                                date_preset: 'all',
                                                date_from: next,
                                            });
                                        }}
                                        className="h-9 min-w-[136px] text-xs sm:w-[148px] dark:[color-scheme:dark]"
                                    />

                                    <Input
                                        id="online-booking-date-to"
                                        type="date"
                                        aria-label="To booking date"
                                        value={dateToInput}
                                        onChange={(event) => {
                                            const next = event.target.value;
                                            setDateToInput(next);
                                            visitWithFilters({
                                                date_preset: 'all',
                                                date_to: next,
                                            });
                                        }}
                                        className="h-9 min-w-[136px] text-xs sm:w-[148px] dark:[color-scheme:dark]"
                                    />
                                </TableFilterBar>

                                {activeFilterChips.length > 0 && (
                                    <div className="mt-3">
                                        <TableActiveFilters
                                            filters={activeFilterChips}
                                            onClearAll={clearFilters}
                                        />
                                    </div>
                                )}
                            </div>

                            {rows.length === 0 && !showTourSample ? (
                                <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                                    <CalendarDays className="size-8 text-muted-foreground/60" />
                                    <div>
                                        <p className="text-sm font-medium">
                                            No{' '}
                                            {filters.status === 'all'
                                                ? ''
                                                : (
                                                      STATUS_LABELS[
                                                          filters.status
                                                      ] ?? filters.status
                                                  ).toLowerCase()}{' '}
                                            booking requests found
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            {activeFilterChips.length > 0
                                                ? 'Try clearing your search or source filter.'
                                                : 'Share your booking link on Facebook, Instagram, Messenger, or Viber to start receiving requests.'}
                                        </p>
                                    </div>
                                    {activeFilterChips.length > 0 ? (
                                        <Button
                                            size="sm"
                                            variant="secondary"
                                            onClick={clearFilters}
                                        >
                                            Clear filters
                                        </Button>
                                    ) : (
                                        <Button
                                            size="sm"
                                            variant="secondary"
                                            onClick={() =>
                                                void copyLink(
                                                    bookingUrl,
                                                    'Booking link',
                                                )
                                            }
                                        >
                                            <Copy className="mr-1.5 size-3.5" />
                                            Copy Booking Link
                                        </Button>
                                    )}
                                </CardContent>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <thead className="border-b border-border/70 bg-muted/35 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase">
                                            <tr>
                                                <th
                                                    className={`${headPaddingClass} whitespace-nowrap`}
                                                >
                                                    Ref / Source
                                                </th>
                                                <th
                                                    className={`${headPaddingClass} whitespace-nowrap`}
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            toggleSort(
                                                                'client_name',
                                                            )
                                                        }
                                                        className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-foreground"
                                                    >
                                                        Client
                                                        {renderSortIcon(
                                                            'client_name',
                                                        )}
                                                    </button>
                                                </th>
                                                <th
                                                    className={`${headPaddingClass} whitespace-nowrap`}
                                                >
                                                    Service
                                                </th>
                                                <th
                                                    className={`${headPaddingClass} whitespace-nowrap`}
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            toggleSort(
                                                                'requested_start_at',
                                                            )
                                                        }
                                                        className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-foreground"
                                                    >
                                                        Schedule
                                                        {renderSortIcon(
                                                            'requested_start_at',
                                                        )}
                                                    </button>
                                                </th>
                                                <th
                                                    className={`${headPaddingClass} whitespace-nowrap`}
                                                >
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            toggleSort('status')
                                                        }
                                                        className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-foreground"
                                                    >
                                                        Status
                                                        {renderSortIcon(
                                                            'status',
                                                        )}
                                                    </button>
                                                </th>
                                                <th
                                                    className={`${headPaddingClass} text-right whitespace-nowrap`}
                                                >
                                                    Actions
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/60">
                                            {showTourSample && (
                                                <tr className="border-l-2 border-l-primary bg-primary/[0.03] align-middle">
                                                    <td
                                                        className={`${cellPaddingClass} whitespace-nowrap`}
                                                    >
                                                        <div className="flex flex-col gap-1">
                                                            <span className="font-mono text-xs font-medium text-foreground">
                                                                FLX-2612-DEMO
                                                            </span>
                                                            <div className="flex flex-wrap items-center gap-1">
                                                                <Badge
                                                                    variant="outline"
                                                                    className="text-[10px]"
                                                                >
                                                                    Facebook
                                                                </Badge>
                                                                <Badge variant="tagAccent">
                                                                    Tour Sample
                                                                </Badge>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <div className="flex flex-col gap-0.5">
                                                            <span className="text-sm font-medium text-foreground">
                                                                {
                                                                    TOUR_SAMPLE_CLIENT_NAME
                                                                }
                                                            </span>
                                                            <span className="text-xs text-muted-foreground tabular-nums">
                                                                {
                                                                    TOUR_SAMPLE_CLIENT_PHONE
                                                                }
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <span className="text-sm font-medium text-foreground">
                                                            {
                                                                sampleService.title
                                                            }
                                                        </span>
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} whitespace-nowrap tabular-nums`}
                                                    >
                                                        <div className="flex flex-col gap-0.5">
                                                            <span className="text-sm font-medium text-foreground">
                                                                Tomorrow
                                                            </span>
                                                            <span className="text-xs text-muted-foreground">
                                                                10:00 AM – 10:30
                                                                AM
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} whitespace-nowrap`}
                                                    >
                                                        <Badge
                                                            variant="outline"
                                                            className={bookingStatusClass(
                                                                'pending',
                                                            )}
                                                        >
                                                            Pending
                                                        </Badge>
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} text-right whitespace-nowrap`}
                                                    >
                                                        <div className="inline-flex items-center justify-end gap-1.5">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                data-tour="sample-ob-confirm-btn"
                                                                className="bg-emerald-600 text-white hover:bg-emerald-700"
                                                                onClick={
                                                                    notifyTourSampleAction
                                                                }
                                                            >
                                                                <CheckCircle2 className="mr-1 size-3.5" />
                                                                Confirm
                                                            </Button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                            {rows.map((item) => {
                                                const smsHref = buildSmsHref(
                                                    item.client_phone,
                                                    item.replies.active_text,
                                                );
                                                const isBusy =
                                                    busyId === item.id;
                                                const isPastDue = Boolean(
                                                    item.is_past_due,
                                                );
                                                const isExpired =
                                                    item.status === 'expired';
                                                const isApptCompleted =
                                                    item.appointment_status ===
                                                    'completed';
                                                const isApptNoShow =
                                                    item.appointment_status ===
                                                    'no_show';

                                                const isFocusedRef =
                                                    filters.search.trim() !==
                                                        '' &&
                                                    item.reference_code.toLowerCase() ===
                                                        filters.search
                                                            .trim()
                                                            .toLowerCase();

                                                return (
                                                    <tr
                                                        key={item.id}
                                                        className={cn(
                                                            'transition-colors hover:bg-muted/25',
                                                            isFocusedRef &&
                                                                'border-l-2 border-l-emerald-500 bg-emerald-500/[0.06]',
                                                        )}
                                                    >
                                                        {/* Ref / Source */}
                                                        <td
                                                            className={`${cellPaddingClass} align-top whitespace-nowrap`}
                                                        >
                                                            <div className="flex flex-col items-start gap-1">
                                                                <span className="font-mono text-xs font-semibold text-foreground">
                                                                    {
                                                                        item.reference_code
                                                                    }
                                                                </span>
                                                                {item.source_channel && (
                                                                    <Badge
                                                                        variant="outline"
                                                                        className="text-[10px]"
                                                                    >
                                                                        {SOURCE_LABELS[
                                                                            item
                                                                                .source_channel
                                                                        ] ??
                                                                            item.source_channel}
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                        </td>

                                                        {/* Client */}
                                                        <td
                                                            className={`${cellPaddingClass} align-top`}
                                                        >
                                                            <div className="flex min-w-[160px] flex-col gap-0.5">
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="font-medium text-foreground">
                                                                        {
                                                                            item.client_name
                                                                        }
                                                                    </span>
                                                                    {item.client_notes && (
                                                                        <Popover>
                                                                            <PopoverTrigger
                                                                                asChild
                                                                            >
                                                                                <button
                                                                                    type="button"
                                                                                    aria-label={`View note from ${item.client_name}`}
                                                                                    className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                                                                                >
                                                                                    <StickyNote className="size-3.5 text-amber-500" />
                                                                                </button>
                                                                            </PopoverTrigger>
                                                                            <PopoverContent
                                                                                align="start"
                                                                                className="w-64 text-xs"
                                                                            >
                                                                                <p className="mb-1 font-semibold text-foreground">
                                                                                    Client
                                                                                    note
                                                                                </p>
                                                                                <p className="whitespace-pre-wrap text-muted-foreground">
                                                                                    {
                                                                                        item.client_notes
                                                                                    }
                                                                                </p>
                                                                            </PopoverContent>
                                                                        </Popover>
                                                                    )}
                                                                </div>
                                                                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                                                    {
                                                                        item.client_phone
                                                                    }
                                                                </span>
                                                                {item.client_email && (
                                                                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                                                        <Mail className="size-3 shrink-0" />
                                                                        <span className="max-w-[190px] truncate">
                                                                            {
                                                                                item.client_email
                                                                            }
                                                                        </span>
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>

                                                        {/* Service */}
                                                        <td
                                                            className={`${cellPaddingClass} align-top`}
                                                        >
                                                            <div className="flex min-w-[140px] flex-col gap-0.5">
                                                                <span className="font-medium text-foreground">
                                                                    {
                                                                        item.service_name
                                                                    }
                                                                </span>
                                                                <span className="text-xs text-muted-foreground tabular-nums">
                                                                    {
                                                                        item.duration_minutes
                                                                    }{' '}
                                                                    min ·{' '}
                                                                    {formatBookingMoney(
                                                                        item.service_price_minor,
                                                                        currency,
                                                                    )}
                                                                </span>
                                                            </div>
                                                        </td>

                                                        {/* Schedule (conflicts live strictly here) */}
                                                        <td
                                                            className={`${cellPaddingClass} align-top whitespace-nowrap`}
                                                        >
                                                            <div className="flex flex-col items-start gap-1">
                                                                <span className="text-xs font-medium text-foreground">
                                                                    {
                                                                        item.date_label
                                                                    }
                                                                </span>
                                                                <span className="text-xs text-muted-foreground tabular-nums">
                                                                    {
                                                                        item.time_label
                                                                    }
                                                                </span>
                                                                <div className="flex flex-wrap gap-1">
                                                                    {item.day_tag && (
                                                                        <Badge
                                                                            variant="secondary"
                                                                            className="text-[10px]"
                                                                        >
                                                                            {
                                                                                item.day_tag
                                                                            }
                                                                        </Badge>
                                                                    )}
                                                                    {item.conflict_type ===
                                                                        'overlap' && (
                                                                        <Tooltip>
                                                                            <TooltipTrigger
                                                                                asChild
                                                                            >
                                                                                <Badge
                                                                                    variant="outline"
                                                                                    tabIndex={
                                                                                        0
                                                                                    }
                                                                                    className="gap-1 border-amber-500/40 bg-amber-500/15 text-[10px] text-amber-700 dark:text-amber-300"
                                                                                >
                                                                                    <AlertTriangle className="size-3" />
                                                                                    Overlap
                                                                                </Badge>
                                                                            </TooltipTrigger>
                                                                            <TooltipContent className="max-w-64">
                                                                                {item.conflict_message ??
                                                                                    'Overlaps another booking.'}
                                                                            </TooltipContent>
                                                                        </Tooltip>
                                                                    )}
                                                                    {item.conflict_type ===
                                                                        'buffer' && (
                                                                        <Tooltip>
                                                                            <TooltipTrigger
                                                                                asChild
                                                                            >
                                                                                <Badge
                                                                                    variant="outline"
                                                                                    tabIndex={
                                                                                        0
                                                                                    }
                                                                                    className="gap-1 border-sky-500/35 bg-sky-500/10 text-[10px] text-sky-700 dark:text-sky-300"
                                                                                >
                                                                                    <Info className="size-3" />
                                                                                    Buffer
                                                                                    gap
                                                                                </Badge>
                                                                            </TooltipTrigger>
                                                                            <TooltipContent className="max-w-64">
                                                                                {item.conflict_message ??
                                                                                    'Inside your configured turnaround buffer.'}
                                                                            </TooltipContent>
                                                                        </Tooltip>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </td>

                                                        {/* Status (strictly separate badges — never combined with ·) */}
                                                        <td
                                                            className={`${cellPaddingClass} align-top`}
                                                        >
                                                            <div className="flex flex-wrap items-center gap-1">
                                                                <Badge
                                                                    variant="outline"
                                                                    className={`capitalize ${bookingStatusClass(item.status)}`}
                                                                >
                                                                    {
                                                                        item.status
                                                                    }
                                                                </Badge>
                                                                {isExpired && (
                                                                    <Badge
                                                                        variant="outline"
                                                                        className="border-amber-500/35 bg-amber-500/10 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                                                                    >
                                                                        Needs
                                                                        rescheduling
                                                                    </Badge>
                                                                )}
                                                                {isPastDue && (
                                                                    <Badge
                                                                        variant="outline"
                                                                        className="border-amber-500/40 bg-amber-500/15 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                                                                    >
                                                                        Past due
                                                                    </Badge>
                                                                )}
                                                                {isApptCompleted && (
                                                                    <Badge
                                                                        variant="outline"
                                                                        className="border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-700 dark:text-emerald-300"
                                                                    >
                                                                        Completed
                                                                    </Badge>
                                                                )}
                                                                {isApptNoShow && (
                                                                    <Badge
                                                                        variant="outline"
                                                                        className="border-slate-500/30 bg-slate-500/10 text-[10px] text-slate-600 dark:text-slate-300"
                                                                    >
                                                                        No-Show
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                        </td>

                                                        {/* Actions */}
                                                        <td
                                                            className={`${cellPaddingClass} text-right align-top whitespace-nowrap`}
                                                        >
                                                            <div className="inline-flex items-center justify-end gap-1.5">
                                                                {item.status ===
                                                                    'pending' && (
                                                                    <Button
                                                                        size="sm"
                                                                        disabled={
                                                                            isBusy
                                                                        }
                                                                        onClick={() =>
                                                                            void handleConfirm(
                                                                                item,
                                                                            )
                                                                        }
                                                                        className="bg-emerald-600 text-white hover:bg-emerald-700"
                                                                    >
                                                                        {isBusy ? (
                                                                            <Loader2 className="mr-1 size-3.5 animate-spin" />
                                                                        ) : (
                                                                            <CheckCircle2 className="mr-1 size-3.5" />
                                                                        )}
                                                                        Confirm
                                                                    </Button>
                                                                )}

                                                                {(isExpired ||
                                                                    isPastDue) && (
                                                                    <Button
                                                                        size="sm"
                                                                        variant="outline"
                                                                        disabled={
                                                                            isBusy
                                                                        }
                                                                        onClick={() => {
                                                                            setRescheduleTarget(
                                                                                item,
                                                                            );
                                                                            setReschedDate(
                                                                                item.requested_date,
                                                                            );
                                                                            setReschedNote(
                                                                                '',
                                                                            );
                                                                        }}
                                                                    >
                                                                        <CalendarClock className="mr-1 size-3.5" />
                                                                        Reschedule
                                                                    </Button>
                                                                )}

                                                                <DropdownMenu>
                                                                    <DropdownMenuTrigger
                                                                        asChild
                                                                    >
                                                                        <Button
                                                                            size="icon-sm"
                                                                            variant="ghost"
                                                                            aria-label={`More actions for ${item.reference_code}`}
                                                                            disabled={
                                                                                isBusy
                                                                            }
                                                                        >
                                                                            <MoreHorizontal className="size-4" />
                                                                        </Button>
                                                                    </DropdownMenuTrigger>
                                                                    <DropdownMenuContent
                                                                        align="end"
                                                                        className="w-48"
                                                                    >
                                                                        {!isExpired &&
                                                                            !isPastDue &&
                                                                            (item.status ===
                                                                                'pending' ||
                                                                                item.status ===
                                                                                    'confirmed' ||
                                                                                item.status ===
                                                                                    'rescheduled') && (
                                                                                <DropdownMenuItem
                                                                                    onSelect={() => {
                                                                                        setRescheduleTarget(
                                                                                            item,
                                                                                        );
                                                                                        setReschedDate(
                                                                                            item.requested_date,
                                                                                        );
                                                                                        setReschedNote(
                                                                                            '',
                                                                                        );
                                                                                    }}
                                                                                >
                                                                                    <CalendarClock className="mr-2 size-4" />
                                                                                    Reschedule
                                                                                </DropdownMenuItem>
                                                                            )}

                                                                        {smsHref && (
                                                                            <DropdownMenuItem
                                                                                asChild
                                                                            >
                                                                                <a
                                                                                    href={
                                                                                        smsHref
                                                                                    }
                                                                                >
                                                                                    <MessageSquare className="mr-2 size-4" />
                                                                                    {isExpired
                                                                                        ? 'SMS Follow-Up'
                                                                                        : 'Send SMS'}
                                                                                </a>
                                                                            </DropdownMenuItem>
                                                                        )}

                                                                        <DropdownMenuItem
                                                                            onSelect={() =>
                                                                                void copyLink(
                                                                                    item
                                                                                        .replies
                                                                                        .active_text,
                                                                                    isExpired
                                                                                        ? 'Follow-up reply'
                                                                                        : 'Messenger / Viber reply',
                                                                                )
                                                                            }
                                                                        >
                                                                            <Check className="mr-2 size-4" />
                                                                            {isExpired
                                                                                ? 'Copy Follow-Up Reply'
                                                                                : 'Copy Reply'}
                                                                        </DropdownMenuItem>

                                                                        {isPastDue && (
                                                                            <>
                                                                                <DropdownMenuSeparator />
                                                                                <DropdownMenuItem
                                                                                    onSelect={() =>
                                                                                        void handleMarkCompleted(
                                                                                            item,
                                                                                        )
                                                                                    }
                                                                                >
                                                                                    <CheckCircle2 className="mr-2 size-4 text-emerald-500" />
                                                                                    Mark
                                                                                    Completed
                                                                                </DropdownMenuItem>
                                                                                <DropdownMenuItem
                                                                                    onSelect={() =>
                                                                                        void handleMarkNoShow(
                                                                                            item,
                                                                                        )
                                                                                    }
                                                                                >
                                                                                    <UserX className="mr-2 size-4" />
                                                                                    Mark
                                                                                    No-Show
                                                                                </DropdownMenuItem>
                                                                            </>
                                                                        )}

                                                                        {item.appointment_id && (
                                                                            <DropdownMenuItem
                                                                                asChild
                                                                            >
                                                                                <Link
                                                                                    href={appointmentsIndex(
                                                                                        {
                                                                                            query: {
                                                                                                view: 'day',
                                                                                                date: item.requested_date,
                                                                                            },
                                                                                        },
                                                                                    )}
                                                                                >
                                                                                    <CalendarDays className="mr-2 size-4" />
                                                                                    View
                                                                                    Appointment
                                                                                </Link>
                                                                            </DropdownMenuItem>
                                                                        )}

                                                                        {(item.status ===
                                                                            'pending' ||
                                                                            isExpired) && (
                                                                            <>
                                                                                <DropdownMenuSeparator />
                                                                                <DropdownMenuItem
                                                                                    className="text-destructive focus:text-destructive"
                                                                                    onSelect={() => {
                                                                                        setDeclineTarget(
                                                                                            item,
                                                                                        );
                                                                                        setDeclineNote(
                                                                                            '',
                                                                                        );
                                                                                    }}
                                                                                >
                                                                                    <XCircle className="mr-2 size-4" />
                                                                                    Decline
                                                                                </DropdownMenuItem>
                                                                            </>
                                                                        )}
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
                                currentPage={requests.currentPage}
                                lastPage={requests.lastPage}
                                total={requests.total}
                                from={requests.from}
                                to={requests.to}
                                perPage={requests.perPage}
                                onPerPageChange={(nextPerPage) =>
                                    visitWithFilters({ per_page: nextPerPage })
                                }
                                onPageChange={handlePageChange}
                                prevPageUrl={requests.prevPageUrl}
                                nextPageUrl={requests.nextPageUrl}
                                itemLabel="bookings"
                            />
                        </Card>
                    </TabsContent>

                    <TabsContent value="share" className="mt-0">
                        <BookingShareKit
                            bookingUrl={bookingUrl}
                            organizationName={organizationName}
                            isEnabled={isEnabled}
                            customReplyTemplate={
                                initialSetting.custom_reply_template
                            }
                        />
                    </TabsContent>

                    {canManageSettings && (
                        <TabsContent value="settings" className="mt-0">
                            <BookingSettingsTab
                                initialSetting={initialSetting}
                                initialServices={services}
                                currency={currency}
                                onDraftStatusChange={setDraftState}
                                onSaved={(_slug, nextUrl, nextEnabled) => {
                                    setBookingUrl(nextUrl);
                                    setIsEnabled(nextEnabled);
                                    router.reload({
                                        only: [
                                            'setting',
                                            'bookingUrl',
                                            'services',
                                            'setupChecklist',
                                        ],
                                    });
                                }}
                                onServicesSaved={() => {
                                    router.reload({
                                        only: ['services', 'setupChecklist'],
                                    });
                                }}
                            />
                        </TabsContent>
                    )}
                </Tabs>
            </div>

            <Dialog
                open={rescheduleTarget !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setRescheduleTarget(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Reschedule Booking</DialogTitle>
                        <DialogDescription>
                            Pick a new open slot for{' '}
                            <strong>{rescheduleTarget?.client_name}</strong> (
                            {rescheduleTarget?.service_name}).
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="resched-date">New Date</Label>
                            <Input
                                id="resched-date"
                                type="date"
                                value={reschedDate}
                                onChange={(e) => setReschedDate(e.target.value)}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label>Available Slots</Label>
                            {loadingReschedSlots ? (
                                <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
                                    <Loader2 className="size-3.5 animate-spin" />
                                    Loading open slots...
                                </div>
                            ) : reschedSlots.filter((s) => s.available)
                                  .length === 0 ? (
                                <p className="py-2 text-xs text-muted-foreground">
                                    No open slots on this date.
                                </p>
                            ) : (
                                <div className="grid max-h-40 grid-cols-3 gap-2 overflow-y-auto">
                                    {reschedSlots
                                        .filter((s) => s.available)
                                        .map((slot) => (
                                            <Button
                                                key={slot.start}
                                                type="button"
                                                size="sm"
                                                variant={
                                                    reschedTime === slot.start
                                                        ? 'default'
                                                        : 'outline'
                                                }
                                                className="tabular-nums"
                                                onClick={() =>
                                                    setReschedTime(slot.start)
                                                }
                                            >
                                                {slot.label}
                                            </Button>
                                        ))}
                                </div>
                            )}
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="resched-note">
                                Note for client (optional)
                            </Label>
                            <Textarea
                                id="resched-note"
                                rows={2}
                                value={reschedNote}
                                onChange={(e) => setReschedNote(e.target.value)}
                                placeholder="e.g. Moving you to our afternoon opening..."
                            />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setRescheduleTarget(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            disabled={
                                !reschedTime || busyId === rescheduleTarget?.id
                            }
                            onClick={() => void handleSubmitReschedule()}
                            className="bg-emerald-600 text-white hover:bg-emerald-700"
                        >
                            Save New Slot
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={declineTarget !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setDeclineTarget(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Decline Booking Request</DialogTitle>
                        <DialogDescription>
                            This releases the requested slot for other clients.
                            Include an optional polite note for{' '}
                            <strong>{declineTarget?.client_name}</strong>.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2 py-2">
                        <Label htmlFor="decline-note">Reason (optional)</Label>
                        <Textarea
                            id="decline-note"
                            rows={3}
                            value={declineNote}
                            onChange={(e) => setDeclineNote(e.target.value)}
                            placeholder="e.g. Fully booked that afternoon—please try tomorrow morning."
                        />
                    </div>
                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setDeclineTarget(null)}
                        >
                            Cancel
                        </Button>
                        <Button
                            variant="destructive"
                            disabled={busyId === declineTarget?.id}
                            onClick={() => void handleSubmitDecline()}
                        >
                            Decline Request
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
