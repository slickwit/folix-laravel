import { zodResolver } from '@hookform/resolvers/zod';
import { Head, Link, router, setLayoutProps, useForm } from '@inertiajs/react';
import { useForm as useHookForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
    AlertTriangle,
    Ban,
    Bell,
    Calendar,
    Check,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    ClipboardCheck,
    Clock,
    Info,
    Link2,
    Loader2,
    MoreHorizontal,
    Pencil,
    Phone,
    Play,
    Plus,
    Stethoscope,
    User,
    UserCheck,
    UserPlus,
    UserX,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
    index as appointmentsIndex,
    linkClient as linkAppointmentClient,
    print as printAppointments,
    sendBulkReminders as sendBulkAppointmentReminders,
    store as storeAppointment,
    transition as transitionAppointment,
    update as updateAppointment,
} from '@/actions/App/Http/Controllers/Workspace/AppointmentController';
import {
    search as searchClients,
    show as showClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import {
    BulkClientReminderDialog,
    type BulkReminderItem,
} from '@/components/bulk-client-reminder-dialog';
import { ClientAlertBanner } from '@/components/client-alert-banner';
import {
    ClientCombobox,
    type ClientSearchResult,
} from '@/components/client-combobox';
import { AppointmentDetailSheet } from '@/components/workspace/appointment-detail-sheet';
import { AppointmentOverlapWarning } from '@/components/workspace/appointment-overlap-warning';
import { isModifiedClick } from '@/components/workspace/client-quick-view-sheet';
import {
    LogServiceRecordDialog,
    type LogServiceRecordPrefill,
} from '@/components/workspace/log-service-record-dialog';
import type { WorkspaceRecordSheetTab } from '@/components/workspace/workspace-record-sheet';
import { isInteractiveRowClick } from '@/lib/row-click';
import { isTourSampleId } from '@/lib/workflow-sample-data';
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
import { Checkbox } from '@/components/ui/checkbox';
import {
    formatPhPhoneDisplay,
    formatPhPhoneInput,
    normalizePhPhoneSearch,
} from '@/lib/format-phone';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { EmptyState } from '@/components/workspace/empty-state';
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
import { applyInertiaFormErrors } from '@/lib/inertia-form-errors';
import { cn } from '@/lib/utils';
import type { ProviderOption, ServiceCatalogItem } from '@/types';

type AppointmentStatus =
    | 'scheduled'
    | 'checked_in'
    | 'in_progress'
    | 'completed'
    | 'cancelled'
    | 'no_show';

type AppointmentItem = {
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
    scheduledStartAt: string;
    scheduledEndAt: string;
    dateLocal: string;
    dayLabel: string;
    fullDateLabel: string;
    startTimeLocal: string;
    endTimeLocal: string;
    startInputLocal: string;
    endInputLocal: string;
    bookingType: 'scheduled' | 'walk_in';
    status: AppointmentStatus;
    isPastDue: boolean;
    isPastDate: boolean;
    isOlderRecord: boolean;
    notes: string | null;
    lastRemindedAt?: string | null;
    reminderMessages?: {
        reminder: { subject: string; body: string };
        no_show: { subject: string; body: string };
        cancelled: { subject: string; body: string };
    };
    canLogService: boolean;
};

type RecentCheckInOption = {
    id: string;
    displayName: string;
    phone: string | null;
    formName: string;
    versionNumber: number | null;
    submittedAtLocal: string;
};

type BookingPrefill = {
    clientId: string;
    clientName: string;
    clientPhone: string;
    serviceCatalogItemId: string;
    assignedUserId: string;
    title: string;
    notes: string;
    suggestedDate: string;
};

type AppointmentsIndexProps = {
    filters: {
        view: 'day' | 'tomorrow' | 'week' | 'all' | 'all_time';
        date: string;
        status: string;
        booking_type: string;
        provider: string;
        search: string;
    };
    providers: ProviderOption[];
    navigation: {
        periodLabel: string;
        prevDate: string;
        nextDate: string;
        todayDate: string;
    };
    timezone: string;
    currency: string;
    defaultStartAtLocal: string;
    appointments: AppointmentItem[];
    catalogItems: ServiceCatalogItem[];
    recentUnlinkedCheckIns: RecentCheckInOption[];
    bookingPrefill?: BookingPrefill | null;
    reconciliation: {
        missedGraceMinutes: number;
        pastDueCount: number;
        isPastPeriod: boolean;
        pastPeriodKind: 'day' | 'week' | null;
        pastPeriodLabel: string | null;
        selectedDateOpenCount: number;
        selectedDateTotalCount: number;
    };
};

const STATUS_META: Record<
    AppointmentStatus,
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

function addMinutesToLocalDatetime(
    localValue: string,
    minutes: number,
): string {
    if (!localValue) {
        return '';
    }

    const parsed = new Date(localValue);
    if (Number.isNaN(parsed.getTime())) {
        return '';
    }

    const end = new Date(parsed.getTime() + minutes * 60_000);
    const pad = (n: number) => String(n).padStart(2, '0');

    return `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}`;
}

function getOrgLocalDatetimeString(timezone: string, offsetMs = 0): string {
    const target = new Date(Date.now() + offsetMs);
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(target);

    const get = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((part) => part.type === type)?.value ?? '00';
    const hour = get('hour') === '24' ? '00' : get('hour');

    return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

function isLocalDatetimeInPast(
    localValue: string,
    timezone: string,
    graceMinutes = 15,
): boolean {
    if (!localValue || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(localValue)) {
        return false;
    }

    try {
        const cutoff = getOrgLocalDatetimeString(
            timezone,
            -graceMinutes * 60_000,
        );

        return localValue.slice(0, 16) < cutoff;
    } catch {
        return false;
    }
}

export default function AppointmentsIndex({
    filters,
    providers,
    navigation,
    timezone,
    currency,
    defaultStartAtLocal,
    appointments,
    catalogItems,
    recentUnlinkedCheckIns,
    bookingPrefill = null,
    reconciliation,
}: AppointmentsIndexProps) {
    const { organization, labels } = useWorkspaceOrganization();
    const providerLabel = labels.provider ?? 'Provider';
    const [searchInput, setSearchInput] = useState(filters.search);
    const [statusInput, setStatusInput] = useState(filters.status);
    const [bookingTypeInput, setBookingTypeInput] = useState(
        filters.booking_type,
    );
    const [providerInput, setProviderInput] = useState(
        filters.provider || 'all',
    );

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<AppointmentItem | null>(
        null,
    );
    const [transitioningId, setTransitioningId] = useState<string | null>(null);
    const [messageTarget, setMessageTarget] = useState<{
        item: AppointmentItem;
        kind: 'reminder' | 'no_show' | 'cancelled';
        alreadyRemindedLabel: string | null;
    } | null>(null);
    const [sendingReminder, setSendingReminder] = useState(false);
    const [bulkReminderOpen, setBulkReminderOpen] = useState(false);
    const [bulkReminderItems, setBulkReminderItems] = useState<
        BulkReminderItem[]
    >([]);
    const [bulkEmailSubmitting, setBulkEmailSubmitting] = useState(false);
    const [detailAppointment, setDetailAppointment] =
        useState<AppointmentItem | null>(null);
    const [detailInitialTab, setDetailInitialTab] =
        useState<WorkspaceRecordSheetTab>('details');
    const [logServiceTarget, setLogServiceTarget] = useState<{
        client: { id: string; displayName: string; phone?: string | null };
        prefill: LogServiceRecordPrefill;
    } | null>(null);

    const openAppointmentDetail = (
        item: AppointmentItem,
        tab: WorkspaceRecordSheetTab = 'details',
    ) => {
        setDetailInitialTab(tab);
        setDetailAppointment(item);
    };

    const openBulkReminderDialog = () => {
        const nowMs = new Date().getTime();
        const activeStatuses: AppointmentStatus[] = [
            'scheduled',
            'checked_in',
            'in_progress',
        ];
        const statusVariants: Record<
            AppointmentStatus,
            'danger' | 'warning' | 'info' | 'success' | 'secondary'
        > = {
            scheduled: 'info',
            checked_in: 'warning',
            in_progress: 'info',
            completed: 'success',
            cancelled: 'secondary',
            no_show: 'danger',
        };
        const statusLabels: Record<AppointmentStatus, string> = {
            scheduled: 'Scheduled',
            checked_in: 'Checked In',
            in_progress: 'In Progress',
            completed: 'Completed',
            cancelled: 'Cancelled',
            no_show: 'No-Show',
        };
        const selected = appointments.filter((item) =>
            selectedIds.includes(item.id),
        );
        const mapped: BulkReminderItem[] = selected.map((item) => {
            const remindedMs = item.lastRemindedAt
                ? nowMs - new Date(item.lastRemindedAt).getTime()
                : -1;
            const recentlyReminded =
                remindedMs >= 0 && remindedMs <= 24 * 60 * 60 * 1000;
            const eligible = activeStatuses.includes(item.status);
            return {
                id: item.id,
                clientName: item.clientName,
                clientEmail: item.clientEmail ?? null,
                clientPhone: item.clientPhone ?? null,
                subtitle: `${item.title} · ${item.dateLocal} ${item.startTimeLocal}`,
                statusLabel: statusLabels[item.status],
                statusVariant: statusVariants[item.status],
                eligible,
                recentlyReminded,
                lastRemindedLabel: recentlyReminded ? 'within 24h' : null,
                defaultSubject: item.reminderMessages?.reminder.subject ?? '',
                defaultMessage: item.reminderMessages?.reminder.body ?? '',
            };
        });
        setBulkReminderItems(mapped);
        setBulkReminderOpen(true);
    };

    const openMessageDialog = (
        item: AppointmentItem,
        kind: 'reminder' | 'no_show' | 'cancelled',
    ) => {
        let alreadyRemindedLabel: string | null = null;
        if (item.lastRemindedAt) {
            const diffMs = Date.now() - new Date(item.lastRemindedAt).getTime();
            if (
                !Number.isNaN(diffMs) &&
                diffMs >= 0 &&
                diffMs <= 24 * 60 * 60 * 1000
            ) {
                const diffMinutes = Math.max(1, Math.floor(diffMs / 60000));
                alreadyRemindedLabel =
                    diffMinutes < 60
                        ? `${diffMinutes}m ago`
                        : `${Math.floor(diffMinutes / 60)}h ago`;
            }
        }

        setMessageTarget({ item, kind, alreadyRemindedLabel });
    };
    const [confirmCancelItem, setConfirmCancelItem] =
        useState<AppointmentItem | null>(null);
    const [confirmPastCheckInItem, setConfirmPastCheckInItem] =
        useState<AppointmentItem | null>(null);
    const [confirmOlderCompleteItem, setConfirmOlderCompleteItem] =
        useState<AppointmentItem | null>(null);
    const [dismissedNeedsUpdateCount, setDismissedNeedsUpdateCount] = useState<
        number | null
    >(null);
    const [linkingItem, setLinkingItem] = useState<AppointmentItem | null>(
        null,
    );
    const [selectedClientLabel, setSelectedClientLabel] = useState('');
    const [linkClientLabel, setLinkClientLabel] = useState('');
    const [matchedExistingClient, setMatchedExistingClient] = useState<{
        client: ClientSearchResult;
        reason: 'phone' | 'name';
    } | null>(null);
    const [searchingExistingMatch, setSearchingExistingMatch] = useState(false);
    const userTouchedLinkClientRef = useRef(false);

    const linkForm = useForm({
        mode: 'existing' as 'existing' | 'create' | 'check_in',
        client_id: '',
        intake_submission_id: '',
        display_name: '',
        phone: '',
        email: '',
    });

    const [isSavingAppointment, setIsSavingAppointment] = useState(false);

    const appointmentSchema = z
        .object({
            client_id: z.string(),
            service_catalog_item_id: z.string(),
            assigned_user_id: z.string(),
            client_name: z.string(),
            client_phone: z.string(),
            title: z.string(),
            scheduled_start_at: z.string().min(1, 'Start time is required.'),
            scheduled_end_at: z.string().min(1, 'End time is required.'),
            booking_type: z.enum(['scheduled', 'walk_in']),
            notes: z.string(),
        })
        .superRefine((values, ctx) => {
            if (!values.client_id && values.client_name.trim() === '') {
                ctx.addIssue({
                    code: 'custom',
                    path: ['client_name'],
                    message: 'Name is required for walk-in appointments.',
                });
            }

            if (!values.service_catalog_item_id && values.title.trim() === '') {
                ctx.addIssue({
                    code: 'custom',
                    path: ['title'],
                    message: 'Service title is required.',
                });
            }

            if (
                values.scheduled_start_at &&
                values.scheduled_end_at &&
                values.scheduled_end_at < values.scheduled_start_at
            ) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['scheduled_end_at'],
                    message: 'End time must be after start time.',
                });
            }
        });

    type AppointmentFormValues = z.infer<typeof appointmentSchema>;

    const appointmentForm = useHookForm<AppointmentFormValues>({
        resolver: zodResolver(appointmentSchema),
        defaultValues: {
            client_id: '',
            service_catalog_item_id: '',
            assigned_user_id: '',
            client_name: '',
            client_phone: '',
            title: '',
            scheduled_start_at: defaultStartAtLocal,
            scheduled_end_at: addMinutesToLocalDatetime(
                defaultStartAtLocal,
                30,
            ),
            booking_type: 'scheduled',
            notes: '',
        },
    });

    const watchedApptClientId = useWatch({
        control: appointmentForm.control,
        name: 'client_id',
    });
    const watchedApptStartAt = useWatch({
        control: appointmentForm.control,
        name: 'scheduled_start_at',
    });
    const watchedApptEndAt = useWatch({
        control: appointmentForm.control,
        name: 'scheduled_end_at',
    });
    const watchedApptCatalogId = useWatch({
        control: appointmentForm.control,
        name: 'service_catalog_item_id',
    });

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Appointments',
                    href: appointmentsIndex(),
                },
            ],
        });
    }, []);

    useEffect(() => {
        setSearchInput(filters.search);
        setStatusInput(filters.status);
        setBookingTypeInput(filters.booking_type);
        setProviderInput(filters.provider || 'all');
    }, [
        filters.search,
        filters.status,
        filters.booking_type,
        filters.provider,
    ]);

    const buildQuery = (overrides: Record<string, string | undefined> = {}) => {
        const query: Record<string, string> = {};
        const nextView = overrides.view ?? filters.view;
        const nextDate = overrides.date ?? filters.date;
        const nextStatus = overrides.status ?? statusInput;
        const nextBookingType = overrides.booking_type ?? bookingTypeInput;
        const nextProvider = overrides.provider ?? providerInput;
        const nextSearch = overrides.search ?? searchInput;

        if (nextView && nextView !== 'day') {
            query.view = nextView;
        }
        if (nextDate) {
            query.date = nextDate;
        }
        if (nextStatus && nextStatus !== 'all') {
            query.status = nextStatus;
        }
        if (nextBookingType && nextBookingType !== 'all') {
            query.booking_type = nextBookingType;
        }
        if (nextProvider && nextProvider !== 'all') {
            query.provider = nextProvider;
        }
        if (nextSearch.trim() !== '') {
            query.search = nextSearch.trim();
        }

        return query;
    };

    const [isFetching, setIsFetching] = useState(false);
    const { cellPaddingClass, headPaddingClass } = useTableDensity();
    const appointmentIds = appointments.map((a) => a.id);
    const {
        selectedIds,
        allSelected,
        someSelected,
        isSelected,
        toggleRow,
        toggleAll,
        clearSelection,
    } = useTableSelection(appointmentIds);

    const visitWithFilters = (overrides?: {
        status?: string;
        booking_type?: string;
        provider?: string;
        search?: string;
    }) => {
        router.get(
            appointmentsIndex.url({ query: buildQuery(overrides) }),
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
        setStatusInput('all');
        setBookingTypeInput('all');
        setProviderInput('all');
        router.get(
            appointmentsIndex.url({
                query: {
                    ...(filters.view !== 'day' ? { view: filters.view } : {}),
                    date: filters.date,
                },
            }),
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
    if (filters.status !== 'all') {
        activeFilterChips.push({
            key: 'status',
            label: 'Status',
            value:
                filters.status === 'past_due'
                    ? 'Past due'
                    : (STATUS_META[filters.status as AppointmentStatus]
                          ?.label ?? filters.status),
            onRemove: () => {
                setStatusInput('all');
                visitWithFilters({ status: 'all' });
            },
        });
    }
    if (filters.booking_type !== 'all') {
        activeFilterChips.push({
            key: 'booking_type',
            label: 'Type',
            value: filters.booking_type === 'walk_in' ? 'Walk-In' : 'Scheduled',
            onRemove: () => {
                setBookingTypeInput('all');
                visitWithFilters({ booking_type: 'all' });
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

    const tourActive = useWorkflowTourStore((state) => state.tourActive);
    const activeTourId = useWorkflowTourStore((state) => state.activeTourId);
    const tourStepIndex = useWorkflowTourStore((state) => state.tourStepIndex);
    const showTourSample = shouldShowTourSample(tourActive, activeTourId, [
        'receive-client',
    ]);
    const sampleService = getVerticalSampleService(organization?.presetKey);
    const sampleApptStage: 'scheduled' | 'checked_in' | 'in_progress' =
        tourStepIndex >= 5
            ? 'in_progress'
            : tourStepIndex >= 4
              ? 'checked_in'
              : 'scheduled';

    const buildPrintUrl = (ids?: (string | number)[]) =>
        printAppointments.url({
            query: ids
                ? { ids: ids.join(',') }
                : buildQuery({
                      status: filters.status,
                      booking_type: filters.booking_type,
                      search: filters.search,
                  }),
        });

    const openCreate = () => {
        setEditingItem(null);
        appointmentForm.reset({
            client_id: '',
            service_catalog_item_id: '',
            assigned_user_id: '',
            client_name: '',
            client_phone: '',
            title: '',
            scheduled_start_at: defaultStartAtLocal,
            scheduled_end_at: addMinutesToLocalDatetime(
                defaultStartAtLocal,
                30,
            ),
            booking_type: 'scheduled',
            notes: '',
        });
        setSelectedClientLabel('');
        setDialogOpen(true);
    };

    useEffect(() => {
        if (!bookingPrefill) {
            return;
        }

        const startAt = `${bookingPrefill.suggestedDate}T09:00`;
        setEditingItem(null);
        setSelectedClientLabel(
            bookingPrefill.clientId
                ? `${bookingPrefill.clientName}${bookingPrefill.clientPhone ? ` (${bookingPrefill.clientPhone})` : ''}`
                : '',
        );
        appointmentForm.reset({
            client_id: bookingPrefill.clientId,
            service_catalog_item_id: bookingPrefill.serviceCatalogItemId,
            assigned_user_id: bookingPrefill.assignedUserId,
            client_name: bookingPrefill.clientName,
            client_phone: bookingPrefill.clientPhone,
            title: bookingPrefill.title,
            scheduled_start_at: startAt,
            scheduled_end_at: addMinutesToLocalDatetime(startAt, 30),
            booking_type: 'scheduled',
            notes: bookingPrefill.notes,
        });
        setDialogOpen(true);

        const cleanUrl = new URL(window.location.href);
        [
            'book',
            'client_id',
            'service_id',
            'assigned_user_id',
            'date',
            'notes',
        ].forEach((param) => cleanUrl.searchParams.delete(param));
        window.history.replaceState(
            window.history.state,
            '',
            `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`,
        );
    }, [bookingPrefill, appointmentForm]);

    const openEdit = (item: AppointmentItem) => {
        setEditingItem(item);
        setSelectedClientLabel(
            item.clientId
                ? `${item.clientName}${item.clientPhone ? ` (${item.clientPhone})` : ''}`
                : '',
        );
        appointmentForm.reset({
            client_id: item.clientId ?? '',
            service_catalog_item_id: item.serviceCatalogItemId ?? '',
            assigned_user_id: item.assignedUserId ?? '',
            client_name: item.clientName,
            client_phone: item.clientPhone ?? '',
            title: item.title,
            scheduled_start_at: item.startInputLocal,
            scheduled_end_at: item.endInputLocal,
            booking_type: item.bookingType,
            notes: item.notes ?? '',
        });
        setDialogOpen(true);
    };

    const handleAppointmentSubmit = (values: AppointmentFormValues) => {
        setIsSavingAppointment(true);

        const options = {
            preserveScroll: true,
            onSuccess: () => setDialogOpen(false),
            onError: (errors: Record<string, string>) => {
                applyInertiaFormErrors(errors, appointmentForm.setError);
            },
            onFinish: () => setIsSavingAppointment(false),
        };

        if (editingItem) {
            router.patch(
                updateAppointment.url(editingItem.id),
                values,
                options,
            );
            return;
        }

        router.post(storeAppointment.url(), values, options);
    };

    const isCloseCheckInMatch = (
        appointment: AppointmentItem | null,
        checkIn: RecentCheckInOption,
    ): boolean => {
        if (!appointment) {
            return false;
        }

        const apptDigits = (appointment.clientPhone ?? '').replace(/\D+/g, '');
        const subDigits = (checkIn.phone ?? '').replace(/\D+/g, '');
        if (
            apptDigits.length >= 7 &&
            subDigits.length >= 7 &&
            apptDigits.slice(-7) === subDigits.slice(-7)
        ) {
            return true;
        }

        const apptName = appointment.clientName.trim().toLowerCase();
        const subName = checkIn.displayName.trim().toLowerCase();

        return (
            apptName.length >= 3 &&
            subName.length >= 3 &&
            (apptName.includes(subName) || subName.includes(apptName))
        );
    };

    const openLinkDialog = (item: AppointmentItem) => {
        linkForm.clearErrors();
        userTouchedLinkClientRef.current = false;
        setLinkClientLabel('');
        setMatchedExistingClient(null);
        const matchedCheckIn = recentUnlinkedCheckIns.find((checkIn) =>
            isCloseCheckInMatch(item, checkIn),
        );

        linkForm.setData({
            mode: matchedCheckIn ? 'check_in' : 'existing',
            client_id: '',
            intake_submission_id: matchedCheckIn?.id ?? '',
            display_name: item.clientName,
            phone: item.clientPhone ?? '',
            email: '',
        });
        setLinkingItem(item);
    };

    useEffect(() => {
        if (!linkingItem) {
            setMatchedExistingClient(null);
            setSearchingExistingMatch(false);
            return;
        }

        const controller = new AbortController();
        const apptDigits = (linkingItem.clientPhone ?? '').replace(/\D+/g, '');
        const apptName = linkingItem.clientName.trim().toLowerCase();

        const fetchCandidates = async (
            q: string,
        ): Promise<ClientSearchResult[]> => {
            const response = await fetch(searchClients.url({ query: { q } }), {
                headers: { Accept: 'application/json' },
                signal: controller.signal,
            });
            if (!response.ok) {
                return [];
            }
            const json = (await response.json()) as {
                clients?: ClientSearchResult[];
            };
            return json.clients ?? [];
        };

        const runLookup = async () => {
            setSearchingExistingMatch(true);
            try {
                let found: {
                    client: ClientSearchResult;
                    reason: 'phone' | 'name';
                } | null = null;

                if (apptDigits.length >= 7) {
                    const phoneQuery = normalizePhPhoneSearch(
                        linkingItem.clientPhone ?? '',
                    );
                    if (phoneQuery !== '') {
                        const phoneCandidates =
                            await fetchCandidates(phoneQuery);
                        const match = phoneCandidates.find((candidate) => {
                            const cDigits = (candidate.phone ?? '').replace(
                                /\D+/g,
                                '',
                            );
                            return (
                                cDigits.length >= 7 &&
                                cDigits.slice(-7) === apptDigits.slice(-7)
                            );
                        });
                        if (match) {
                            found = { client: match, reason: 'phone' };
                        }
                    }
                }

                if (!found && apptName.length >= 2) {
                    const nameCandidates = await fetchCandidates(
                        linkingItem.clientName.trim(),
                    );
                    const exactMatch = nameCandidates.find(
                        (candidate) =>
                            candidate.displayName.trim().toLowerCase() ===
                            apptName,
                    );
                    const partialMatch =
                        !exactMatch && apptName.length >= 3
                            ? nameCandidates.find((candidate) => {
                                  const cName = candidate.displayName
                                      .trim()
                                      .toLowerCase();
                                  return (
                                      cName.length >= 3 &&
                                      (cName.includes(apptName) ||
                                          apptName.includes(cName))
                                  );
                              })
                            : undefined;
                    const best = exactMatch ?? partialMatch;
                    if (best) {
                        found = { client: best, reason: 'name' };
                    }
                }

                if (controller.signal.aborted) {
                    return;
                }

                setMatchedExistingClient(found);

                if (found && !userTouchedLinkClientRef.current) {
                    setLinkClientLabel(
                        `${found.client.displayName}${found.client.phone ? ` (${formatPhPhoneDisplay(found.client.phone)})` : ''}`,
                    );
                    linkForm.setData('client_id', found.client.id);
                }
            } catch {
                // Ignore aborted requests
            } finally {
                if (!controller.signal.aborted) {
                    setSearchingExistingMatch(false);
                }
            }
        };

        void runLookup();

        return () => controller.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [linkingItem]);

    const handleLinkSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!linkingItem) {
            return;
        }

        linkForm.post(linkAppointmentClient.url(linkingItem.id), {
            preserveScroll: true,
            onSuccess: () => setLinkingItem(null),
        });
    };

    const handleTransition = (
        appointmentId: string,
        nextStatus: AppointmentStatus,
    ) => {
        const currentItem =
            appointments.find((item) => item.id === appointmentId) ?? null;
        setTransitioningId(appointmentId);
        router.post(
            transitionAppointment.url(appointmentId),
            { status: nextStatus },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setConfirmCancelItem(null);
                    setConfirmPastCheckInItem(null);
                    setConfirmOlderCompleteItem(null);

                    if (
                        currentItem &&
                        (nextStatus === 'no_show' || nextStatus === 'cancelled')
                    ) {
                        const label =
                            nextStatus === 'no_show'
                                ? 'Marked as No-Show'
                                : 'Appointment cancelled';
                        toast(label, {
                            description: `Send a rebook message to ${currentItem.clientName}?`,
                            action: {
                                label: 'Send Rebook Message',
                                onClick: () =>
                                    openMessageDialog(currentItem, nextStatus),
                            },
                        });
                    }
                },
                onFinish: () => setTransitioningId(null),
            },
        );
    };

    const requestComplete = (item: AppointmentItem) => {
        if (item.isOlderRecord) {
            setConfirmOlderCompleteItem(item);
            return;
        }
        handleTransition(item.id, 'completed');
    };

    const requestPastCheckIn = (item: AppointmentItem) => {
        if (item.isPastDate) {
            setConfirmPastCheckInItem(item);
            return;
        }
        handleTransition(item.id, 'checked_in');
    };

    const isNeedsUpdateDismissed =
        dismissedNeedsUpdateCount !== null &&
        reconciliation.pastDueCount <= dismissedNeedsUpdateCount;
    const showNeedsUpdateStrip =
        reconciliation.pastDueCount > 0 &&
        !isNeedsUpdateDismissed &&
        filters.status !== 'past_due' &&
        !(
            reconciliation.isPastPeriod &&
            reconciliation.selectedDateOpenCount > 0
        );
    const showPastDueActiveStrip = filters.status === 'past_due';
    const showPastPeriodOpenBanner =
        reconciliation.isPastPeriod && reconciliation.selectedDateOpenCount > 0;
    const showPastPeriodCleanBanner =
        reconciliation.isPastPeriod &&
        reconciliation.selectedDateOpenCount === 0 &&
        reconciliation.selectedDateTotalCount > 0;
    const showPastPeriodEmptyState =
        reconciliation.isPastPeriod &&
        reconciliation.selectedDateTotalCount === 0;
    const pastPeriodPrefix =
        reconciliation.pastPeriodKind === 'week'
            ? `Viewing past dates (${reconciliation.pastPeriodLabel})`
            : `Viewing ${reconciliation.pastPeriodLabel} (past date)`;

    const navigateToToday = () => {
        setStatusInput('all');
        router.get(
            appointmentsIndex.url({
                query: { date: navigation.todayDate },
            }),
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

    const navigateToPastDue = () => {
        setStatusInput('past_due');
        router.get(
            appointmentsIndex.url({
                query: { view: 'all_time', status: 'past_due' },
            }),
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

    const messageWarnings: ClientMessageWarning[] =
        messageTarget?.alreadyRemindedLabel
            ? [
                  {
                      key: 'already-reminded',
                      variant: 'warning',
                      message: `Already reminded ${messageTarget.alreadyRemindedLabel}. You can still send another message if needed.`,
                  },
              ]
            : [];

    return (
        <>
            <Head title="Appointments" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                {/* Header */}
                <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                    <div className="min-w-0">
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            Appointments
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            {navigation.periodLabel} ({timezone})
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
                        <div className="inline-flex flex-wrap items-center rounded-lg border border-border bg-card p-1">
                            {(
                                [
                                    ['day', 'Day'],
                                    ['tomorrow', 'Tomorrow'],
                                    ['week', 'Week'],
                                    ['all', 'From Today'],
                                    ['all_time', 'All Time'],
                                ] as const
                            ).map(([viewKey, viewLabel]) => {
                                const isActive = filters.view === viewKey;

                                return (
                                    <Link
                                        key={viewKey}
                                        href={appointmentsIndex.url({
                                            query: buildQuery({
                                                view: viewKey,
                                            }),
                                        })}
                                        preserveScroll
                                        className={cn(
                                            'rounded-md px-3 py-1 text-xs font-medium transition-colors',
                                            isActive
                                                ? 'bg-primary text-primary-foreground shadow-xs'
                                                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                                        )}
                                    >
                                        {viewLabel}
                                    </Link>
                                );
                            })}
                        </div>

                        <Button
                            type="button"
                            data-tour="new-appointment-button"
                            onClick={openCreate}
                        >
                            <Plus aria-hidden="true" />
                            <span>New Appointment</span>
                        </Button>
                    </div>
                </div>

                {/* Date Navigation + Filters */}
                <Card className="py-4">
                    <CardContent className="flex flex-col gap-4 px-4 sm:px-5">
                        {filters.view !== 'all' &&
                            filters.view !== 'all_time' && (
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-1.5">
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="icon-sm"
                                            title="Previous"
                                        >
                                            <Link
                                                href={appointmentsIndex.url({
                                                    query: buildQuery({
                                                        date: navigation.prevDate,
                                                    }),
                                                })}
                                                aria-label="Previous"
                                            >
                                                <ChevronLeft aria-hidden="true" />
                                            </Link>
                                        </Button>

                                        <Button
                                            asChild
                                            variant="outline"
                                            size="sm"
                                        >
                                            <Link
                                                href={appointmentsIndex.url({
                                                    query: buildQuery({
                                                        date: navigation.todayDate,
                                                    }),
                                                })}
                                            >
                                                Today
                                            </Link>
                                        </Button>

                                        <Button
                                            asChild
                                            variant="outline"
                                            size="icon-sm"
                                            title="Next"
                                        >
                                            <Link
                                                href={appointmentsIndex.url({
                                                    query: buildQuery({
                                                        date: navigation.nextDate,
                                                    }),
                                                })}
                                                aria-label="Next"
                                            >
                                                <ChevronRight aria-hidden="true" />
                                            </Link>
                                        </Button>
                                    </div>

                                    <div className="flex w-full items-center gap-2 sm:w-auto">
                                        <Input
                                            type="date"
                                            aria-label="Jump to date"
                                            value={filters.date}
                                            className="h-9 w-full min-w-0 sm:w-40"
                                            onChange={(event) => {
                                                if (!event.target.value) {
                                                    return;
                                                }
                                                router.get(
                                                    appointmentsIndex.url({
                                                        query: buildQuery({
                                                            date: event.target
                                                                .value,
                                                        }),
                                                    }),
                                                    {},
                                                    {
                                                        preserveState: true,
                                                        preserveScroll: true,
                                                        replace: true,
                                                    },
                                                );
                                            }}
                                        />
                                    </div>
                                </div>
                            )}

                        <div className="relative space-y-3 border-t border-dashed pt-4">
                            <TableFilterBar
                                searchValue={searchInput}
                                onSearchChange={setSearchInput}
                                onDebouncedSearch={(value) =>
                                    visitWithFilters({ search: value })
                                }
                                searchPlaceholder={`Search by ${labels.client.toLowerCase()}, phone, or service…`}
                                searchAriaLabel="Search appointments"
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
                                        currentViewIds={appointmentIds}
                                        selectedIds={selectedIds}
                                        buildPrintUrl={buildPrintUrl}
                                    />
                                }
                            >
                                <Select
                                    value={statusInput}
                                    onValueChange={(value) => {
                                        setStatusInput(value);
                                        visitWithFilters({ status: value });
                                    }}
                                >
                                    <SelectTrigger
                                        id="appt-status"
                                        className="h-9 w-[150px]"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            All statuses
                                        </SelectItem>
                                        <SelectItem value="past_due">
                                            Past Due (Needs Update)
                                        </SelectItem>
                                        <SelectItem value="scheduled">
                                            Scheduled
                                        </SelectItem>
                                        <SelectItem value="checked_in">
                                            Checked In
                                        </SelectItem>
                                        <SelectItem value="in_progress">
                                            In Progress
                                        </SelectItem>
                                        <SelectItem value="completed">
                                            Completed
                                        </SelectItem>
                                        <SelectItem value="cancelled">
                                            Cancelled
                                        </SelectItem>
                                        <SelectItem value="no_show">
                                            No-Show
                                        </SelectItem>
                                    </SelectContent>
                                </Select>

                                <Select
                                    value={bookingTypeInput}
                                    onValueChange={(value) => {
                                        setBookingTypeInput(value);
                                        visitWithFilters({
                                            booking_type: value,
                                        });
                                    }}
                                >
                                    <SelectTrigger
                                        id="appt-booking-type"
                                        className="h-9 w-[140px]"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            All types
                                        </SelectItem>
                                        <SelectItem value="scheduled">
                                            Scheduled
                                        </SelectItem>
                                        <SelectItem value="walk_in">
                                            Walk-In
                                        </SelectItem>
                                    </SelectContent>
                                </Select>

                                <Select
                                    value={providerInput}
                                    onValueChange={(value) => {
                                        setProviderInput(value);
                                        visitWithFilters({ provider: value });
                                    }}
                                >
                                    <SelectTrigger
                                        id="appt-provider-filter"
                                        className="h-9 w-auto min-w-[205px]"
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
                                totalResults={appointments.length}
                                onClearAll={clearFilters}
                            />
                        </div>
                    </CardContent>
                </Card>

                {/* Needs Update / Past-Due Review Strip */}
                {showNeedsUpdateStrip && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-sm">
                        <div className="flex min-w-0 items-center gap-2.5 text-amber-900 dark:text-amber-200">
                            <Clock
                                aria-hidden="true"
                                className="size-4 shrink-0 text-amber-600 dark:text-amber-400"
                            />
                            <span>
                                <strong className="font-semibold tabular-nums">
                                    {reconciliation.pastDueCount}
                                </strong>{' '}
                                past{' '}
                                {reconciliation.pastDueCount === 1
                                    ? 'appointment still needs'
                                    : 'appointments still need'}{' '}
                                a status update
                            </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="border-amber-500/40 bg-background/60 text-amber-900 hover:bg-amber-500/15 dark:text-amber-100"
                                onClick={navigateToPastDue}
                            >
                                Review
                            </Button>
                            <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                aria-label="Dismiss past-due reminder"
                                className="text-amber-800/80 hover:bg-amber-500/15 hover:text-amber-950 dark:text-amber-200/80 dark:hover:text-amber-100"
                                onClick={() =>
                                    setDismissedNeedsUpdateCount(
                                        reconciliation.pastDueCount,
                                    )
                                }
                            >
                                <X aria-hidden="true" className="size-4" />
                            </Button>
                        </div>
                    </div>
                )}

                {showPastDueActiveStrip && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-2.5 text-sm">
                        <div className="flex min-w-0 items-center gap-2 text-amber-900 dark:text-amber-200">
                            <Info
                                aria-hidden="true"
                                className="size-4 shrink-0 text-amber-600 dark:text-amber-400"
                            />
                            <span>
                                Showing past-due appointments that still need a
                                status update.
                            </span>
                        </div>
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={navigateToToday}
                        >
                            Clear filter
                        </Button>
                    </div>
                )}

                {/* Contextual Past-Date Filter Banner */}
                {showPastPeriodOpenBanner && (
                    <div className="flex flex-col justify-between gap-3 rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm sm:flex-row sm:items-center">
                        <div className="flex min-w-0 items-start gap-2.5 text-amber-950 dark:text-amber-100">
                            <Clock
                                aria-hidden="true"
                                className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                            />
                            <p className="leading-relaxed">
                                {pastPeriodPrefix} —{' '}
                                <strong className="font-semibold tabular-nums">
                                    {reconciliation.selectedDateOpenCount}
                                </strong>{' '}
                                {reconciliation.selectedDateOpenCount === 1
                                    ? 'appointment is'
                                    : 'appointments are'}{' '}
                                still open. If you forgot to close them out, you
                                can mark them Completed, No-Show, or Cancelled
                                in one click.
                            </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                            {filters.status === 'scheduled' ? (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="border-amber-500/40 bg-background/60"
                                    onClick={() => {
                                        setStatusInput('all');
                                        visitWithFilters({ status: 'all' });
                                    }}
                                >
                                    Show all
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="border-amber-500/40 bg-background/60"
                                    onClick={() => {
                                        setStatusInput('scheduled');
                                        visitWithFilters({
                                            status: 'scheduled',
                                        });
                                    }}
                                >
                                    Show open only
                                </Button>
                            )}
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={navigateToToday}
                            >
                                Back to Today
                            </Button>
                        </div>
                    </div>
                )}

                {showPastPeriodCleanBanner && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-sm">
                        <div className="flex min-w-0 items-center gap-2.5 text-muted-foreground">
                            <CheckCircle2
                                aria-hidden="true"
                                className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                            />
                            <span>
                                {pastPeriodPrefix} — all appointments are
                                already updated.
                            </span>
                        </div>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={navigateToToday}
                        >
                            Back to Today
                        </Button>
                    </div>
                )}

                {/* Schedule Table */}
                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {appointments.length === 0 && !showTourSample ? (
                            <EmptyState
                                icon={Calendar}
                                title={
                                    filters.status === 'past_due'
                                        ? 'No past-due appointments'
                                        : `No appointments for this ${filters.view === 'week' ? 'week' : 'day'}`
                                }
                                description={
                                    showPastPeriodEmptyState
                                        ? `${pastPeriodPrefix} — no appointments were recorded.`
                                        : filters.status === 'past_due'
                                          ? 'Every past appointment has already been closed out.'
                                          : 'Schedule an upcoming visit or log a walk-in to start tracking your daily queue.'
                                }
                                action={
                                    <div className="flex flex-wrap items-center justify-center gap-2">
                                        {(showPastPeriodEmptyState ||
                                            filters.status === 'past_due') && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={navigateToToday}
                                            >
                                                Back to Today
                                            </Button>
                                        )}
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={openCreate}
                                        >
                                            <Plus aria-hidden="true" />
                                            <span>New Appointment</span>
                                        </Button>
                                    </div>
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
                                                    aria-label="Select all appointments on page"
                                                />
                                            </th>
                                            <th className={headPaddingClass}>
                                                Time
                                            </th>
                                            <th className={headPaddingClass}>
                                                {labels.client}
                                            </th>
                                            <th className={headPaddingClass}>
                                                Service
                                            </th>
                                            <th className={headPaddingClass}>
                                                Status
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
                                            <tr className="border-l-2 border-l-primary bg-primary/[0.03] align-middle">
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <Checkbox
                                                        disabled
                                                        aria-label="Sample tour row"
                                                    />
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} whitespace-nowrap tabular-nums`}
                                                >
                                                    <div className="flex flex-col gap-0.5">
                                                        <span className="text-sm font-medium text-foreground">
                                                            10:00 AM
                                                        </span>
                                                        <span className="text-xs text-muted-foreground">
                                                            to 10:45 AM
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
                                                            <Badge variant="tagAccent">
                                                                Tour Sample
                                                            </Badge>
                                                            <Badge variant="tag">
                                                                Walk-In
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
                                                            {providerLabel}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <div className="flex flex-col items-start gap-1">
                                                        <Badge
                                                            variant={
                                                                sampleApptStage ===
                                                                'in_progress'
                                                                    ? 'success'
                                                                    : sampleApptStage ===
                                                                        'checked_in'
                                                                      ? 'info'
                                                                      : 'secondary'
                                                            }
                                                        >
                                                            {sampleApptStage ===
                                                            'in_progress'
                                                                ? 'In Progress'
                                                                : sampleApptStage ===
                                                                    'checked_in'
                                                                  ? 'Checked In'
                                                                  : 'Scheduled'}
                                                        </Badge>
                                                        {sampleApptStage ===
                                                            'checked_in' && (
                                                            <Badge variant="warning">
                                                                No Intake Form
                                                            </Badge>
                                                        )}
                                                    </div>
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} text-right`}
                                                >
                                                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            data-tour="sample-appt-checkin-btn"
                                                            onClick={
                                                                notifyTourSampleAction
                                                            }
                                                        >
                                                            <UserCheck aria-hidden="true" />
                                                            <span>
                                                                Check In
                                                            </span>
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            data-tour="sample-appt-link-btn"
                                                            onClick={
                                                                notifyTourSampleAction
                                                            }
                                                        >
                                                            <Link2 aria-hidden="true" />
                                                            <span>
                                                                Link{' '}
                                                                {labels.client}
                                                            </span>
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="default"
                                                            data-tour="sample-appt-log-service-btn"
                                                            onClick={
                                                                notifyTourSampleAction
                                                            }
                                                        >
                                                            <Stethoscope aria-hidden="true" />
                                                            <span>
                                                                Log Service
                                                            </span>
                                                        </Button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                        {appointments.map((item) => {
                                            const statusMeta =
                                                STATUS_META[item.status];
                                            const isBusy =
                                                transitioningId === item.id;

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
                                                        openAppointmentDetail(
                                                            item,
                                                            'details',
                                                        );
                                                    }}
                                                    className="cursor-pointer align-middle transition-colors hover:bg-muted/35"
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
                                                        className={`${cellPaddingClass} whitespace-nowrap tabular-nums`}
                                                    >
                                                        <div className="flex flex-col gap-0.5">
                                                            <span className="text-sm font-medium text-foreground">
                                                                {filters.view ===
                                                                    'week' ||
                                                                filters.view ===
                                                                    'all' ||
                                                                filters.view ===
                                                                    'all_time'
                                                                    ? item.dayLabel
                                                                    : item.startTimeLocal}
                                                            </span>
                                                            <span className="text-xs text-muted-foreground">
                                                                {filters.view ===
                                                                    'week' ||
                                                                filters.view ===
                                                                    'all' ||
                                                                filters.view ===
                                                                    'all_time'
                                                                    ? `${item.startTimeLocal} – ${item.endTimeLocal}`
                                                                    : `to ${item.endTimeLocal}`}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <div className="flex flex-col gap-1">
                                                            <div className="flex items-center gap-2">
                                                                {item.clientId ? (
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
                                                                                ) &&
                                                                                !isTourSampleId(
                                                                                    item.clientId,
                                                                                )
                                                                            ) {
                                                                                event.preventDefault();
                                                                                openAppointmentDetail(
                                                                                    item,
                                                                                    'client',
                                                                                );
                                                                            }
                                                                        }}
                                                                        className="truncate font-medium text-foreground underline-offset-4 hover:underline"
                                                                    >
                                                                        {
                                                                            item.clientName
                                                                        }
                                                                    </Link>
                                                                ) : (
                                                                    <span className="truncate font-medium text-foreground">
                                                                        {
                                                                            item.clientName
                                                                        }
                                                                    </span>
                                                                )}
                                                                {item.bookingType ===
                                                                    'walk_in' && (
                                                                    <Badge
                                                                        variant="tag"
                                                                        className="shrink-0"
                                                                    >
                                                                        Walk-In
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                            <div className="flex flex-wrap items-center gap-2">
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
                                                                {item.clientImportantAlerts && (
                                                                    <Tooltip>
                                                                        <TooltipTrigger
                                                                            asChild
                                                                        >
                                                                            <Badge
                                                                                variant="tagWarning"
                                                                                tabIndex={
                                                                                    0
                                                                                }
                                                                                className="shrink-0 gap-1"
                                                                            >
                                                                                <AlertTriangle
                                                                                    aria-hidden="true"
                                                                                    className="size-3"
                                                                                />
                                                                                <span>
                                                                                    Alert
                                                                                </span>
                                                                            </Badge>
                                                                        </TooltipTrigger>
                                                                        <TooltipContent className="max-w-64 break-words whitespace-pre-wrap">
                                                                            {
                                                                                item.clientImportantAlerts
                                                                            }
                                                                        </TooltipContent>
                                                                    </Tooltip>
                                                                )}
                                                                {item.clientId &&
                                                                    !item.clientHasSignedIntake && (
                                                                        <Badge
                                                                            variant="tagWarning"
                                                                            className="shrink-0"
                                                                        >
                                                                            No
                                                                            Intake
                                                                            Form
                                                                        </Badge>
                                                                    )}
                                                                {!item.clientId &&
                                                                    (item.status ===
                                                                        'checked_in' ||
                                                                        item.status ===
                                                                            'in_progress') && (
                                                                        <Tooltip>
                                                                            <TooltipTrigger
                                                                                asChild
                                                                            >
                                                                                <Badge
                                                                                    variant="tagWarning"
                                                                                    tabIndex={
                                                                                        0
                                                                                    }
                                                                                    className="shrink-0"
                                                                                >
                                                                                    No
                                                                                    Intake
                                                                                    Form
                                                                                </Badge>
                                                                            </TooltipTrigger>
                                                                            <TooltipContent className="max-w-64">
                                                                                No
                                                                                signed
                                                                                intake
                                                                                form
                                                                                linked
                                                                                yet
                                                                                —
                                                                                use
                                                                                Link{' '}
                                                                                {
                                                                                    labels.client
                                                                                }{' '}
                                                                                to
                                                                                match
                                                                                a
                                                                                submission
                                                                                or
                                                                                hand
                                                                                over
                                                                                the
                                                                                Intake
                                                                                QR.
                                                                            </TooltipContent>
                                                                        </Tooltip>
                                                                    )}
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <div className="flex max-w-[240px] flex-col gap-0.5">
                                                            <span className="truncate font-medium text-foreground">
                                                                {item.title}
                                                            </span>
                                                            {item.assignedUserName && (
                                                                <span className="inline-flex items-center gap-1 truncate text-xs text-muted-foreground">
                                                                    <User
                                                                        aria-hidden="true"
                                                                        className="size-3 shrink-0"
                                                                    />
                                                                    <span className="truncate">
                                                                        {
                                                                            item.assignedUserName
                                                                        }
                                                                    </span>
                                                                </span>
                                                            )}
                                                            {item.notes && (
                                                                <span className="line-clamp-1 text-xs text-muted-foreground/80">
                                                                    {item.notes}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} whitespace-nowrap`}
                                                    >
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <Badge
                                                                variant={
                                                                    statusMeta.variant
                                                                }
                                                            >
                                                                {
                                                                    statusMeta.label
                                                                }
                                                            </Badge>
                                                            {item.isPastDue && (
                                                                <Badge
                                                                    variant="outline"
                                                                    className="border-amber-500/40 bg-amber-500/15 text-[10px] font-medium text-amber-700 dark:text-amber-300"
                                                                >
                                                                    Past due
                                                                </Badge>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                                            {item.status ===
                                                                'scheduled' &&
                                                                item.isPastDate && (
                                                                    <>
                                                                        <Button
                                                                            type="button"
                                                                            size="sm"
                                                                            disabled={
                                                                                isBusy
                                                                            }
                                                                            onClick={() =>
                                                                                requestComplete(
                                                                                    item,
                                                                                )
                                                                            }
                                                                        >
                                                                            <Check aria-hidden="true" />
                                                                            <span>
                                                                                Mark
                                                                                Completed
                                                                            </span>
                                                                        </Button>
                                                                        <Button
                                                                            type="button"
                                                                            size="sm"
                                                                            variant="outline"
                                                                            disabled={
                                                                                isBusy
                                                                            }
                                                                            onClick={() =>
                                                                                handleTransition(
                                                                                    item.id,
                                                                                    'no_show',
                                                                                )
                                                                            }
                                                                        >
                                                                            <UserX aria-hidden="true" />
                                                                            <span>
                                                                                No-Show
                                                                            </span>
                                                                        </Button>
                                                                        <Button
                                                                            type="button"
                                                                            size="sm"
                                                                            variant="outline"
                                                                            disabled={
                                                                                isBusy
                                                                            }
                                                                            onClick={() =>
                                                                                setConfirmCancelItem(
                                                                                    item,
                                                                                )
                                                                            }
                                                                        >
                                                                            <Ban aria-hidden="true" />
                                                                            <span>
                                                                                Cancel
                                                                            </span>
                                                                        </Button>
                                                                        <Button
                                                                            type="button"
                                                                            size="sm"
                                                                            variant="outline"
                                                                            disabled={
                                                                                isBusy
                                                                            }
                                                                            onClick={() =>
                                                                                openEdit(
                                                                                    item,
                                                                                )
                                                                            }
                                                                        >
                                                                            <Pencil aria-hidden="true" />
                                                                            <span>
                                                                                Reschedule
                                                                            </span>
                                                                        </Button>
                                                                    </>
                                                                )}

                                                            {item.status ===
                                                                'scheduled' &&
                                                                !item.isPastDate && (
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        variant="outline"
                                                                        disabled={
                                                                            isBusy
                                                                        }
                                                                        onClick={() =>
                                                                            handleTransition(
                                                                                item.id,
                                                                                'checked_in',
                                                                            )
                                                                        }
                                                                    >
                                                                        <UserCheck aria-hidden="true" />
                                                                        <span>
                                                                            Check
                                                                            In
                                                                        </span>
                                                                    </Button>
                                                                )}

                                                            {item.status ===
                                                                'scheduled' &&
                                                                item.isPastDue &&
                                                                !item.isPastDate && (
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        disabled={
                                                                            isBusy
                                                                        }
                                                                        onClick={() =>
                                                                            requestComplete(
                                                                                item,
                                                                            )
                                                                        }
                                                                    >
                                                                        <Check aria-hidden="true" />
                                                                        <span>
                                                                            Mark
                                                                            Completed
                                                                        </span>
                                                                    </Button>
                                                                )}

                                                            {item.status ===
                                                                'checked_in' && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    disabled={
                                                                        isBusy
                                                                    }
                                                                    onClick={() =>
                                                                        handleTransition(
                                                                            item.id,
                                                                            'in_progress',
                                                                        )
                                                                    }
                                                                >
                                                                    <Play aria-hidden="true" />
                                                                    <span>
                                                                        Start
                                                                    </span>
                                                                </Button>
                                                            )}

                                                            {item.status ===
                                                                'in_progress' && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    disabled={
                                                                        isBusy
                                                                    }
                                                                    onClick={() =>
                                                                        handleTransition(
                                                                            item.id,
                                                                            'completed',
                                                                        )
                                                                    }
                                                                >
                                                                    <Check aria-hidden="true" />
                                                                    <span>
                                                                        Complete
                                                                    </span>
                                                                </Button>
                                                            )}

                                                            {!item.clientId &&
                                                                item.status !==
                                                                    'cancelled' &&
                                                                item.status !==
                                                                    'no_show' && (
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        variant="outline"
                                                                        onClick={() =>
                                                                            openLinkDialog(
                                                                                item,
                                                                            )
                                                                        }
                                                                    >
                                                                        <Link2 aria-hidden="true" />
                                                                        <span>
                                                                            Link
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
                                                                        aria-label={`More actions for ${item.clientName}`}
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
                                                                    {item.status ===
                                                                        'scheduled' &&
                                                                        item.isPastDate && (
                                                                            <DropdownMenuItem
                                                                                disabled={
                                                                                    isBusy
                                                                                }
                                                                                onSelect={() =>
                                                                                    requestPastCheckIn(
                                                                                        item,
                                                                                    )
                                                                                }
                                                                            >
                                                                                <UserCheck
                                                                                    aria-hidden="true"
                                                                                    className="mr-2 size-4"
                                                                                />
                                                                                Check
                                                                                In
                                                                            </DropdownMenuItem>
                                                                        )}
                                                                    {item.status ===
                                                                        'scheduled' && (
                                                                        <DropdownMenuItem
                                                                            disabled={
                                                                                isBusy
                                                                            }
                                                                            onSelect={() =>
                                                                                handleTransition(
                                                                                    item.id,
                                                                                    'in_progress',
                                                                                )
                                                                            }
                                                                        >
                                                                            <Play
                                                                                aria-hidden="true"
                                                                                className="mr-2 size-4"
                                                                            />
                                                                            Start
                                                                            Visit
                                                                        </DropdownMenuItem>
                                                                    )}
                                                                    {item.canLogService &&
                                                                        item.clientId && (
                                                                            <DropdownMenuItem
                                                                                asChild
                                                                            >
                                                                                <Link
                                                                                    href={showClient.url(
                                                                                        item.clientId,
                                                                                        {
                                                                                            query: {
                                                                                                appointment_id:
                                                                                                    item.id,
                                                                                            },
                                                                                        },
                                                                                    )}
                                                                                >
                                                                                    <Stethoscope
                                                                                        aria-hidden="true"
                                                                                        className="mr-2 size-4"
                                                                                    />
                                                                                    Log{' '}
                                                                                    {
                                                                                        labels.serviceRecord
                                                                                    }
                                                                                </Link>
                                                                            </DropdownMenuItem>
                                                                        )}
                                                                    <DropdownMenuItem
                                                                        onSelect={() =>
                                                                            openEdit(
                                                                                item,
                                                                            )
                                                                        }
                                                                    >
                                                                        <Pencil
                                                                            aria-hidden="true"
                                                                            className="mr-2 size-4"
                                                                        />
                                                                        Edit /
                                                                        Reschedule
                                                                    </DropdownMenuItem>
                                                                    {(item.status ===
                                                                        'scheduled' ||
                                                                        item.status ===
                                                                            'checked_in' ||
                                                                        item.status ===
                                                                            'in_progress') && (
                                                                        <DropdownMenuItem
                                                                            onSelect={() =>
                                                                                openMessageDialog(
                                                                                    item,
                                                                                    'reminder',
                                                                                )
                                                                            }
                                                                        >
                                                                            <Bell
                                                                                aria-hidden="true"
                                                                                className="mr-2 size-4"
                                                                            />
                                                                            Send
                                                                            Reminder
                                                                        </DropdownMenuItem>
                                                                    )}
                                                                    {(item.status ===
                                                                        'no_show' ||
                                                                        item.status ===
                                                                            'cancelled') && (
                                                                        <DropdownMenuItem
                                                                            onSelect={() =>
                                                                                openMessageDialog(
                                                                                    item,
                                                                                    item.status as
                                                                                        | 'no_show'
                                                                                        | 'cancelled',
                                                                                )
                                                                            }
                                                                        >
                                                                            <Bell
                                                                                aria-hidden="true"
                                                                                className="mr-2 size-4"
                                                                            />
                                                                            Send
                                                                            Rebook
                                                                            Message
                                                                        </DropdownMenuItem>
                                                                    )}
                                                                    {(item.status ===
                                                                        'scheduled' ||
                                                                        item.status ===
                                                                            'checked_in') && (
                                                                        <>
                                                                            <DropdownMenuSeparator />
                                                                            <DropdownMenuItem
                                                                                disabled={
                                                                                    isBusy
                                                                                }
                                                                                onSelect={() =>
                                                                                    handleTransition(
                                                                                        item.id,
                                                                                        'no_show',
                                                                                    )
                                                                                }
                                                                            >
                                                                                <UserX
                                                                                    aria-hidden="true"
                                                                                    className="mr-2 size-4"
                                                                                />
                                                                                Mark
                                                                                No-Show
                                                                            </DropdownMenuItem>
                                                                            <DropdownMenuItem
                                                                                disabled={
                                                                                    isBusy
                                                                                }
                                                                                className="text-destructive focus:text-destructive"
                                                                                onSelect={() =>
                                                                                    setConfirmCancelItem(
                                                                                        item,
                                                                                    )
                                                                                }
                                                                            >
                                                                                <Ban
                                                                                    aria-hidden="true"
                                                                                    className="mr-2 size-4"
                                                                                />
                                                                                Cancel
                                                                                Appointment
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
                            total={appointments.length}
                            showPagination={false}
                            itemLabel="appointments"
                        />
                    </CardContent>
                </Card>
            </div>

            {/* Create / Edit Appointment Sheet */}
            <Sheet open={dialogOpen} onOpenChange={setDialogOpen}>
                <SheetContent
                    side="right"
                    className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-xl"
                >
                    <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                        <SheetTitle>
                            {editingItem
                                ? 'Edit / Reschedule Appointment'
                                : 'New Appointment'}
                        </SheetTitle>
                        <SheetDescription>
                            Schedule a {labels.client.toLowerCase()} or record a
                            walk-in visit ({timezone}).
                        </SheetDescription>
                    </SheetHeader>

                    <Form {...appointmentForm}>
                        <form
                            onSubmit={appointmentForm.handleSubmit(
                                handleAppointmentSubmit,
                            )}
                            noValidate
                            className="flex min-h-0 flex-1 flex-col overflow-hidden"
                        >
                            <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4">
                                {editingItem?.clientImportantAlerts && (
                                    <ClientAlertBanner
                                        alerts={
                                            editingItem.clientImportantAlerts
                                        }
                                        compact
                                    />
                                )}
                                <div className="flex flex-col gap-3">
                                    <FormField
                                        control={appointmentForm.control}
                                        name="booking_type"
                                        render={({ field }) => (
                                            <FormItem className="gap-1.5">
                                                <FormLabel>
                                                    Booking Type
                                                </FormLabel>
                                                <Select
                                                    value={field.value}
                                                    onValueChange={(value) =>
                                                        field.onChange(
                                                            value === 'walk_in'
                                                                ? 'walk_in'
                                                                : 'scheduled',
                                                        )
                                                    }
                                                >
                                                    <FormControl>
                                                        <SelectTrigger className="h-10 w-full">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                    </FormControl>
                                                    <SelectContent>
                                                        <SelectItem value="scheduled">
                                                            Scheduled
                                                        </SelectItem>
                                                        <SelectItem value="walk_in">
                                                            Walk-In
                                                        </SelectItem>
                                                    </SelectContent>
                                                </Select>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />

                                    <FormField
                                        control={appointmentForm.control}
                                        name="client_id"
                                        render={({ field }) => (
                                            <FormItem className="gap-1.5">
                                                <FormLabel>
                                                    Existing {labels.client}{' '}
                                                    (optional)
                                                </FormLabel>
                                                <FormControl>
                                                    <ClientCombobox
                                                        id="appt-client-select"
                                                        value={field.value}
                                                        selectedLabel={
                                                            selectedClientLabel
                                                        }
                                                        currency={currency}
                                                        emptyOptionLabel={`Walk-in / New ${labels.client}`}
                                                        placeholder={`Search ${labels.client.toLowerCase()}…`}
                                                        onSelect={(chosen) => {
                                                            setSelectedClientLabel(
                                                                chosen
                                                                    ? `${chosen.displayName}${chosen.phone ? ` (${chosen.phone})` : ''}`
                                                                    : '',
                                                            );
                                                            field.onChange(
                                                                chosen?.id ??
                                                                    '',
                                                            );
                                                            appointmentForm.setValue(
                                                                'client_name',
                                                                chosen
                                                                    ? chosen.displayName
                                                                    : '',
                                                            );
                                                            appointmentForm.setValue(
                                                                'client_phone',
                                                                chosen
                                                                    ? (chosen.phone ??
                                                                          '')
                                                                    : '',
                                                            );
                                                        }}
                                                    />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                </div>

                                {!watchedApptClientId && (
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <FormField
                                            control={appointmentForm.control}
                                            name="client_name"
                                            render={({ field }) => (
                                                <FormItem className="gap-1.5">
                                                    <FormLabel>
                                                        {labels.client} Name
                                                        <span
                                                            aria-hidden="true"
                                                            className="text-destructive"
                                                        >
                                                            *
                                                        </span>
                                                    </FormLabel>
                                                    <FormControl>
                                                        <Input
                                                            autoCapitalize="words"
                                                            placeholder="Full name"
                                                            {...field}
                                                        />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />

                                        <FormField
                                            control={appointmentForm.control}
                                            name="client_phone"
                                            render={({ field }) => (
                                                <FormItem className="gap-1.5">
                                                    <FormLabel>
                                                        Phone (optional)
                                                    </FormLabel>
                                                    <FormControl>
                                                        <Input
                                                            placeholder="+63 917 000 0000"
                                                            {...field}
                                                            onChange={(event) =>
                                                                field.onChange(
                                                                    formatPhPhoneInput(
                                                                        event
                                                                            .target
                                                                            .value,
                                                                    ),
                                                                )
                                                            }
                                                        />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                    </div>
                                )}

                                {catalogItems.length > 0 && (
                                    <FormField
                                        control={appointmentForm.control}
                                        name="service_catalog_item_id"
                                        render={({ field }) => (
                                            <FormItem className="gap-1.5">
                                                <FormLabel>
                                                    Catalog Service (optional)
                                                </FormLabel>
                                                <Select
                                                    value={
                                                        field.value || 'none'
                                                    }
                                                    onValueChange={(value) => {
                                                        const nextId =
                                                            value === 'none'
                                                                ? ''
                                                                : value;
                                                        const chosen =
                                                            catalogItems.find(
                                                                (c) =>
                                                                    c.id ===
                                                                    nextId,
                                                            );
                                                        const duration =
                                                            chosen?.defaultDurationMinutes ??
                                                            30;

                                                        field.onChange(nextId);
                                                        if (chosen) {
                                                            appointmentForm.setValue(
                                                                'title',
                                                                chosen.name,
                                                            );
                                                            appointmentForm.setValue(
                                                                'scheduled_end_at',
                                                                addMinutesToLocalDatetime(
                                                                    appointmentForm.getValues(
                                                                        'scheduled_start_at',
                                                                    ),
                                                                    duration,
                                                                ),
                                                            );
                                                        }
                                                    }}
                                                >
                                                    <FormControl>
                                                        <SelectTrigger className="h-10 w-full">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                    </FormControl>
                                                    <SelectContent>
                                                        <SelectItem value="none">
                                                            Custom / Not from
                                                            catalog
                                                        </SelectItem>
                                                        {catalogItems.map(
                                                            (item) => (
                                                                <SelectItem
                                                                    key={
                                                                        item.id
                                                                    }
                                                                    value={
                                                                        item.id
                                                                    }
                                                                >
                                                                    {item.name}{' '}
                                                                    (
                                                                    {formatMinorAmount(
                                                                        item.defaultPriceMinor,
                                                                        currency,
                                                                    )}
                                                                    {item.defaultDurationMinutes
                                                                        ? ` · ${item.defaultDurationMinutes} min`
                                                                        : ''}
                                                                    )
                                                                </SelectItem>
                                                            ),
                                                        )}
                                                    </SelectContent>
                                                </Select>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                )}

                                <FormField
                                    control={appointmentForm.control}
                                    name="assigned_user_id"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Assigned {providerLabel}{' '}
                                                (optional)
                                            </FormLabel>
                                            <Select
                                                value={
                                                    field.value || 'unassigned'
                                                }
                                                onValueChange={(value) =>
                                                    field.onChange(
                                                        value === 'unassigned'
                                                            ? ''
                                                            : value,
                                                    )
                                                }
                                            >
                                                <FormControl>
                                                    <SelectTrigger className="h-10 w-full">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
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
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={appointmentForm.control}
                                    name="title"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Service / Title
                                                <span
                                                    aria-hidden="true"
                                                    className="text-destructive"
                                                >
                                                    *
                                                </span>
                                            </FormLabel>
                                            <FormControl>
                                                <Input
                                                    autoCapitalize="words"
                                                    placeholder="e.g. Consultation"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <FormField
                                        control={appointmentForm.control}
                                        name="scheduled_start_at"
                                        render={({ field }) => (
                                            <FormItem className="min-w-0 gap-1.5">
                                                <FormLabel>Start</FormLabel>
                                                <FormControl>
                                                    <Input
                                                        type="datetime-local"
                                                        {...field}
                                                        onChange={(event) => {
                                                            const nextStart =
                                                                event.target
                                                                    .value;
                                                            const chosen =
                                                                catalogItems.find(
                                                                    (c) =>
                                                                        c.id ===
                                                                        watchedApptCatalogId,
                                                                );
                                                            const duration =
                                                                chosen?.defaultDurationMinutes ??
                                                                30;

                                                            field.onChange(
                                                                nextStart,
                                                            );
                                                            appointmentForm.setValue(
                                                                'scheduled_end_at',
                                                                addMinutesToLocalDatetime(
                                                                    nextStart,
                                                                    duration,
                                                                ),
                                                            );
                                                        }}
                                                    />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />

                                    <FormField
                                        control={appointmentForm.control}
                                        name="scheduled_end_at"
                                        render={({ field }) => (
                                            <FormItem className="min-w-0 gap-1.5">
                                                <FormLabel>End</FormLabel>
                                                <FormControl>
                                                    <Input
                                                        type="datetime-local"
                                                        min={
                                                            watchedApptStartAt ||
                                                            undefined
                                                        }
                                                        {...field}
                                                        onChange={(event) => {
                                                            const nextEnd =
                                                                event.target
                                                                    .value;
                                                            if (
                                                                nextEnd !==
                                                                    '' &&
                                                                watchedApptStartAt !==
                                                                    '' &&
                                                                nextEnd <
                                                                    watchedApptStartAt
                                                            ) {
                                                                field.onChange(
                                                                    watchedApptStartAt,
                                                                );
                                                                return;
                                                            }
                                                            field.onChange(
                                                                nextEnd,
                                                            );
                                                        }}
                                                    />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                </div>

                                <AppointmentOverlapWarning
                                    open={dialogOpen}
                                    scheduledStartAt={watchedApptStartAt}
                                    scheduledEndAt={watchedApptEndAt}
                                    serviceCatalogItemId={watchedApptCatalogId}
                                    excludeAppointmentId={
                                        editingItem?.id ?? null
                                    }
                                />

                                {isLocalDatetimeInPast(
                                    watchedApptStartAt,
                                    timezone,
                                    15,
                                ) &&
                                    (!editingItem ||
                                        watchedApptStartAt !==
                                            editingItem.startInputLocal) && (
                                        <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200 [&>svg]:text-amber-600 dark:[&>svg]:text-amber-400">
                                            <AlertTriangle aria-hidden="true" />
                                            <AlertTitle>
                                                Past start time
                                            </AlertTitle>
                                            <AlertDescription className="text-xs text-amber-800 dark:text-amber-300">
                                                This appointment time is in the
                                                past ({timezone}). Check AM/PM
                                                if this is for an upcoming
                                                visit—or save anyway if
                                                you&apos;re logging an earlier
                                                walk-in or past visit.
                                            </AlertDescription>
                                        </Alert>
                                    )}

                                <FormField
                                    control={appointmentForm.control}
                                    name="notes"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Notes (optional)
                                            </FormLabel>
                                            <FormControl>
                                                <textarea
                                                    rows={2}
                                                    placeholder="Any special instructions or arrival notes…"
                                                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>

                            <SheetFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/70 px-5 py-3.5 sm:flex-row sm:justify-end">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setDialogOpen(false)}
                                    disabled={isSavingAppointment}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={isSavingAppointment}
                                >
                                    {isSavingAppointment && (
                                        <Loader2
                                            aria-hidden="true"
                                            className="animate-spin"
                                        />
                                    )}
                                    <span>
                                        {editingItem
                                            ? 'Save Changes'
                                            : 'Save Appointment'}
                                    </span>
                                </Button>
                            </SheetFooter>
                        </form>
                    </Form>
                </SheetContent>
            </Sheet>

            {/* Link / Create Client Dialog */}
            <Dialog
                open={linkingItem !== null}
                onOpenChange={(open) => {
                    if (!open && !linkForm.processing) {
                        setLinkingItem(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Link or Create {labels.client}
                        </DialogTitle>
                        <DialogDescription>
                            {linkingItem ? (
                                <>
                                    Attach{' '}
                                    <strong className="font-semibold text-foreground">
                                        {linkingItem.clientName}
                                    </strong>
                                    &apos;s appointment ({linkingItem.title}) to
                                    a {labels.client.toLowerCase()} record so
                                    you can log a{' '}
                                    {labels.serviceRecord.toLowerCase()}.
                                </>
                            ) : (
                                ''
                            )}
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={handleLinkSubmit}
                        className="flex flex-col gap-4"
                    >
                        <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-muted p-1">
                            <button
                                type="button"
                                onClick={() =>
                                    linkForm.setData('mode', 'existing')
                                }
                                className={cn(
                                    'inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                                    linkForm.data.mode === 'existing'
                                        ? 'bg-background text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <Link2
                                    aria-hidden="true"
                                    className="size-3.5 shrink-0"
                                />
                                <span className="truncate">Existing</span>
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    linkForm.setData('mode', 'check_in')
                                }
                                className={cn(
                                    'inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                                    linkForm.data.mode === 'check_in'
                                        ? 'bg-background text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <ClipboardCheck
                                    aria-hidden="true"
                                    className="size-3.5 shrink-0"
                                />
                                <span className="truncate">
                                    Check-In ({recentUnlinkedCheckIns.length})
                                </span>
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    linkForm.setData('mode', 'create')
                                }
                                className={cn(
                                    'inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                                    linkForm.data.mode === 'create'
                                        ? 'bg-background text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <UserPlus
                                    aria-hidden="true"
                                    className="size-3.5 shrink-0"
                                />
                                <span className="truncate">Create New</span>
                            </button>
                        </div>

                        {linkForm.data.mode === 'existing' ? (
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="link-existing-client">
                                    Select {labels.client}
                                </Label>
                                <ClientCombobox
                                    id="link-existing-client"
                                    value={linkForm.data.client_id}
                                    selectedLabel={linkClientLabel}
                                    clearable={false}
                                    currency={currency}
                                    placeholder={`Search ${labels.client.toLowerCase()} by name or phone…`}
                                    onSelect={(chosen) => {
                                        userTouchedLinkClientRef.current = true;
                                        setLinkClientLabel(
                                            chosen
                                                ? `${chosen.displayName}${chosen.phone ? ` (${formatPhPhoneDisplay(chosen.phone)})` : ''}`
                                                : '',
                                        );
                                        linkForm.setData(
                                            'client_id',
                                            chosen?.id ?? '',
                                        );
                                    }}
                                />
                                {searchingExistingMatch ? (
                                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                        <Loader2
                                            aria-hidden="true"
                                            className="size-3 animate-spin"
                                        />
                                        <span>
                                            Checking for matching{' '}
                                            {labels.client.toLowerCase()}…
                                        </span>
                                    </p>
                                ) : matchedExistingClient &&
                                  linkForm.data.client_id ===
                                      matchedExistingClient.client.id ? (
                                    <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                                        <CheckCircle2
                                            aria-hidden="true"
                                            className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                                        />
                                        <p>
                                            Matched existing{' '}
                                            {labels.client.toLowerCase()} by{' '}
                                            {matchedExistingClient.reason} (
                                            <strong className="font-semibold">
                                                {
                                                    matchedExistingClient.client
                                                        .displayName
                                                }
                                            </strong>
                                            {matchedExistingClient.client.phone
                                                ? ` · ${formatPhPhoneDisplay(matchedExistingClient.client.phone)}`
                                                : ''}
                                            ) — pre-selected. Verify before
                                            linking.
                                        </p>
                                    </div>
                                ) : matchedExistingClient ? (
                                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                                        <span>
                                            Suggested match:{' '}
                                            <strong className="font-medium text-foreground">
                                                {
                                                    matchedExistingClient.client
                                                        .displayName
                                                }
                                            </strong>{' '}
                                            (by {matchedExistingClient.reason})
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                userTouchedLinkClientRef.current = true;
                                                setLinkClientLabel(
                                                    `${matchedExistingClient.client.displayName}${matchedExistingClient.client.phone ? ` (${formatPhPhoneDisplay(matchedExistingClient.client.phone)})` : ''}`,
                                                );
                                                linkForm.setData(
                                                    'client_id',
                                                    matchedExistingClient.client
                                                        .id,
                                                );
                                            }}
                                            className="cursor-pointer font-medium text-primary underline-offset-4 hover:underline"
                                        >
                                            Use match
                                        </button>
                                    </div>
                                ) : linkForm.data.client_id === '' ? (
                                    <p className="text-xs text-muted-foreground">
                                        No existing{' '}
                                        {labels.client.toLowerCase()} matched
                                        this name or phone — search above or
                                        switch to Create New.
                                    </p>
                                ) : null}
                                {linkForm.errors.client_id && (
                                    <p className="text-xs text-destructive">
                                        {linkForm.errors.client_id}
                                    </p>
                                )}
                            </div>
                        ) : linkForm.data.mode === 'check_in' ? (
                            <div className="flex flex-col gap-2">
                                <Label>
                                    Recent Unlinked Intake Forms (Last 48h)
                                </Label>
                                {recentUnlinkedCheckIns.length === 0 ? (
                                    <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
                                        No unlinked intake submissions in the
                                        last 48 hours.
                                    </p>
                                ) : (
                                    <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                                        {recentUnlinkedCheckIns.map(
                                            (checkIn) => {
                                                const isMatch =
                                                    isCloseCheckInMatch(
                                                        linkingItem,
                                                        checkIn,
                                                    );
                                                const isSelected =
                                                    linkForm.data
                                                        .intake_submission_id ===
                                                    checkIn.id;

                                                return (
                                                    <button
                                                        key={checkIn.id}
                                                        type="button"
                                                        onClick={() =>
                                                            linkForm.setData(
                                                                'intake_submission_id',
                                                                checkIn.id,
                                                            )
                                                        }
                                                        className={cn(
                                                            'flex w-full cursor-pointer items-start justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition-colors',
                                                            isSelected
                                                                ? 'border-primary bg-primary/5 ring-1 ring-primary'
                                                                : isMatch
                                                                  ? 'border-amber-500/40 bg-amber-500/5 hover:border-primary/40'
                                                                  : 'border-border bg-card hover:bg-muted/50',
                                                        )}
                                                    >
                                                        <div className="min-w-0">
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <span className="font-medium text-foreground">
                                                                    {
                                                                        checkIn.displayName
                                                                    }
                                                                </span>
                                                                {isMatch && (
                                                                    <Badge variant="warning">
                                                                        Close
                                                                        Match
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                            <p className="mt-0.5 text-muted-foreground tabular-nums">
                                                                {checkIn.phone
                                                                    ? formatPhPhoneDisplay(
                                                                          checkIn.phone,
                                                                      )
                                                                    : 'No phone'}{' '}
                                                                ·{' '}
                                                                {
                                                                    checkIn.submittedAtLocal
                                                                }
                                                            </p>
                                                        </div>
                                                        {isSelected && (
                                                            <Check
                                                                aria-hidden="true"
                                                                className="mt-0.5 size-4 shrink-0 text-primary"
                                                            />
                                                        )}
                                                    </button>
                                                );
                                            },
                                        )}
                                    </div>
                                )}
                                {linkForm.errors.intake_submission_id && (
                                    <p className="text-xs text-destructive">
                                        {linkForm.errors.intake_submission_id}
                                    </p>
                                )}
                            </div>
                        ) : (
                            <div className="flex flex-col gap-3">
                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="link-new-name">
                                        {labels.client} Name
                                        <span
                                            aria-hidden="true"
                                            className="text-destructive"
                                        >
                                            *
                                        </span>
                                    </Label>
                                    <Input
                                        id="link-new-name"
                                        required
                                        value={linkForm.data.display_name}
                                        onChange={(event) =>
                                            linkForm.setData(
                                                'display_name',
                                                event.target.value,
                                            )
                                        }
                                        placeholder="Full name"
                                    />
                                    {linkForm.errors.display_name && (
                                        <p className="text-xs text-destructive">
                                            {linkForm.errors.display_name}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="link-new-phone">
                                        Phone (optional)
                                    </Label>
                                    <Input
                                        id="link-new-phone"
                                        value={linkForm.data.phone}
                                        onChange={(event) =>
                                            linkForm.setData(
                                                'phone',
                                                formatPhPhoneInput(
                                                    event.target.value,
                                                ),
                                            )
                                        }
                                        placeholder="+63 917 000 0000"
                                    />
                                    {linkForm.errors.phone && (
                                        <p className="text-xs text-destructive">
                                            {linkForm.errors.phone}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="link-new-email">
                                        Email (optional)
                                    </Label>
                                    <Input
                                        id="link-new-email"
                                        type="email"
                                        value={linkForm.data.email}
                                        onChange={(event) =>
                                            linkForm.setData(
                                                'email',
                                                event.target.value,
                                            )
                                        }
                                        placeholder="name@example.com"
                                    />
                                    {linkForm.errors.email && (
                                        <p className="text-xs text-destructive">
                                            {linkForm.errors.email}
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setLinkingItem(null)}
                                disabled={linkForm.processing}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={linkForm.processing}
                            >
                                {linkForm.processing && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>
                                    {linkForm.data.mode === 'existing'
                                        ? `Link ${labels.client}`
                                        : `Create & Link ${labels.client}`}
                                </span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Cancel Confirmation Dialog */}
            <Dialog
                open={confirmCancelItem !== null}
                onOpenChange={(open) => {
                    if (!open && transitioningId === null) {
                        setConfirmCancelItem(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Cancel Appointment</DialogTitle>
                        <DialogDescription>
                            {confirmCancelItem
                                ? `Cancel ${confirmCancelItem.clientName}'s appointment (${confirmCancelItem.title} at ${confirmCancelItem.startTimeLocal})?`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setConfirmCancelItem(null)}
                            disabled={transitioningId !== null}
                        >
                            Keep Appointment
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            disabled={transitioningId !== null}
                            onClick={() => {
                                if (confirmCancelItem) {
                                    handleTransition(
                                        confirmCancelItem.id,
                                        'cancelled',
                                    );
                                }
                            }}
                        >
                            Cancel Appointment
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Past-Date Check-In Confirmation Dialog */}
            <Dialog
                open={confirmPastCheckInItem !== null}
                onOpenChange={(open) => {
                    if (!open && transitioningId === null) {
                        setConfirmPastCheckInItem(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Check in past-date appointment?
                        </DialogTitle>
                        <DialogDescription>
                            {confirmPastCheckInItem
                                ? `This appointment was scheduled for ${confirmPastCheckInItem.fullDateLabel}. Mark Completed if the client was already served, or continue to check them in for ${confirmPastCheckInItem.fullDateLabel}.`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="flex-wrap gap-2">
                        <Button
                            type="button"
                            variant="ghost"
                            onClick={() => setConfirmPastCheckInItem(null)}
                            disabled={transitioningId !== null}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={transitioningId !== null}
                            onClick={() => {
                                if (confirmPastCheckInItem) {
                                    handleTransition(
                                        confirmPastCheckInItem.id,
                                        'checked_in',
                                    );
                                }
                            }}
                        >
                            {confirmPastCheckInItem
                                ? `Check In for ${confirmPastCheckInItem.fullDateLabel}`
                                : 'Check In'}
                        </Button>
                        <Button
                            type="button"
                            disabled={transitioningId !== null}
                            onClick={() => {
                                if (confirmPastCheckInItem) {
                                    const target = confirmPastCheckInItem;
                                    setConfirmPastCheckInItem(null);
                                    requestComplete(target);
                                }
                            }}
                        >
                            Mark Completed
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Older Record (>30 days) Completion Confirmation Dialog */}
            <Dialog
                open={confirmOlderCompleteItem !== null}
                onOpenChange={(open) => {
                    if (!open && transitioningId === null) {
                        setConfirmOlderCompleteItem(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Confirm older appointment completion
                        </DialogTitle>
                        <DialogDescription>
                            {confirmOlderCompleteItem
                                ? `This appointment is from ${confirmOlderCompleteItem.fullDateLabel} (over 30 days ago). Confirm marking it Completed?`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setConfirmOlderCompleteItem(null)}
                            disabled={transitioningId !== null}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            disabled={transitioningId !== null}
                            onClick={() => {
                                if (confirmOlderCompleteItem) {
                                    handleTransition(
                                        confirmOlderCompleteItem.id,
                                        'completed',
                                    );
                                }
                            }}
                        >
                            Mark Completed
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <SendClientMessageDialog
                open={messageTarget !== null}
                onOpenChange={(open) => {
                    if (!open && !sendingReminder) {
                        setMessageTarget(null);
                    }
                }}
                title={
                    messageTarget?.kind === 'no_show'
                        ? 'Send No-Show Rebook Message'
                        : messageTarget?.kind === 'cancelled'
                          ? 'Send Reschedule Message'
                          : 'Send Appointment Reminder'
                }
                description={
                    messageTarget
                        ? `${messageTarget.item.title} · ${messageTarget.item.dayLabel} at ${messageTarget.item.startTimeLocal}`
                        : undefined
                }
                badgeLabel={
                    messageTarget?.kind === 'no_show'
                        ? 'No-Show'
                        : messageTarget?.kind === 'cancelled'
                          ? 'Cancelled'
                          : 'Reminder'
                }
                clientName={messageTarget?.item.clientName ?? ''}
                clientEmail={messageTarget?.item.clientEmail ?? null}
                clientPhone={messageTarget?.item.clientPhone ?? null}
                defaultSubject={
                    messageTarget
                        ? (messageTarget.item.reminderMessages?.[
                              messageTarget.kind
                          ]?.subject ??
                          `Appointment Reminder — ${messageTarget.item.title}`)
                        : ''
                }
                defaultMessage={
                    messageTarget
                        ? (messageTarget.item.reminderMessages?.[
                              messageTarget.kind
                          ]?.body ?? '')
                        : ''
                }
                warnings={messageWarnings}
                sendingEmail={sendingReminder}
                onSendEmail={({ recipientEmail, subject, message }) => {
                    if (!messageTarget) {
                        return;
                    }
                    setSendingReminder(true);
                    router.post(
                        `/workspace/appointments/${messageTarget.item.id}/send-reminder`,
                        {
                            channel: 'email',
                            kind: messageTarget.kind,
                            recipient_email: recipientEmail,
                            subject,
                            message,
                        },
                        {
                            preserveScroll: true,
                            onSuccess: () => setMessageTarget(null),
                            onFinish: () => setSendingReminder(false),
                        },
                    );
                }}
                onLogChannel={({ channel, subject, message }) => {
                    if (!messageTarget) {
                        return;
                    }
                    router.post(
                        `/workspace/appointments/${messageTarget.item.id}/send-reminder`,
                        {
                            channel,
                            kind: messageTarget.kind,
                            subject,
                            message,
                        },
                        {
                            preserveScroll: true,
                            preserveState: true,
                        },
                    );
                }}
            />

            <BulkClientReminderDialog
                open={bulkReminderOpen}
                onOpenChange={setBulkReminderOpen}
                title="Send Appointment Reminders"
                description="Send personalized email reminders in batch, or step through SMS and Messenger one client at a time."
                items={bulkReminderItems}
                skippedLabel="completed, cancelled, or no-show appointments"
                duplicateWindowLabel="24 hours"
                batchEmailSubmitting={bulkEmailSubmitting}
                onSendBatchEmails={(eligibleIds) => {
                    setBulkEmailSubmitting(true);
                    router.post(
                        sendBulkAppointmentReminders.url(),
                        { appointment_ids: eligibleIds },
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
                            `/workspace/appointments/${item.id}/send-reminder`,
                            {
                                channel,
                                kind: 'reminder',
                                subject: item.defaultSubject,
                                message,
                            },
                            {
                                preserveScroll: true,
                                preserveState: true,
                                onFinish: () => resolve(),
                            },
                        );
                    })
                }
            />

            <AppointmentDetailSheet
                appointment={detailAppointment}
                open={detailAppointment !== null}
                isBusy={
                    detailAppointment !== null &&
                    transitioningId === detailAppointment.id
                }
                initialTab={detailInitialTab}
                onOpenChange={(open) => {
                    if (!open) {
                        setDetailAppointment(null);
                    }
                }}
                onTransition={(id, nextStatus) => {
                    setDetailAppointment(null);
                    handleTransition(id, nextStatus);
                }}
                onRequestCheckIn={(item) => requestPastCheckIn(item)}
                onRequestComplete={(item) => requestComplete(item)}
                onEdit={(item) => openEdit(item)}
                onLinkClient={(item) => openLinkDialog(item)}
                onLogService={(item) => {
                    if (!item.clientId) {
                        return;
                    }
                    setLogServiceTarget({
                        client: {
                            id: item.clientId,
                            displayName: item.clientName,
                            phone: item.clientPhone,
                        },
                        prefill: {
                            appointmentId: item.id,
                            title: item.title,
                            serviceCatalogItemId: item.serviceCatalogItemId,
                            assignedUserId: item.assignedUserId ?? null,
                        },
                    });
                }}
                onSendMessage={(item, kind) => openMessageDialog(item, kind)}
                onRequestCancel={(item) => setConfirmCancelItem(item)}
            />

            {logServiceTarget && (
                <LogServiceRecordDialog
                    open={logServiceTarget !== null}
                    onOpenChange={(nextOpen) => {
                        if (!nextOpen) {
                            setLogServiceTarget(null);
                        }
                    }}
                    fixedClient={logServiceTarget.client}
                    prefill={logServiceTarget.prefill}
                    onSaved={() => {
                        router.reload({ preserveUrl: true });
                    }}
                />
            )}
        </>
    );
}
