import { Head, Link, router, setLayoutProps, useForm } from '@inertiajs/react';
import {
    Ban,
    Calendar,
    Check,
    ChevronLeft,
    ChevronRight,
    Link2,
    Loader2,
    Pencil,
    Phone,
    Play,
    Plus,
    Search,
    Stethoscope,
    UserCheck,
    UserPlus,
    UserX,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    index as appointmentsIndex,
    linkClient as linkAppointmentClient,
    store as storeAppointment,
    transition as transitionAppointment,
    update as updateAppointment,
} from '@/actions/App/Http/Controllers/Workspace/AppointmentController';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/Components/ui/select';
import { FormattedTimestamp } from '@/Components/workspace/format-date';
import { EmptyState } from '@/Components/workspace/empty-state';
import { formatMinorAmount } from '@/Components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';
import type { ServiceCatalogItem } from '@/types';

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
    serviceCatalogItemId: string | null;
    serviceRecordId: string | null;
    clientName: string;
    clientPhone: string | null;
    title: string;
    scheduledStartAt: string;
    scheduledEndAt: string;
    dateLocal: string;
    dayLabel: string;
    startTimeLocal: string;
    endTimeLocal: string;
    startInputLocal: string;
    endInputLocal: string;
    bookingType: 'scheduled' | 'walk_in';
    status: AppointmentStatus;
    notes: string | null;
    canLogService: boolean;
};

type AppointmentsIndexProps = {
    filters: {
        view: 'day' | 'week';
        date: string;
        status: string;
        booking_type: string;
        search: string;
    };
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
    clients: Array<{ id: string; displayName: string; phone: string | null }>;
    catalogItems: ServiceCatalogItem[];
};

const STATUS_META: Record<
    AppointmentStatus,
    { label: string; variant: 'info' | 'warning' | 'success' | 'danger' | 'outline' }
> = {
    scheduled: { label: 'Scheduled', variant: 'info' },
    checked_in: { label: 'Checked In', variant: 'warning' },
    in_progress: { label: 'In Progress', variant: 'warning' },
    completed: { label: 'Completed', variant: 'success' },
    cancelled: { label: 'Cancelled', variant: 'danger' },
    no_show: { label: 'No-Show', variant: 'outline' },
};

function addMinutesToLocalDatetime(localValue: string, minutes: number): string {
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

export default function AppointmentsIndex({
    filters,
    navigation,
    timezone,
    currency,
    defaultStartAtLocal,
    appointments,
    clients,
    catalogItems,
}: AppointmentsIndexProps) {
    const { labels } = useWorkspaceOrganization();
    const [searchInput, setSearchInput] = useState(filters.search);
    const [statusInput, setStatusInput] = useState(filters.status);
    const [bookingTypeInput, setBookingTypeInput] = useState(
        filters.booking_type,
    );

    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<AppointmentItem | null>(
        null,
    );
    const [transitioningId, setTransitioningId] = useState<string | null>(null);
    const [confirmCancelItem, setConfirmCancelItem] =
        useState<AppointmentItem | null>(null);
    const [linkingItem, setLinkingItem] = useState<AppointmentItem | null>(
        null,
    );

    const linkForm = useForm({
        mode: 'existing' as 'existing' | 'create',
        client_id: '',
        display_name: '',
        phone: '',
        email: '',
    });

    const { data, setData, post, patch, processing, errors, clearErrors } =
        useForm({
            client_id: '',
            service_catalog_item_id: '',
            client_name: '',
            client_phone: '',
            title: '',
            scheduled_start_at: defaultStartAtLocal,
            scheduled_end_at: addMinutesToLocalDatetime(
                defaultStartAtLocal,
                30,
            ),
            booking_type: 'scheduled' as 'scheduled' | 'walk_in',
            notes: '',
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
    }, [filters.search, filters.status, filters.booking_type]);

    const buildQuery = (overrides: Record<string, string | undefined> = {}) => {
        const query: Record<string, string> = {};
        const nextView = overrides.view ?? filters.view;
        const nextDate = overrides.date ?? filters.date;
        const nextStatus = overrides.status ?? statusInput;
        const nextBookingType = overrides.booking_type ?? bookingTypeInput;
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
        if (nextSearch.trim() !== '') {
            query.search = nextSearch.trim();
        }

        return query;
    };

    const applyFilters = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        router.get(appointmentsIndex.url({ query: buildQuery() }), {}, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    const clearFilters = () => {
        setSearchInput('');
        setStatusInput('all');
        setBookingTypeInput('all');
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
            },
        );
    };

    const openCreate = () => {
        clearErrors();
        setEditingItem(null);
        setData({
            client_id: '',
            service_catalog_item_id: '',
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
        setDialogOpen(true);
    };

    const openEdit = (item: AppointmentItem) => {
        clearErrors();
        setEditingItem(item);
        setData({
            client_id: item.clientId ?? '',
            service_catalog_item_id: item.serviceCatalogItemId ?? '',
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

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (editingItem) {
            patch(updateAppointment.url(editingItem.id), {
                preserveScroll: true,
                onSuccess: () => setDialogOpen(false),
            });
            return;
        }

        post(storeAppointment.url(), {
            preserveScroll: true,
            onSuccess: () => setDialogOpen(false),
        });
    };

    const openLinkDialog = (item: AppointmentItem) => {
        linkForm.clearErrors();
        linkForm.setData({
            mode: clients.length > 0 ? 'existing' : 'create',
            client_id: '',
            display_name: item.clientName,
            phone: item.clientPhone ?? '',
            email: '',
        });
        setLinkingItem(item);
    };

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
        setTransitioningId(appointmentId);
        router.post(
            transitionAppointment.url(appointmentId),
            { status: nextStatus },
            {
                preserveScroll: true,
                onSuccess: () => setConfirmCancelItem(null),
                onFinish: () => setTransitioningId(null),
            },
        );
    };

    const hasActiveFilters =
        filters.status !== 'all' ||
        filters.booking_type !== 'all' ||
        filters.search !== '';

    return (
        <>
            <Head title="Appointments" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                {/* Header */}
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            Appointments
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            {navigation.periodLabel} ({timezone})
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center rounded-full border border-border bg-card p-1">
                            {(['day', 'week'] as const).map((viewKey) => {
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
                                            'rounded-full px-3 py-1 text-xs font-medium capitalize transition-colors',
                                            isActive
                                                ? 'bg-primary text-primary-foreground shadow-xs'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {viewKey}
                                    </Link>
                                );
                            })}
                        </div>

                        <Button type="button" onClick={openCreate}>
                            <Plus aria-hidden="true" />
                            <span>New Appointment</span>
                        </Button>
                    </div>
                </div>

                {/* Date Navigation + Filters */}
                <Card className="py-4">
                    <CardContent className="flex flex-col gap-4 px-4 sm:px-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-1.5">
                                <Button
                                    asChild
                                    variant="outline"
                                    size="icon"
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

                                <Button asChild variant="outline" size="sm">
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
                                    size="icon"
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

                            <div className="flex items-center gap-2">
                                <Calendar
                                    aria-hidden="true"
                                    className="size-4 text-muted-foreground"
                                />
                                <Input
                                    type="date"
                                    aria-label="Jump to date"
                                    value={filters.date}
                                    onChange={(event) => {
                                        if (!event.target.value) {
                                            return;
                                        }
                                        router.get(
                                            appointmentsIndex.url({
                                                query: buildQuery({
                                                    date: event.target.value,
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
                                    className="w-40"
                                />
                            </div>
                        </div>

                        <form
                            onSubmit={applyFilters}
                            className="grid grid-cols-1 gap-3 border-t border-dashed pt-4 sm:grid-cols-[1fr_170px_170px_auto] sm:items-end"
                        >
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="appt-search">Search</Label>
                                <div className="relative">
                                    <Search
                                        aria-hidden="true"
                                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                    />
                                    <Input
                                        id="appt-search"
                                        type="search"
                                        placeholder={`Search by ${labels.client.toLowerCase()}, phone, or service…`}
                                        value={searchInput}
                                        onChange={(event) =>
                                            setSearchInput(event.target.value)
                                        }
                                        className="pl-9"
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="appt-status">Status</Label>
                                <Select
                                    value={statusInput}
                                    onValueChange={setStatusInput}
                                >
                                    <SelectTrigger id="appt-status">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            All statuses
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
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="appt-booking-type">Type</Label>
                                <Select
                                    value={bookingTypeInput}
                                    onValueChange={setBookingTypeInput}
                                >
                                    <SelectTrigger id="appt-booking-type">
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

                {/* Schedule Table */}
                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {appointments.length === 0 ? (
                            <EmptyState
                                icon={Calendar}
                                title={`No appointments for this ${filters.view === 'week' ? 'week' : 'day'}`}
                                description="Schedule an upcoming visit or log a walk-in to start tracking your daily queue."
                                action={
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={openCreate}
                                    >
                                        <Plus aria-hidden="true" />
                                        <span>New Appointment</span>
                                    </Button>
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                                        <tr>
                                            <th className="px-4 py-3">Time</th>
                                            <th className="px-4 py-3">
                                                {labels.client}
                                            </th>
                                            <th className="px-4 py-3">
                                                Service
                                            </th>
                                            <th className="px-4 py-3">
                                                Status
                                            </th>
                                            <th className="px-4 py-3 text-right">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
                                        {appointments.map((item) => {
                                            const statusMeta =
                                                STATUS_META[item.status];
                                            const isBusy =
                                                transitioningId === item.id;

                                            return (
                                                <tr
                                                    key={item.id}
                                                    className="align-middle"
                                                >
                                                    <td className="px-4 py-3 text-xs whitespace-nowrap tabular-nums">
                                                        {filters.view ===
                                                            'week' && (
                                                            <p className="font-medium text-foreground">
                                                                {item.dayLabel}
                                                            </p>
                                                        )}
                                                        <p className="text-muted-foreground">
                                                            {
                                                                item.startTimeLocal
                                                            }{' '}
                                                            –{' '}
                                                            {item.endTimeLocal}
                                                        </p>
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            {item.clientId ? (
                                                                <Link
                                                                    href={showClient.url(
                                                                        item.clientId,
                                                                    )}
                                                                    prefetch
                                                                    className="font-medium text-foreground underline-offset-4 hover:underline"
                                                                >
                                                                    {
                                                                        item.clientName
                                                                    }
                                                                </Link>
                                                            ) : (
                                                                <span className="font-medium text-foreground">
                                                                    {
                                                                        item.clientName
                                                                    }
                                                                </span>
                                                            )}
                                                            {item.bookingType ===
                                                                'walk_in' && (
                                                                <Badge variant="outline">
                                                                    Walk-In
                                                                </Badge>
                                                            )}
                                                        </div>
                                                        {item.clientPhone && (
                                                            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                                                <Phone
                                                                    aria-hidden="true"
                                                                    className="size-3"
                                                                />
                                                                {
                                                                    item.clientPhone
                                                                }
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <p className="font-medium text-foreground">
                                                            {item.title}
                                                        </p>
                                                        {item.notes && (
                                                            <p className="mt-0.5 line-clamp-1 max-w-xs text-xs text-muted-foreground">
                                                                {item.notes}
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        <Badge
                                                            variant={
                                                                statusMeta.variant
                                                            }
                                                        >
                                                            {statusMeta.label}
                                                        </Badge>
                                                    </td>
                                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                                            {item.status ===
                                                                'scheduled' && (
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
                                                                        Check In
                                                                    </span>
                                                                </Button>
                                                            )}

                                                            {(item.status ===
                                                                'scheduled' ||
                                                                item.status ===
                                                                    'checked_in') && (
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
                                                                            Link{' '}
                                                                            {
                                                                                labels.client
                                                                            }
                                                                        </span>
                                                                    </Button>
                                                                )}

                                                            {item.canLogService &&
                                                                item.clientId && (
                                                                    <Button
                                                                        asChild
                                                                        size="sm"
                                                                        variant="outline"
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
                                                                            <Stethoscope aria-hidden="true" />
                                                                            <span>
                                                                                Log{' '}
                                                                                {
                                                                                    labels.serviceRecord
                                                                                }
                                                                            </span>
                                                                        </Link>
                                                                    </Button>
                                                                )}

                                                            <Button
                                                                type="button"
                                                                size="icon"
                                                                variant="ghost"
                                                                title="Edit / Reschedule"
                                                                aria-label="Edit / Reschedule"
                                                                onClick={() =>
                                                                    openEdit(
                                                                        item,
                                                                    )
                                                                }
                                                            >
                                                                <Pencil aria-hidden="true" />
                                                            </Button>

                                                            {(item.status ===
                                                                'scheduled' ||
                                                                item.status ===
                                                                    'checked_in') && (
                                                                <>
                                                                    <Button
                                                                        type="button"
                                                                        size="icon"
                                                                        variant="ghost"
                                                                        title="Mark No-Show"
                                                                        aria-label="Mark No-Show"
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
                                                                    </Button>

                                                                    <Button
                                                                        type="button"
                                                                        size="icon"
                                                                        variant="ghost"
                                                                        title="Cancel Appointment"
                                                                        aria-label="Cancel Appointment"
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
                                                                    </Button>
                                                                </>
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
            </div>

            {/* Create / Edit Appointment Dialog */}
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle>
                            {editingItem
                                ? 'Edit / Reschedule Appointment'
                                : 'New Appointment'}
                        </DialogTitle>
                        <DialogDescription>
                            Schedule a {labels.client.toLowerCase()} or record a
                            walk-in visit ({timezone}).
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={handleSubmit}
                        className="flex flex-col gap-4"
                    >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="appt-booking-input">
                                    Booking Type
                                </Label>
                                <select
                                    id="appt-booking-input"
                                    value={data.booking_type}
                                    onChange={(event) =>
                                        setData(
                                            'booking_type',
                                            event.target.value as
                                                | 'scheduled'
                                                | 'walk_in',
                                        )
                                    }
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                >
                                    <option value="scheduled">Scheduled</option>
                                    <option value="walk_in">Walk-In</option>
                                </select>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="appt-client-select">
                                    Existing {labels.client} (optional)
                                </Label>
                                <select
                                    id="appt-client-select"
                                    value={data.client_id}
                                    onChange={(event) => {
                                        const nextId = event.target.value;
                                        const chosen = clients.find(
                                            (c) => c.id === nextId,
                                        );
                                        setData((previous) => ({
                                            ...previous,
                                            client_id: nextId,
                                            client_name: chosen
                                                ? chosen.displayName
                                                : '',
                                            client_phone: chosen
                                                ? (chosen.phone ?? '')
                                                : '',
                                        }));
                                    }}
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                >
                                    <option value="">
                                        Walk-in / New {labels.client}
                                    </option>
                                    {clients.map((client) => (
                                        <option
                                            key={client.id}
                                            value={client.id}
                                        >
                                            {client.displayName}
                                            {client.phone
                                                ? ` (${client.phone})`
                                                : ''}
                                        </option>
                                    ))}
                                </select>
                                {errors.client_id && (
                                    <p className="text-xs text-destructive">
                                        {errors.client_id}
                                    </p>
                                )}
                            </div>
                        </div>

                        {!data.client_id && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="appt-client-name">
                                        {labels.client} Name
                                        <span
                                            aria-hidden="true"
                                            className="text-destructive"
                                        >
                                            *
                                        </span>
                                    </Label>
                                    <Input
                                        id="appt-client-name"
                                        required
                                        value={data.client_name}
                                        onChange={(event) =>
                                            setData(
                                                'client_name',
                                                event.target.value,
                                            )
                                        }
                                        placeholder="Full name"
                                    />
                                    {errors.client_name && (
                                        <p className="text-xs text-destructive">
                                            {errors.client_name}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="appt-client-phone">
                                        Phone (optional)
                                    </Label>
                                    <Input
                                        id="appt-client-phone"
                                        value={data.client_phone}
                                        onChange={(event) =>
                                            setData(
                                                'client_phone',
                                                event.target.value,
                                            )
                                        }
                                        placeholder="+63 917 000 0000"
                                    />
                                </div>
                            </div>
                        )}

                        {catalogItems.length > 0 && (
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="appt-catalog-select">
                                    Catalog Service (optional)
                                </Label>
                                <select
                                    id="appt-catalog-select"
                                    value={data.service_catalog_item_id}
                                    onChange={(event) => {
                                        const nextId = event.target.value;
                                        const chosen = catalogItems.find(
                                            (c) => c.id === nextId,
                                        );
                                        const duration =
                                            chosen?.defaultDurationMinutes ??
                                            30;

                                        setData((previous) => ({
                                            ...previous,
                                            service_catalog_item_id: nextId,
                                            title: chosen
                                                ? chosen.name
                                                : previous.title,
                                            scheduled_end_at: chosen
                                                ? addMinutesToLocalDatetime(
                                                      previous.scheduled_start_at,
                                                      duration,
                                                  )
                                                : previous.scheduled_end_at,
                                        }));
                                    }}
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                >
                                    <option value="">
                                        Custom / Not from catalog
                                    </option>
                                    {catalogItems.map((item) => (
                                        <option key={item.id} value={item.id}>
                                            {item.name} (
                                            {formatMinorAmount(
                                                item.defaultPriceMinor,
                                                currency,
                                            )}
                                            {item.defaultDurationMinutes
                                                ? ` · ${item.defaultDurationMinutes} min`
                                                : ''}
                                            )
                                        </option>
                                    ))}
                                </select>
                                {errors.service_catalog_item_id && (
                                    <p className="text-xs text-destructive">
                                        {errors.service_catalog_item_id}
                                    </p>
                                )}
                            </div>
                        )}

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="appt-title">
                                Service / Title
                                <span
                                    aria-hidden="true"
                                    className="text-destructive"
                                >
                                    *
                                </span>
                            </Label>
                            <Input
                                id="appt-title"
                                required={!data.service_catalog_item_id}
                                value={data.title}
                                onChange={(event) =>
                                    setData('title', event.target.value)
                                }
                                placeholder="e.g. Consultation"
                            />
                            {errors.title && (
                                <p className="text-xs text-destructive">
                                    {errors.title}
                                </p>
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="appt-start">Start</Label>
                                <Input
                                    id="appt-start"
                                    type="datetime-local"
                                    required
                                    value={data.scheduled_start_at}
                                    onChange={(event) => {
                                        const nextStart = event.target.value;
                                        const chosen = catalogItems.find(
                                            (c) =>
                                                c.id ===
                                                data.service_catalog_item_id,
                                        );
                                        const duration =
                                            chosen?.defaultDurationMinutes ??
                                            30;

                                        setData((previous) => ({
                                            ...previous,
                                            scheduled_start_at: nextStart,
                                            scheduled_end_at:
                                                addMinutesToLocalDatetime(
                                                    nextStart,
                                                    duration,
                                                ),
                                        }));
                                    }}
                                />
                                {errors.scheduled_start_at && (
                                    <p className="text-xs text-destructive">
                                        {errors.scheduled_start_at}
                                    </p>
                                )}
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="appt-end">End</Label>
                                <Input
                                    id="appt-end"
                                    type="datetime-local"
                                    required
                                    value={data.scheduled_end_at}
                                    onChange={(event) =>
                                        setData(
                                            'scheduled_end_at',
                                            event.target.value,
                                        )
                                    }
                                />
                                {errors.scheduled_end_at && (
                                    <p className="text-xs text-destructive">
                                        {errors.scheduled_end_at}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="appt-notes">Notes (optional)</Label>
                            <textarea
                                id="appt-notes"
                                rows={2}
                                value={data.notes}
                                onChange={(event) =>
                                    setData('notes', event.target.value)
                                }
                                placeholder="Any special instructions or arrival notes…"
                                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                            />
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setDialogOpen(false)}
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
                                <span>
                                    {editingItem
                                        ? 'Save Changes'
                                        : 'Save Appointment'}
                                </span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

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
                            {linkingItem
                                ? `Attach ${linkingItem.clientName}'s appointment (${linkingItem.title}) to a ${labels.client.toLowerCase()} record so you can log a ${labels.serviceRecord.toLowerCase()}.`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={handleLinkSubmit}
                        className="flex flex-col gap-4"
                    >
                        <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-1">
                            <button
                                type="button"
                                onClick={() =>
                                    linkForm.setData('mode', 'existing')
                                }
                                className={cn(
                                    'inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                                    linkForm.data.mode === 'existing'
                                        ? 'bg-background text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <Link2
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                                <span>Link Existing</span>
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    linkForm.setData('mode', 'create')
                                }
                                className={cn(
                                    'inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                                    linkForm.data.mode === 'create'
                                        ? 'bg-background text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <UserPlus
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                                <span>Create &amp; Link New</span>
                            </button>
                        </div>

                        {linkForm.data.mode === 'existing' ? (
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="link-existing-client">
                                    Select {labels.client}
                                </Label>
                                <select
                                    id="link-existing-client"
                                    required
                                    value={linkForm.data.client_id}
                                    onChange={(event) =>
                                        linkForm.setData(
                                            'client_id',
                                            event.target.value,
                                        )
                                    }
                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                >
                                    <option value="">
                                        Choose a {labels.client.toLowerCase()}…
                                    </option>
                                    {clients.map((client) => (
                                        <option
                                            key={client.id}
                                            value={client.id}
                                        >
                                            {client.displayName}
                                            {client.phone
                                                ? ` (${client.phone})`
                                                : ''}
                                        </option>
                                    ))}
                                </select>
                                {linkForm.errors.client_id && (
                                    <p className="text-xs text-destructive">
                                        {linkForm.errors.client_id}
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
                                                event.target.value,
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
        </>
    );
}
