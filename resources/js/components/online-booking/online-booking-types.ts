export type WeeklyHourRule = {
    enabled: boolean;
    start: string;
    end: string;
    break_start: string | null;
    break_end: string | null;
};

export type WeeklyHoursMap = Record<string, WeeklyHourRule>;

export type OnlineBookingSettingData = {
    is_enabled: boolean;
    slug: string;
    booking_mode: 'request' | 'instant';
    headline: string;
    welcome_message: string;
    accent_color: string;
    weekly_hours: WeeklyHoursMap;
    blocked_dates: string[];
    slot_interval_minutes: number;
    default_duration_minutes: number;
    buffer_minutes: number;
    allow_overlapping_bookings: boolean;
    notify_missed_bookings: boolean;
    missed_grace_minutes: number;
    max_concurrent_bookings: number;
    min_lead_time_minutes: number;
    max_advance_days: number;
    show_prices: boolean;
    require_email: boolean;
    link_intake_form: boolean;
    notification_email: string;
    custom_reply_template: string;
    confirmation_note: string;
};

export type OnlineBookingRequestItem = {
    id: string;
    reference_code: string;
    service_id: string | null;
    service_name: string;
    service_price_minor: number | null;
    duration_minutes: number;
    appointment_id: string | null;
    client_name: string;
    client_phone: string;
    client_email: string | null;
    client_notes: string | null;
    requested_date: string;
    requested_time: string;
    date_label: string;
    time_label: string;
    day_tag: 'Today' | 'Tomorrow' | null;
    status:
        | 'pending'
        | 'confirmed'
        | 'rescheduled'
        | 'expired'
        | 'declined'
        | 'cancelled';
    appointment_status?: string | null;
    is_past_due?: boolean;
    expired_at?: string | null;
    staff_note: string | null;
    source_channel: string | null;
    has_conflict: boolean;
    conflict_type: 'none' | 'overlap' | 'buffer';
    conflict_message: string | null;
    conflict_gap_minutes: number | null;
    created_at: string | null;
    handled_at: string | null;
    replies: {
        confirm_text: string;
        reschedule_text: string;
        decline_text: string;
        rebook_text: string;
        active_text: string;
    };
};

export type OnlineBookingServiceRow = {
    id: string;
    name: string;
    category: string | null;
    is_active: boolean;
    default_price_minor: number;
    default_duration_minutes: number | null;
    is_bookable_online: boolean;
    booking_duration_minutes: number | null;
};

export type BookingSlotOption = {
    start: string;
    end: string;
    label: string;
    period: 'morning' | 'afternoon' | 'evening';
    start_iso: string;
    remaining: number;
    available: boolean;
};

export type OnlineBookingChecklistStep = {
    key: string;
    label: string;
    detail: string;
    required: boolean;
    completed: boolean;
    tab: 'settings' | 'share';
    sectionId: string | null;
};

export type OnlineBookingSetupChecklist = {
    completedCount: number;
    totalRequiredCount: number;
    isReady: boolean;
    bookableServicesCount: number;
    activeServicesCount: number;
    openDaysCount: number;
    hasReceivedBookings: boolean;
    steps: OnlineBookingChecklistStep[];
};

export const WEEKDAY_LABELS: Array<{ key: string; label: string }> = [
    { key: 'mon', label: 'Monday' },
    { key: 'tue', label: 'Tuesday' },
    { key: 'wed', label: 'Wednesday' },
    { key: 'thu', label: 'Thursday' },
    { key: 'fri', label: 'Friday' },
    { key: 'sat', label: 'Saturday' },
    { key: 'sun', label: 'Sunday' },
];

export const ACCENT_SWATCHES = [
    { value: '#059669', label: 'Emerald' },
    { value: '#0f766e', label: 'Teal' },
    { value: '#1d4ed8', label: 'Blue' },
    { value: '#4338ca', label: 'Indigo' },
    { value: '#be123c', label: 'Rose' },
    { value: '#0f172a', label: 'Slate' },
];

export const SOURCE_LABELS: Record<string, string> = {
    fb: 'Facebook',
    ig: 'Instagram',
    sms: 'SMS',
    viber: 'Viber',
    qr: 'QR Card',
    direct: 'Direct',
};

export function formatBookingMoney(
    minor: number | null,
    currency: string,
): string {
    if (minor === null) {
        return '—';
    }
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

export function bookingStatusClass(
    status: OnlineBookingRequestItem['status'],
): string {
    switch (status) {
        case 'pending':
            return 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300';
        case 'confirmed':
            return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
        case 'rescheduled':
            return 'border-sky-500/30 bg-sky-500/15 text-sky-700 dark:text-sky-300';
        case 'expired':
            return 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300';
        case 'declined':
        case 'cancelled':
            return 'border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300';
    }
}
