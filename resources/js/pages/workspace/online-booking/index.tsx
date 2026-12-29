import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import {
    AlertTriangle,
    CalendarClock,
    CalendarDays,
    Check,
    CheckCircle2,
    Copy,
    ExternalLink,
    Globe,
    Loader2,
    MessageSquare,
    Settings,
    Share2,
    XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { index as appointmentsIndex } from '@/actions/App/Http/Controllers/Workspace/AppointmentController';
import {
    confirm as confirmBookingRoute,
    decline as declineBookingRoute,
    index as onlineBookingIndex,
    reschedule as rescheduleBookingRoute,
    slots as workspaceSlotsRoute,
} from '@/actions/App/Http/Controllers/Workspace/OnlineBookingController';
import { BookingSettingsTab } from '@/components/online-booking/booking-settings-tab';
import { BookingShareKit } from '@/components/online-booking/booking-share-kit';
import {
    bookingStatusClass,
    formatBookingMoney,
    SOURCE_LABELS,
    type BookingSlotOption,
    type OnlineBookingRequestItem,
    type OnlineBookingServiceRow,
    type OnlineBookingSettingData,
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { postJson } from '@/lib/csrf-fetch';
import { buildSmsHref } from '@/lib/sms-link';

type OnlineBookingPageProps = {
    setting: OnlineBookingSettingData;
    bookingUrl: string;
    requests: OnlineBookingRequestItem[];
    counts: {
        pending: number;
        confirmed: number;
        rescheduled: number;
        declined: number;
        cancelled: number;
        all: number;
    };
    statusFilter: string;
    services: OnlineBookingServiceRow[];
    canManageSettings: boolean;
    initialTab: 'requests' | 'share' | 'settings';
    timezone: string;
    currency: string;
    organizationName: string;
};

export default function OnlineBookingIndexPage({
    setting: initialSetting,
    bookingUrl: initialBookingUrl,
    requests,
    counts,
    statusFilter,
    services,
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

    const [activeTab, setActiveTab] = useState(initialTab);
    const [bookingUrl, setBookingUrl] = useState(initialBookingUrl);
    const [isEnabled, setIsEnabled] = useState(initialSetting.is_enabled);
    const [draftState, setDraftState] = useState<{
        dirty: boolean;
        draftEnabled: boolean;
    }>({
        dirty: false,
        draftEnabled: initialSetting.is_enabled,
    });
    const [busyId, setBusyId] = useState<string | null>(null);

    useEffect(() => {
        setIsEnabled(initialSetting.is_enabled);
    }, [initialSetting.is_enabled]);

    useEffect(() => {
        setBookingUrl(initialBookingUrl);
    }, [initialBookingUrl]);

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

    function changeStatusFilter(status: string) {
        router.get(
            onlineBookingIndex.url({ query: { status } }),
            {},
            { preserveState: true, preserveScroll: true },
        );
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
            toast.error(result.message ?? 'Could not confirm booking.');
            return;
        }
        toast.success(result.data?.message ?? 'Booking confirmed.');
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
            toast.error(result.message ?? 'Could not reschedule booking.');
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

                <Tabs
                    value={activeTab}
                    onValueChange={(value) =>
                        setActiveTab(value as typeof activeTab)
                    }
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
                        <div className="flex flex-wrap gap-2">
                            {(
                                [
                                    {
                                        key: 'pending',
                                        label: `Pending (${counts.pending})`,
                                    },
                                    {
                                        key: 'confirmed',
                                        label: `Confirmed (${counts.confirmed})`,
                                    },
                                    {
                                        key: 'rescheduled',
                                        label: `Rescheduled (${counts.rescheduled})`,
                                    },
                                    {
                                        key: 'declined',
                                        label: `Declined (${counts.declined})`,
                                    },
                                    {
                                        key: 'all',
                                        label: `All (${counts.all})`,
                                    },
                                ] as const
                            ).map((pill) => (
                                <Button
                                    key={pill.key}
                                    size="sm"
                                    variant={
                                        statusFilter === pill.key
                                            ? 'default'
                                            : 'outline'
                                    }
                                    onClick={() => changeStatusFilter(pill.key)}
                                    className="tabular-nums"
                                >
                                    {pill.label}
                                </Button>
                            ))}
                        </div>

                        {requests.length === 0 ? (
                            <Card className="border-dashed border-border/80">
                                <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
                                    <CalendarDays className="size-8 text-muted-foreground/60" />
                                    <div>
                                        <p className="text-sm font-medium">
                                            No{' '}
                                            {statusFilter === 'all'
                                                ? ''
                                                : statusFilter}{' '}
                                            booking requests yet
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            Share your booking link on Facebook,
                                            Instagram, Messenger, or Viber to
                                            start receiving requests.
                                        </p>
                                    </div>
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
                                </CardContent>
                            </Card>
                        ) : (
                            <div className="space-y-3">
                                {requests.map((item) => {
                                    const smsHref = buildSmsHref(
                                        item.client_phone,
                                        item.replies.active_text,
                                    );
                                    const isBusy = busyId === item.id;

                                    return (
                                        <Card
                                            key={item.id}
                                            className="border-border/80 transition-colors hover:border-border"
                                        >
                                            <CardContent className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
                                                <div className="min-w-0 flex-1 space-y-2">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-mono text-xs font-semibold text-muted-foreground">
                                                            {
                                                                item.reference_code
                                                            }
                                                        </span>
                                                        <Badge
                                                            variant="outline"
                                                            className={`capitalize ${bookingStatusClass(item.status)}`}
                                                        >
                                                            {item.status}
                                                        </Badge>
                                                        {item.day_tag && (
                                                            <Badge variant="secondary">
                                                                {item.day_tag}
                                                            </Badge>
                                                        )}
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
                                                        {item.has_conflict && (
                                                            <Badge
                                                                variant="outline"
                                                                className="gap-1 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                                            >
                                                                <AlertTriangle className="size-3" />
                                                                Slot Conflict
                                                            </Badge>
                                                        )}
                                                    </div>

                                                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                                        <p className="text-base font-semibold">
                                                            {item.client_name}
                                                        </p>
                                                        <span className="font-mono text-xs text-muted-foreground">
                                                            {item.client_phone}
                                                        </span>
                                                        {item.client_email && (
                                                            <span className="text-xs text-muted-foreground">
                                                                {
                                                                    item.client_email
                                                                }
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                                        <span className="font-medium text-foreground">
                                                            {item.service_name}
                                                        </span>
                                                        <span className="tabular-nums">
                                                            {
                                                                item.duration_minutes
                                                            }{' '}
                                                            min
                                                        </span>
                                                        <span className="tabular-nums">
                                                            {formatBookingMoney(
                                                                item.service_price_minor,
                                                                currency,
                                                            )}
                                                        </span>
                                                        <span>·</span>
                                                        <span className="font-medium text-foreground tabular-nums">
                                                            {item.date_label} ·{' '}
                                                            {item.time_label}
                                                        </span>
                                                    </div>

                                                    {item.client_notes && (
                                                        <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                                                            {item.client_notes}
                                                        </p>
                                                    )}
                                                </div>

                                                <div className="flex shrink-0 flex-wrap items-center gap-2">
                                                    {item.status ===
                                                        'pending' && (
                                                        <>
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
                                                                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                                                                ) : (
                                                                    <CheckCircle2 className="mr-1.5 size-3.5" />
                                                                )}
                                                                Confirm
                                                            </Button>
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
                                                                <CalendarClock className="mr-1.5 size-3.5" />
                                                                Reschedule
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                variant="ghost"
                                                                disabled={
                                                                    isBusy
                                                                }
                                                                className="text-muted-foreground hover:text-destructive"
                                                                onClick={() => {
                                                                    setDeclineTarget(
                                                                        item,
                                                                    );
                                                                    setDeclineNote(
                                                                        '',
                                                                    );
                                                                }}
                                                            >
                                                                <XCircle className="mr-1.5 size-3.5" />
                                                                Decline
                                                            </Button>
                                                        </>
                                                    )}

                                                    {item.status !==
                                                        'pending' && (
                                                        <>
                                                            {smsHref && (
                                                                <Button
                                                                    size="sm"
                                                                    variant="outline"
                                                                    asChild
                                                                >
                                                                    <a
                                                                        href={
                                                                            smsHref
                                                                        }
                                                                    >
                                                                        <MessageSquare className="mr-1.5 size-3.5" />
                                                                        Send SMS
                                                                    </a>
                                                                </Button>
                                                            )}
                                                            <Button
                                                                size="sm"
                                                                variant="outline"
                                                                onClick={() =>
                                                                    void copyLink(
                                                                        item
                                                                            .replies
                                                                            .active_text,
                                                                        'Messenger / Viber reply',
                                                                    )
                                                                }
                                                            >
                                                                <Check className="mr-1.5 size-3.5" />
                                                                Copy Reply
                                                            </Button>
                                                            {(item.status ===
                                                                'confirmed' ||
                                                                item.status ===
                                                                    'rescheduled') && (
                                                                <Button
                                                                    size="sm"
                                                                    variant="ghost"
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
                                                                    Reschedule
                                                                </Button>
                                                            )}
                                                            {item.appointment_id && (
                                                                <Button
                                                                    size="sm"
                                                                    variant="secondary"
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
                                                                        View
                                                                        Schedule
                                                                    </Link>
                                                                </Button>
                                                            )}
                                                        </>
                                                    )}
                                                </div>
                                            </CardContent>
                                        </Card>
                                    );
                                })}
                            </div>
                        )}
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
                                        ],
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
