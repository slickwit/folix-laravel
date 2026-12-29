import { Head } from '@inertiajs/react';
import {
    Calendar,
    CalendarCheck2,
    CalendarPlus,
    Check,
    CheckCircle2,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Clock,
    Copy,
    ExternalLink,
    FileText,
    Loader2,
    MapPin,
    Phone,
    Search,
    Sparkles,
    X,
} from 'lucide-react';
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type FormEvent,
} from 'react';
import { PublicMonthCalendar } from '@/components/online-booking/public-month-calendar';
import { formatPhPhoneDisplay, formatPhPhoneInput } from '@/lib/format-phone';

type PublicOrganization = {
    name: string;
    slogan: string | null;
    address: string | null;
    phone: string | null;
    logoUrl: string | null;
    logoThumbUrl: string | null;
    timezone: string;
    currency: string;
};

type PublicSetting = {
    slug: string;
    bookingMode?: 'request' | 'instant';
    headline?: string;
    welcomeMessage?: string | null;
    accentColor: string;
    showPrices?: boolean;
    requireEmail?: boolean;
    confirmationNote?: string | null;
    maxAdvanceDays?: number;
    minLeadTimeMinutes?: number;
    todayDate?: string;
    maxAdvanceDate?: string;
};

type PublicService = {
    id: string;
    name: string;
    category: string | null;
    description: string | null;
    priceMinor: number;
    durationMinutes: number;
};

type DateAvailability = {
    date: string;
    status: 'open' | 'full' | 'closed';
    available_slots: number;
};

type TimeSlot = {
    start: string;
    end: string;
    label: string;
    period: 'morning' | 'afternoon' | 'evening';
    start_iso: string;
    remaining: number;
    available: boolean;
};

type NextAvailable = {
    date: string;
    time: string;
    label: string;
    date_label: string;
};

type ConfirmedBooking = {
    reference_code: string;
    status: string;
    service_name: string;
    duration_minutes: number;
    price_minor: number | null;
    date_label: string;
    time_label: string;
    client_name: string;
    ics_url: string;
    google_calendar_url: string;
    intake_url: string | null;
    confirmation_note: string | null;
};

type PublicBookingShowProps = {
    status: 'open' | 'paused' | 'not_found';
    organization: PublicOrganization | null;
    setting: PublicSetting | null;
    services: PublicService[];
    initialDates: DateAvailability[];
    intakeUrl: string | null;
    sourceChannel: string | null;
    todayStatus: {
        isOpen: boolean;
        label: string;
    } | null;
};

function formatCurrency(minor: number, currency: string): string {
    try {
        return new Intl.NumberFormat('en-PH', {
            style: 'currency',
            currency,
            minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
            maximumFractionDigits: 2,
        }).format(minor / 100);
    } catch {
        return `₱${(minor / 100).toFixed(2)}`;
    }
}

function getInitials(name: string): string {
    return name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('');
}

function parseDateParts(dateStr: string): {
    dayName: string;
    dayNumber: string;
    monthShort: string;
    fullLabel: string;
} {
    const [y, m, d] = dateStr.split('-').map(Number);
    const localDate = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
    return {
        dayName: new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(
            localDate,
        ),
        dayNumber: String(d || 1),
        monthShort: new Intl.DateTimeFormat('en-US', { month: 'short' }).format(
            localDate,
        ),
        fullLabel: new Intl.DateTimeFormat('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
        }).format(localDate),
    };
}

function createIdempotencyKey(): string {
    if (
        typeof crypto !== 'undefined' &&
        typeof crypto.randomUUID === 'function'
    ) {
        return crypto.randomUUID();
    }

    return `bk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readCsrfToken(): string {
    if (typeof document === 'undefined') {
        return '';
    }
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta?.getAttribute('content')) {
        return meta.getAttribute('content') ?? '';
    }
    const match = document.cookie
        .split('; ')
        .find((row) => row.startsWith('XSRF-TOKEN='));
    return match ? decodeURIComponent(match.slice('XSRF-TOKEN='.length)) : '';
}

export default function PublicBookingShow({
    status,
    organization,
    setting,
    services,
    initialDates,
    sourceChannel,
    todayStatus,
}: PublicBookingShowProps) {
    const accent = setting?.accentColor || '#059669';
    const slug = setting?.slug ?? '';
    const showPrices = setting?.showPrices ?? true;
    const requireEmail = setting?.requireEmail ?? false;
    const isInstant = setting?.bookingMode === 'instant';
    const currency = organization?.currency || 'PHP';

    const [step, setStep] = useState<1 | 2 | 3>(1);
    const [serviceSearch, setServiceSearch] = useState('');
    const [selectedCategory, setSelectedCategory] = useState<string>('__all__');
    const [collapsedCategories, setCollapsedCategories] = useState<
        Record<string, boolean>
    >({});
    const [selectedServiceId, setSelectedServiceId] = useState<string | null>(
        services.length === 1 ? services[0].id : null,
    );

    const [dates, setDates] = useState<DateAvailability[]>(initialDates);
    const todayDate =
        setting?.todayDate ??
        initialDates[0]?.date ??
        new Intl.DateTimeFormat('en-CA', {
            timeZone: organization?.timezone || 'Asia/Manila',
        }).format(new Date());
    const maxAdvanceDate =
        setting?.maxAdvanceDate ??
        initialDates[initialDates.length - 1]?.date ??
        todayDate;
    const firstOpenDate =
        initialDates.find((item) => item.status === 'open')?.date ??
        initialDates[0]?.date ??
        todayDate;
    const [selectedDate, setSelectedDate] = useState<string>(firstOpenDate);
    const slotsPanelRef = useRef<HTMLDivElement | null>(null);

    const [slots, setSlots] = useState<TimeSlot[]>([]);
    const [loadingSlots, setLoadingSlots] = useState(false);
    const [nextAvailable, setNextAvailable] = useState<NextAvailable | null>(
        null,
    );
    const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null);

    const [clientName, setClientName] = useState('');
    const [clientPhone, setClientPhone] = useState('');
    const [clientEmail, setClientEmail] = useState('');
    const [clientNotes, setClientNotes] = useState('');
    const [honeypot, setHoneypot] = useState('');
    const [idempotencyKey, setIdempotencyKey] = useState(() =>
        createIdempotencyKey(),
    );

    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>(
        {},
    );
    const [confirmed, setConfirmed] = useState<ConfirmedBooking | null>(null);
    const [copiedRef, setCopiedRef] = useState(false);

    const selectedService = useMemo(
        () => services.find((item) => item.id === selectedServiceId) ?? null,
        [selectedServiceId, services],
    );

    const serviceCategories = useMemo(() => {
        const counts = new Map<string, number>();
        for (const svc of services) {
            const label = svc.category?.trim() || 'General';
            counts.set(label, (counts.get(label) ?? 0) + 1);
        }
        return Array.from(counts.entries()).map(([name, count]) => ({
            name,
            count,
        }));
    }, [services]);

    const filteredServices = useMemo(() => {
        const q = serviceSearch.trim().toLowerCase();
        return services.filter((service) => {
            const cat = service.category?.trim() || 'General';
            if (selectedCategory !== '__all__' && cat !== selectedCategory) {
                return false;
            }
            if (!q) {
                return true;
            }
            return (
                service.name.toLowerCase().includes(q) ||
                cat.toLowerCase().includes(q) ||
                (service.description ?? '').toLowerCase().includes(q)
            );
        });
    }, [selectedCategory, serviceSearch, services]);

    const groupedServices = useMemo(() => {
        const groups = new Map<string, PublicService[]>();
        for (const service of filteredServices) {
            const key = service.category?.trim() || 'General';
            const current = groups.get(key) ?? [];
            current.push(service);
            groups.set(key, current);
        }
        return Array.from(groups.entries());
    }, [filteredServices]);

    const groupedSlots = useMemo(() => {
        const morning: TimeSlot[] = [];
        const afternoon: TimeSlot[] = [];
        const evening: TimeSlot[] = [];

        for (const slot of slots) {
            if (!slot.available) {
                continue;
            }
            if (slot.period === 'morning') {
                morning.push(slot);
            } else if (slot.period === 'afternoon') {
                afternoon.push(slot);
            } else {
                evening.push(slot);
            }
        }

        return [
            { key: 'morning', label: 'Morning', items: morning },
            { key: 'afternoon', label: 'Afternoon', items: afternoon },
            { key: 'evening', label: 'Evening', items: evening },
        ].filter((group) => group.items.length > 0);
    }, [slots]);

    const fetchSlots = useCallback(
        async (
            date: string,
            serviceId: string | null,
            includeDates = false,
        ) => {
            if (!slug || !date) {
                return;
            }
            setLoadingSlots(true);
            setSelectedSlot(null);
            try {
                const params = new URLSearchParams({ date });
                if (serviceId) {
                    params.set('service_id', serviceId);
                }
                if (includeDates) {
                    params.set('include_dates', '1');
                }
                const response = await fetch(
                    `/book/${encodeURIComponent(slug)}/slots?${params.toString()}`,
                    { headers: { Accept: 'application/json' } },
                );
                if (!response.ok) {
                    setSlots([]);
                    setNextAvailable(null);
                    return;
                }
                const data = (await response.json()) as {
                    slots: TimeSlot[];
                    dates?: DateAvailability[];
                    next_available?: NextAvailable | null;
                };
                setSlots(data.slots ?? []);
                setNextAvailable(data.next_available ?? null);
                if (data.dates) {
                    setDates(data.dates);
                }
            } catch {
                setSlots([]);
                setNextAvailable(null);
            } finally {
                setLoadingSlots(false);
            }
        },
        [slug],
    );

    useEffect(() => {
        if (status === 'open' && step === 2 && selectedDate) {
            void fetchSlots(selectedDate, selectedServiceId, true);
        }
    }, [fetchSlots, selectedDate, selectedServiceId, status, step]);

    function handlePickService(service: PublicService) {
        setSelectedServiceId(service.id);
        setSelectedSlot(null);
        setFormError(null);
        setStep(2);
    }

    function handlePickSlot(slot: TimeSlot) {
        setSelectedSlot(slot);
        setFormError(null);
        setStep(3);
    }

    function handleJumpToNextAvailable() {
        if (!nextAvailable) {
            return;
        }
        setSelectedDate(nextAvailable.date);
    }

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        if (!setting?.slug || !selectedService || !selectedSlot) {
            return;
        }

        setSubmitting(true);
        setFormError(null);
        setFieldErrors({});

        const csrfToken = readCsrfToken();

        try {
            const response = await fetch(
                `/book/${encodeURIComponent(setting.slug)}`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                        ...(csrfToken.includes('=')
                            ? {}
                            : csrfToken
                              ? { 'X-CSRF-TOKEN': csrfToken }
                              : {}),
                    },
                    credentials: 'same-origin',
                    body: JSON.stringify({
                        service_id: selectedService.id,
                        date: selectedDate,
                        time: selectedSlot.start,
                        client_name: clientName.trim(),
                        client_phone: clientPhone.trim(),
                        client_email: clientEmail.trim() || null,
                        client_notes: clientNotes.trim() || null,
                        source_channel: sourceChannel,
                        idempotency_key: idempotencyKey,
                        company_website: honeypot,
                    }),
                },
            );

            const data = (await response.json().catch(() => null)) as {
                booking?: ConfirmedBooking;
                message?: string;
                errors?: Record<string, string[]>;
            } | null;

            if (!response.ok || !data?.booking) {
                if (response.status === 429) {
                    setFormError(
                        'Too many attempts right now. Please wait a few minutes and try again.',
                    );
                } else if (data?.errors?.slot?.[0]) {
                    setFormError(data.errors.slot[0]);
                    setStep(2);
                    void fetchSlots(selectedDate, selectedService.id, true);
                } else {
                    setFieldErrors(data?.errors ?? {});
                    setFormError(
                        data?.message ??
                            'Please check your details and try again.',
                    );
                }
                return;
            }

            setConfirmed(data.booking);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch {
            setFormError(
                'Network error while submitting your booking. Please try again.',
            );
        } finally {
            setSubmitting(false);
        }
    }

    async function handleCopyReference(code: string) {
        try {
            await navigator.clipboard.writeText(code);
            setCopiedRef(true);
            window.setTimeout(() => setCopiedRef(false), 1800);
        } catch {
            // Clipboard unavailable
        }
    }

    function handleBookAnother() {
        setConfirmed(null);
        setSelectedSlot(null);
        setClientNotes('');
        setFormError(null);
        setFieldErrors({});
        setIdempotencyKey(createIdempotencyKey());
        setStep(1);
    }

    const wrapperStyle = {
        '--booking-accent': accent,
        colorScheme: 'light',
    } as CSSProperties;

    if (status === 'not_found' || !organization || !setting) {
        return (
            <div
                className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-12 text-slate-900"
                style={wrapperStyle}
            >
                <Head title="Booking Link Not Found" />
                <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
                    <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                        <Calendar className="size-6" />
                    </div>
                    <h1 className="text-xl font-semibold text-slate-900">
                        Booking page not found
                    </h1>
                    <p className="mt-2 text-sm text-slate-600">
                        This booking link may have changed or is no longer
                        active. Please contact the business directly.
                    </p>
                </div>
            </div>
        );
    }

    if (status === 'paused') {
        return (
            <div
                className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-12 text-slate-900"
                style={wrapperStyle}
            >
                <Head title={`${organization.name} — Online Booking`} />
                <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
                    {organization.logoThumbUrl ? (
                        <img
                            src={organization.logoThumbUrl}
                            alt={organization.name}
                            className="mx-auto mb-4 size-16 rounded-2xl border border-slate-100 object-contain p-1"
                        />
                    ) : (
                        <div
                            className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl text-lg font-bold text-white"
                            style={{ backgroundColor: accent }}
                        >
                            {getInitials(organization.name)}
                        </div>
                    )}
                    <h1 className="text-xl font-semibold text-slate-900">
                        {organization.name}
                    </h1>
                    <p className="mt-2 text-sm text-slate-600">
                        Online booking is currently paused. Please reach out to
                        us directly to schedule your visit.
                    </p>
                    {organization.phone && (
                        <a
                            href={`tel:${organization.phone.replace(/[^\d+]/g, '')}`}
                            className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium text-white shadow-xs transition-opacity hover:opacity-90"
                            style={{ backgroundColor: accent }}
                        >
                            <Phone className="size-4" />
                            {formatPhPhoneDisplay(organization.phone)}
                        </a>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div
            className="min-h-dvh bg-slate-50 px-4 py-6 text-slate-900 sm:py-10"
            style={wrapperStyle}
        >
            <Head title={`${organization.name} — Book Online`} />

            <main
                className={`mx-auto w-full space-y-4 transition-[max-width] duration-200 ${
                    !confirmed && step === 2
                        ? 'max-w-xl md:max-w-3xl lg:max-w-4xl'
                        : 'max-w-xl'
                }`}
            >
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                    <div
                        className="h-1.5 w-full"
                        style={{ backgroundColor: accent }}
                    />
                    <div className="p-5 sm:p-6">
                        <div className="flex items-start gap-3.5">
                            {organization.logoThumbUrl ? (
                                <img
                                    src={organization.logoThumbUrl}
                                    alt={organization.name}
                                    className="size-13 shrink-0 rounded-xl border border-slate-100 bg-white object-contain p-1"
                                />
                            ) : (
                                <div
                                    className="flex size-13 shrink-0 items-center justify-center rounded-xl text-base font-bold text-white"
                                    style={{ backgroundColor: accent }}
                                >
                                    {getInitials(organization.name)}
                                </div>
                            )}
                            <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h1 className="truncate text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">
                                        {organization.name}
                                    </h1>
                                    {todayStatus && (
                                        <span
                                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                                todayStatus.isOpen
                                                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                                    : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'
                                            }`}
                                        >
                                            <span
                                                className={`size-1.5 rounded-full ${
                                                    todayStatus.isOpen
                                                        ? 'bg-emerald-500'
                                                        : 'bg-slate-400'
                                                }`}
                                            />
                                            {todayStatus.label}
                                        </span>
                                    )}
                                </div>
                                {setting.headline && (
                                    <p className="mt-1 text-sm font-medium text-slate-700">
                                        {setting.headline}
                                    </p>
                                )}
                                {setting.welcomeMessage && (
                                    <p className="mt-1 text-xs leading-relaxed text-slate-500">
                                        {setting.welcomeMessage}
                                    </p>
                                )}
                            </div>
                        </div>

                        {(organization.address || organization.phone) && (
                            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-500">
                                {organization.address && (
                                    <span className="inline-flex items-center gap-1.5">
                                        <MapPin className="size-3.5 shrink-0 text-slate-400" />
                                        {organization.address}
                                    </span>
                                )}
                                {organization.phone && (
                                    <a
                                        href={`tel:${organization.phone.replace(/[^\d+]/g, '')}`}
                                        className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900"
                                    >
                                        <Phone className="size-3.5 shrink-0 text-slate-400" />
                                        {formatPhPhoneDisplay(
                                            organization.phone,
                                        )}
                                    </a>
                                )}
                            </div>
                        )}
                    </div>
                </section>

                {confirmed ? (
                    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
                        <div className="text-center">
                            <div
                                className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full text-white shadow-sm"
                                style={{ backgroundColor: accent }}
                            >
                                <CheckCircle2 className="size-7" />
                            </div>
                            <span
                                className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                                    confirmed.status === 'confirmed'
                                        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                        : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                                }`}
                            >
                                {confirmed.status === 'confirmed'
                                    ? 'Booking Confirmed!'
                                    : 'Request Sent — Waiting for Confirmation'}
                            </span>
                            <h2 className="mt-3 text-xl font-semibold text-slate-900">
                                Thanks, {confirmed.client_name}
                            </h2>
                            <p className="mt-1 text-sm text-slate-600">
                                {confirmed.status === 'confirmed'
                                    ? 'Your slot is reserved. We look forward to seeing you.'
                                    : 'Our front desk will review your request and confirm shortly.'}
                            </p>
                        </div>

                        <div className="flex items-center justify-between rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3">
                            <div>
                                <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
                                    Reference Code
                                </p>
                                <p className="font-mono text-lg font-bold tracking-wider text-slate-900 tabular-nums">
                                    {confirmed.reference_code}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() =>
                                    void handleCopyReference(
                                        confirmed.reference_code,
                                    )
                                }
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                            >
                                {copiedRef ? (
                                    <>
                                        <Check className="size-3.5 text-emerald-600" />
                                        Copied
                                    </>
                                ) : (
                                    <>
                                        <Copy className="size-3.5" />
                                        Copy
                                    </>
                                )}
                            </button>
                        </div>

                        <div className="space-y-2.5 rounded-xl border border-slate-200 p-4 text-sm">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500">Service</span>
                                <span className="text-right font-medium text-slate-900">
                                    {confirmed.service_name}
                                </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500">Date</span>
                                <span className="text-right font-medium text-slate-900">
                                    {confirmed.date_label}
                                </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500">Time</span>
                                <span className="text-right font-medium text-slate-900 tabular-nums">
                                    {confirmed.time_label} (
                                    {confirmed.duration_minutes} min)
                                </span>
                            </div>
                            {confirmed.price_minor !== null && (
                                <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                                    <span className="text-slate-500">
                                        Standard Rate
                                    </span>
                                    <span className="font-semibold text-slate-900 tabular-nums">
                                        {formatCurrency(
                                            confirmed.price_minor,
                                            currency,
                                        )}
                                    </span>
                                </div>
                            )}
                        </div>

                        {confirmed.confirmation_note && (
                            <div className="rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
                                {confirmed.confirmation_note}
                            </div>
                        )}

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <a
                                href={confirmed.google_calendar_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
                            >
                                <CalendarPlus className="size-4" />
                                Google Calendar
                                <ExternalLink className="size-3 text-slate-400" />
                            </a>
                            <a
                                href={confirmed.ics_url}
                                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
                            >
                                <CalendarCheck2 className="size-4" />
                                Download .ics
                            </a>
                        </div>

                        {confirmed.intake_url && (
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                                <div className="flex items-start gap-3">
                                    <FileText className="mt-0.5 size-5 shrink-0 text-emerald-700" />
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold text-emerald-950">
                                            Save time at the front desk
                                        </p>
                                        <p className="mt-0.5 text-xs text-emerald-800">
                                            Fill out your intake form now before
                                            you arrive.
                                        </p>
                                        <a
                                            href={confirmed.intake_url}
                                            className="mt-2.5 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                                            style={{ backgroundColor: accent }}
                                        >
                                            Fill Out Intake Form
                                            <ChevronRight className="size-3.5" />
                                        </a>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                            {organization.phone && (
                                <a
                                    href={`tel:${organization.phone.replace(/[^\d+]/g, '')}`}
                                    className="text-xs font-medium text-slate-600 hover:text-slate-900"
                                >
                                    Contact {organization.name}
                                </a>
                            )}
                            <button
                                type="button"
                                onClick={handleBookAnother}
                                className="text-xs font-semibold hover:underline"
                                style={{ color: accent }}
                            >
                                Book another visit
                            </button>
                        </div>
                    </section>
                ) : (
                    <>
                        <nav
                            aria-label="Booking progress"
                            className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-3 py-2.5 shadow-2xs"
                        >
                            {(
                                [
                                    { n: 1, label: 'Service' },
                                    { n: 2, label: 'Date & Time' },
                                    { n: 3, label: 'Details' },
                                ] as const
                            ).map((item, idx) => {
                                const isActive = step === item.n;
                                const isDone = step > item.n;
                                const canJump =
                                    item.n === 1 ||
                                    (item.n === 2 &&
                                        selectedService !== null) ||
                                    (item.n === 3 &&
                                        selectedService !== null &&
                                        selectedSlot !== null);

                                return (
                                    <div
                                        key={item.n}
                                        className="flex flex-1 items-center"
                                    >
                                        <button
                                            type="button"
                                            disabled={!canJump}
                                            onClick={() => setStep(item.n)}
                                            className={`flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                                                isActive
                                                    ? 'text-slate-900'
                                                    : isDone
                                                      ? 'text-emerald-700 hover:bg-slate-50'
                                                      : 'text-slate-400'
                                            }`}
                                        >
                                            <span
                                                className="flex size-5 items-center justify-center rounded-full text-[11px] font-bold"
                                                style={
                                                    isActive || isDone
                                                        ? {
                                                              backgroundColor:
                                                                  accent,
                                                              color: '#ffffff',
                                                          }
                                                        : {
                                                              backgroundColor:
                                                                  '#e2e8f0',
                                                              color: '#64748b',
                                                          }
                                                }
                                            >
                                                {isDone ? (
                                                    <Check className="size-3" />
                                                ) : (
                                                    item.n
                                                )}
                                            </span>
                                            <span className="truncate">
                                                {item.label}
                                            </span>
                                        </button>
                                        {idx < 2 && (
                                            <div className="mx-1 h-px w-3 shrink-0 bg-slate-200 sm:w-6" />
                                        )}
                                    </div>
                                );
                            })}
                        </nav>

                        {step === 1 && (
                            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
                                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                    <h2 className="text-base font-semibold text-slate-900">
                                        1. Pick a service
                                    </h2>
                                    {services.length > 3 && (
                                        <div className="relative">
                                            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-slate-400" />
                                            <input
                                                type="text"
                                                value={serviceSearch}
                                                onChange={(e) =>
                                                    setServiceSearch(
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder="Search services..."
                                                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pr-8 pl-8 text-sm text-slate-900 outline-none focus:border-slate-400 focus:bg-white sm:w-56"
                                            />
                                            {serviceSearch && (
                                                <button
                                                    type="button"
                                                    aria-label="Clear search"
                                                    onClick={() =>
                                                        setServiceSearch('')
                                                    }
                                                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                                >
                                                    <X className="size-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {services.length > 0 &&
                                    serviceCategories.length >= 2 && (
                                        <div className="mt-3.5 flex gap-1.5 overflow-x-auto pb-1">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setSelectedCategory(
                                                        '__all__',
                                                    )
                                                }
                                                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                                                    selectedCategory ===
                                                    '__all__'
                                                        ? 'text-white shadow-2xs'
                                                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                                                }`}
                                                style={
                                                    selectedCategory ===
                                                    '__all__'
                                                        ? {
                                                              backgroundColor:
                                                                  accent,
                                                          }
                                                        : undefined
                                                }
                                            >
                                                All
                                                <span
                                                    className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                                                        selectedCategory ===
                                                        '__all__'
                                                            ? 'bg-white/20 text-white'
                                                            : 'bg-white text-slate-600'
                                                    }`}
                                                >
                                                    {services.length}
                                                </span>
                                            </button>
                                            {serviceCategories.map((cat) => {
                                                const active =
                                                    selectedCategory ===
                                                    cat.name;
                                                return (
                                                    <button
                                                        key={cat.name}
                                                        type="button"
                                                        onClick={() =>
                                                            setSelectedCategory(
                                                                cat.name,
                                                            )
                                                        }
                                                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                                                            active
                                                                ? 'text-white shadow-2xs'
                                                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                                                        }`}
                                                        style={
                                                            active
                                                                ? {
                                                                      backgroundColor:
                                                                          accent,
                                                                  }
                                                                : undefined
                                                        }
                                                    >
                                                        {cat.name}
                                                        <span
                                                            className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                                                                active
                                                                    ? 'bg-white/20 text-white'
                                                                    : 'bg-white text-slate-600'
                                                            }`}
                                                        >
                                                            {cat.count}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}

                                {services.length === 0 ? (
                                    <div className="mt-5 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
                                        <p className="text-sm font-medium text-slate-700">
                                            No services are open for online
                                            booking right now.
                                        </p>
                                        <p className="mt-1 text-xs text-slate-500">
                                            Please call or message us to book an
                                            appointment.
                                        </p>
                                        {organization.phone && (
                                            <a
                                                href={`tel:${organization.phone.replace(/[^\d+]/g, '')}`}
                                                className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white"
                                                style={{
                                                    backgroundColor: accent,
                                                }}
                                            >
                                                <Phone className="size-3.5" />
                                                {formatPhPhoneDisplay(
                                                    organization.phone,
                                                )}
                                            </a>
                                        )}
                                    </div>
                                ) : filteredServices.length === 0 ? (
                                    <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
                                        <p className="text-sm font-medium text-slate-700">
                                            No matching services found.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setServiceSearch('');
                                                setSelectedCategory('__all__');
                                            }}
                                            className="mt-2.5 inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                        >
                                            Clear filters
                                        </button>
                                    </div>
                                ) : selectedCategory !== '__all__' ||
                                  filteredServices.length <= 8 ? (
                                    <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                        {filteredServices.map((service) => {
                                            const isSelected =
                                                selectedServiceId ===
                                                service.id;
                                            const showCategoryBadge =
                                                selectedCategory ===
                                                    '__all__' &&
                                                serviceCategories.length >= 2 &&
                                                Boolean(
                                                    service.category?.trim(),
                                                );

                                            return (
                                                <button
                                                    key={service.id}
                                                    type="button"
                                                    onClick={() =>
                                                        handlePickService(
                                                            service,
                                                        )
                                                    }
                                                    className={`flex min-h-[72px] w-full flex-col justify-between gap-2.5 rounded-xl border p-3.5 text-left transition-all hover:border-slate-300 hover:bg-slate-50/70 ${
                                                        isSelected
                                                            ? 'ring-1 ring-emerald-500/30'
                                                            : 'border-slate-200'
                                                    }`}
                                                    style={
                                                        isSelected
                                                            ? {
                                                                  borderColor:
                                                                      accent,
                                                              }
                                                            : undefined
                                                    }
                                                >
                                                    <div className="min-w-0">
                                                        <div className="flex items-start justify-between gap-2">
                                                            <p className="text-sm leading-snug font-semibold text-slate-900">
                                                                {service.name}
                                                            </p>
                                                            <ChevronRight className="mt-0.5 size-4 shrink-0 text-slate-400" />
                                                        </div>
                                                        {service.description && (
                                                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                                                                {
                                                                    service.description
                                                                }
                                                            </p>
                                                        )}
                                                    </div>
                                                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
                                                                <Clock className="size-3" />
                                                                {
                                                                    service.durationMinutes
                                                                }{' '}
                                                                min
                                                            </span>
                                                            {showCategoryBadge && (
                                                                <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                                                                    {service.category?.trim()}
                                                                </span>
                                                            )}
                                                        </div>
                                                        {showPrices && (
                                                            <span className="text-sm font-semibold text-slate-900 tabular-nums">
                                                                {formatCurrency(
                                                                    service.priceMinor,
                                                                    currency,
                                                                )}
                                                            </span>
                                                        )}
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="mt-4 space-y-3">
                                        {groupedServices.map(
                                            ([category, items]) => {
                                                const isCollapsed =
                                                    collapsedCategories[
                                                        category
                                                    ] === true;
                                                return (
                                                    <div
                                                        key={category}
                                                        className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50/40"
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setCollapsedCategories(
                                                                    (prev) => ({
                                                                        ...prev,
                                                                        [category]:
                                                                            !prev[
                                                                                category
                                                                            ],
                                                                    }),
                                                                )
                                                            }
                                                            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-slate-100/70"
                                                        >
                                                            <span className="text-xs font-semibold text-slate-700">
                                                                {category}{' '}
                                                                <span className="font-normal text-slate-400 tabular-nums">
                                                                    (
                                                                    {
                                                                        items.length
                                                                    }
                                                                    )
                                                                </span>
                                                            </span>
                                                            <ChevronDown
                                                                className={`size-4 text-slate-400 transition-transform ${
                                                                    isCollapsed
                                                                        ? '-rotate-90'
                                                                        : ''
                                                                }`}
                                                            />
                                                        </button>
                                                        {!isCollapsed && (
                                                            <div className="grid grid-cols-1 gap-2.5 border-t border-slate-200/80 bg-white p-3 sm:grid-cols-2">
                                                                {items.map(
                                                                    (
                                                                        service,
                                                                    ) => {
                                                                        const isSelected =
                                                                            selectedServiceId ===
                                                                            service.id;
                                                                        return (
                                                                            <button
                                                                                key={
                                                                                    service.id
                                                                                }
                                                                                type="button"
                                                                                onClick={() =>
                                                                                    handlePickService(
                                                                                        service,
                                                                                    )
                                                                                }
                                                                                className={`flex min-h-[70px] w-full flex-col justify-between gap-2 rounded-xl border p-3.5 text-left transition-all hover:border-slate-300 hover:bg-slate-50/70 ${
                                                                                    isSelected
                                                                                        ? 'ring-1 ring-emerald-500/30'
                                                                                        : 'border-slate-200'
                                                                                }`}
                                                                                style={
                                                                                    isSelected
                                                                                        ? {
                                                                                              borderColor:
                                                                                                  accent,
                                                                                          }
                                                                                        : undefined
                                                                                }
                                                                            >
                                                                                <div className="min-w-0">
                                                                                    <div className="flex items-start justify-between gap-2">
                                                                                        <p className="text-sm leading-snug font-semibold text-slate-900">
                                                                                            {
                                                                                                service.name
                                                                                            }
                                                                                        </p>
                                                                                        <ChevronRight className="mt-0.5 size-4 shrink-0 text-slate-400" />
                                                                                    </div>
                                                                                    {service.description && (
                                                                                        <p className="mt-1 line-clamp-2 text-xs text-slate-500">
                                                                                            {
                                                                                                service.description
                                                                                            }
                                                                                        </p>
                                                                                    )}
                                                                                </div>
                                                                                <div className="flex items-center justify-between gap-2">
                                                                                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
                                                                                        <Clock className="size-3" />
                                                                                        {
                                                                                            service.durationMinutes
                                                                                        }{' '}
                                                                                        min
                                                                                    </span>
                                                                                    {showPrices && (
                                                                                        <span className="text-sm font-semibold text-slate-900 tabular-nums">
                                                                                            {formatCurrency(
                                                                                                service.priceMinor,
                                                                                                currency,
                                                                                            )}
                                                                                        </span>
                                                                                    )}
                                                                                </div>
                                                                            </button>
                                                                        );
                                                                    },
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            },
                                        )}
                                    </div>
                                )}
                            </section>
                        )}

                        {step === 2 && selectedService && (
                            <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
                                    <div className="min-w-0">
                                        <p className="truncate font-semibold text-slate-900">
                                            {selectedService.name}
                                        </p>
                                        <p className="text-slate-500 tabular-nums">
                                            {selectedService.durationMinutes}{' '}
                                            min
                                            {showPrices
                                                ? ` · ${formatCurrency(selectedService.priceMinor, currency)}`
                                                : ''}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => setStep(1)}
                                        className="shrink-0 font-semibold hover:underline"
                                        style={{ color: accent }}
                                    >
                                        Change service
                                    </button>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h2 className="text-base font-semibold text-slate-900">
                                        2. Pick date &amp; time
                                    </h2>
                                    <span className="text-xs text-slate-400">
                                        Times shown in {organization.timezone}
                                    </span>
                                </div>

                                {formError && (
                                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
                                        {formError}
                                    </div>
                                )}

                                <div className="grid grid-cols-1 gap-6 md:grid-cols-[1.12fr_1fr] md:divide-x md:divide-slate-100">
                                    <div className="min-w-0">
                                        <PublicMonthCalendar
                                            dates={dates}
                                            selectedDate={selectedDate}
                                            todayDate={todayDate}
                                            maxAdvanceDate={maxAdvanceDate}
                                            accentColor={accent}
                                            onSelectDate={(nextDate) => {
                                                setFormError(null);
                                                setSelectedDate(nextDate);
                                                if (
                                                    typeof window !==
                                                        'undefined' &&
                                                    window.innerWidth < 768
                                                ) {
                                                    window.requestAnimationFrame(
                                                        () => {
                                                            slotsPanelRef.current?.scrollIntoView(
                                                                {
                                                                    behavior:
                                                                        'smooth',
                                                                    block: 'nearest',
                                                                },
                                                            );
                                                        },
                                                    );
                                                }
                                            }}
                                        />
                                    </div>

                                    <div
                                        ref={slotsPanelRef}
                                        className="min-w-0 space-y-3.5 border-t border-slate-100 pt-4 md:border-t-0 md:pt-0 md:pl-6"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="text-sm font-semibold text-slate-900">
                                                {selectedDate
                                                    ? parseDateParts(
                                                          selectedDate,
                                                      ).fullLabel
                                                    : 'Select a date'}
                                            </p>
                                            {!loadingSlots &&
                                                groupedSlots.length > 0 && (
                                                    <span className="text-xs text-slate-400 tabular-nums">
                                                        {groupedSlots.reduce(
                                                            (sum, g) =>
                                                                sum +
                                                                g.items.length,
                                                            0,
                                                        )}{' '}
                                                        open
                                                    </span>
                                                )}
                                        </div>

                                        {loadingSlots ? (
                                            <div className="grid grid-cols-3 gap-2">
                                                {Array.from({ length: 9 }).map(
                                                    (_, i) => (
                                                        <div
                                                            key={i}
                                                            className="h-11 animate-pulse rounded-xl bg-slate-100"
                                                        />
                                                    ),
                                                )}
                                            </div>
                                        ) : groupedSlots.length === 0 ? (
                                            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center">
                                                <p className="text-sm font-medium text-slate-700">
                                                    No open slots on this date.
                                                </p>
                                                <p className="mt-1 text-xs text-slate-500">
                                                    Try another highlighted day
                                                    on the calendar.
                                                </p>
                                                {nextAvailable && (
                                                    <button
                                                        type="button"
                                                        onClick={
                                                            handleJumpToNextAvailable
                                                        }
                                                        className="mt-3.5 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                                                        style={{
                                                            backgroundColor:
                                                                accent,
                                                        }}
                                                    >
                                                        <Sparkles className="size-3.5" />
                                                        Next available:{' '}
                                                        {
                                                            nextAvailable.date_label
                                                        }
                                                        , {nextAvailable.label}
                                                    </button>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="max-h-[340px] space-y-4 overflow-y-auto pr-0.5">
                                                {groupedSlots.map((group) => (
                                                    <div
                                                        key={group.key}
                                                        className="space-y-2"
                                                    >
                                                        <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                                                            {group.label}
                                                        </p>
                                                        <div className="grid grid-cols-3 gap-2">
                                                            {group.items.map(
                                                                (slot) => (
                                                                    <button
                                                                        key={
                                                                            slot.start
                                                                        }
                                                                        type="button"
                                                                        onClick={() =>
                                                                            handlePickSlot(
                                                                                slot,
                                                                            )
                                                                        }
                                                                        className="flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 tabular-nums transition-all hover:border-slate-400 hover:bg-slate-50 active:scale-[0.98]"
                                                                    >
                                                                        {
                                                                            slot.label
                                                                        }
                                                                    </button>
                                                                ),
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </section>
                        )}

                        {step === 3 && selectedService && selectedSlot && (
                            <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
                                <div className="space-y-2 rounded-xl bg-slate-50 p-3.5 text-xs">
                                    <div className="flex items-center justify-between gap-2">
                                        <div>
                                            <p className="text-sm font-semibold text-slate-900">
                                                {selectedService.name}
                                            </p>
                                            <p className="text-slate-600 tabular-nums">
                                                {
                                                    parseDateParts(selectedDate)
                                                        .fullLabel
                                                }{' '}
                                                · {selectedSlot.label} (
                                                {
                                                    selectedService.durationMinutes
                                                }{' '}
                                                min)
                                            </p>
                                        </div>
                                        <div className="text-right">
                                            {showPrices && (
                                                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                                                    {formatCurrency(
                                                        selectedService.priceMinor,
                                                        currency,
                                                    )}
                                                </p>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => setStep(2)}
                                                className="font-semibold hover:underline"
                                                style={{ color: accent }}
                                            >
                                                Change time
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                <form
                                    onSubmit={handleSubmit}
                                    className="space-y-4"
                                >
                                    <div className="flex items-center justify-between">
                                        <h2 className="text-base font-semibold text-slate-900">
                                            3. Your details
                                        </h2>
                                        <button
                                            type="button"
                                            onClick={() => setStep(2)}
                                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
                                        >
                                            <ChevronLeft className="size-3.5" />
                                            Back
                                        </button>
                                    </div>

                                    {formError && (
                                        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                                            {formError}
                                        </div>
                                    )}

                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor="ob-name"
                                            className="block text-xs font-semibold text-slate-700"
                                        >
                                            Full Name{' '}
                                            <span className="text-red-500">
                                                *
                                            </span>
                                        </label>
                                        <input
                                            id="ob-name"
                                            type="text"
                                            value={clientName}
                                            onChange={(e) =>
                                                setClientName(e.target.value)
                                            }
                                            placeholder="e.g. Maria Santos"
                                            autoComplete="name"
                                            required
                                            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base text-slate-900 outline-none focus:border-slate-400 md:text-sm"
                                        />
                                        {fieldErrors.client_name && (
                                            <p className="text-xs text-red-600">
                                                {fieldErrors.client_name[0]}
                                            </p>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor="ob-phone"
                                            className="block text-xs font-semibold text-slate-700"
                                        >
                                            Mobile Number{' '}
                                            <span className="text-red-500">
                                                *
                                            </span>
                                        </label>
                                        <input
                                            id="ob-phone"
                                            type="tel"
                                            inputMode="tel"
                                            value={clientPhone}
                                            onChange={(e) =>
                                                setClientPhone(
                                                    formatPhPhoneInput(
                                                        e.target.value,
                                                    ),
                                                )
                                            }
                                            placeholder="0917 123 4567"
                                            autoComplete="tel"
                                            required
                                            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base text-slate-900 outline-none focus:border-slate-400 md:text-sm"
                                        />
                                        {fieldErrors.client_phone && (
                                            <p className="text-xs text-red-600">
                                                {fieldErrors.client_phone[0]}
                                            </p>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor="ob-email"
                                            className="block text-xs font-semibold text-slate-700"
                                        >
                                            Email Address{' '}
                                            {requireEmail ? (
                                                <span className="text-red-500">
                                                    *
                                                </span>
                                            ) : (
                                                <span className="font-normal text-slate-400">
                                                    (Optional — for calendar
                                                    invite)
                                                </span>
                                            )}
                                        </label>
                                        <input
                                            id="ob-email"
                                            type="email"
                                            value={clientEmail}
                                            onChange={(e) =>
                                                setClientEmail(e.target.value)
                                            }
                                            placeholder="you@example.com"
                                            autoComplete="email"
                                            required={requireEmail}
                                            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base text-slate-900 outline-none focus:border-slate-400 md:text-sm"
                                        />
                                        {fieldErrors.client_email && (
                                            <p className="text-xs text-red-600">
                                                {fieldErrors.client_email[0]}
                                            </p>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label
                                            htmlFor="ob-notes"
                                            className="block text-xs font-semibold text-slate-700"
                                        >
                                            Note or Concern{' '}
                                            <span className="font-normal text-slate-400">
                                                (Optional)
                                            </span>
                                        </label>
                                        <textarea
                                            id="ob-notes"
                                            rows={3}
                                            maxLength={500}
                                            value={clientNotes}
                                            onChange={(e) =>
                                                setClientNotes(e.target.value)
                                            }
                                            placeholder="Anything our team should know before your visit..."
                                            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base text-slate-900 outline-none focus:border-slate-400 md:text-sm"
                                        />
                                    </div>

                                    {/* Offscreen honeypot anti-spam field */}
                                    <div
                                        aria-hidden="true"
                                        className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden opacity-0"
                                    >
                                        <label htmlFor="company_website">
                                            Company Website
                                        </label>
                                        <input
                                            id="company_website"
                                            name="company_website"
                                            type="text"
                                            tabIndex={-1}
                                            autoComplete="off"
                                            value={honeypot}
                                            onChange={(e) =>
                                                setHoneypot(e.target.value)
                                            }
                                        />
                                    </div>

                                    <button
                                        type="submit"
                                        disabled={submitting}
                                        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60"
                                        style={{ backgroundColor: accent }}
                                    >
                                        {submitting && (
                                            <Loader2 className="size-4 animate-spin" />
                                        )}
                                        {isInstant
                                            ? 'Confirm Booking'
                                            : 'Request Appointment'}
                                    </button>
                                </form>
                            </section>
                        )}
                    </>
                )}

                <footer className="pt-2 pb-4 text-center text-[11px] text-slate-400">
                    Booking powered by{' '}
                    <a
                        href="https://folixdesk.com?utm_source=booking&utm_medium=referral"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-slate-500 hover:text-slate-700"
                    >
                        Folix Desk
                    </a>
                </footer>
            </main>
        </div>
    );
}
