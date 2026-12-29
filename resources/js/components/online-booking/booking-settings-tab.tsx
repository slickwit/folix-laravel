import {
    CalendarOff,
    CheckCircle2,
    ListChecks,
    Loader2,
    Plus,
    RotateCcw,
    Save,
    X,
    XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import {
    checkSlug as checkSlugRoute,
    updateServices as updateServicesRoute,
    updateSettings as updateSettingsRoute,
} from '@/actions/App/Http/Controllers/Workspace/OnlineBookingController';
import {
    ACCENT_SWATCHES,
    formatBookingMoney,
    WEEKDAY_LABELS,
    type OnlineBookingServiceRow,
    type OnlineBookingSettingData,
    type WeeklyHoursMap,
} from '@/components/online-booking/online-booking-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { patchJson } from '@/lib/csrf-fetch';

type BookingSettingsTabProps = {
    initialSetting: OnlineBookingSettingData;
    initialServices: OnlineBookingServiceRow[];
    currency: string;
    onDraftStatusChange?: (state: {
        dirty: boolean;
        draftEnabled: boolean;
    }) => void;
    onSaved: (slug: string, bookingUrl: string, isEnabled: boolean) => void;
};

function cloneSetting(
    setting: OnlineBookingSettingData,
): OnlineBookingSettingData {
    const clonedHours: WeeklyHoursMap = {};
    for (const [key, rule] of Object.entries(setting.weekly_hours)) {
        clonedHours[key] = { ...rule };
    }
    return {
        ...setting,
        weekly_hours: clonedHours,
        blocked_dates: [...setting.blocked_dates].sort(),
    };
}

function serializeSetting(setting: OnlineBookingSettingData): string {
    const orderedHours: WeeklyHoursMap = {};
    for (const { key } of WEEKDAY_LABELS) {
        const rule = setting.weekly_hours[key];
        if (rule) {
            orderedHours[key] = {
                enabled: Boolean(rule.enabled),
                start: rule.start,
                end: rule.end,
                break_start: rule.break_start || null,
                break_end: rule.break_end || null,
            };
        }
    }
    return JSON.stringify({
        ...setting,
        slug: setting.slug.trim().toLowerCase(),
        accent_color: setting.accent_color.trim().toLowerCase(),
        weekly_hours: orderedHours,
        blocked_dates: [...setting.blocked_dates].sort(),
    });
}

function serializeServices(rows: OnlineBookingServiceRow[]): string {
    return JSON.stringify(
        rows.map((item) => ({
            id: item.id,
            is_bookable_online: Boolean(item.is_bookable_online),
            booking_duration_minutes: item.booking_duration_minutes ?? null,
        })),
    );
}

function formatAdvanceDaysReadout(days: number): string {
    if (days <= 14) {
        return `${days} day${days === 1 ? '' : 's'} (~${Math.max(1, Math.round(days / 7))} wk)`;
    }
    const months = Math.round((days / 30) * 10) / 10;
    return `${days} days (~${months} month${months === 1 ? '' : 's'})`;
}

export function BookingSettingsTab({
    initialSetting,
    initialServices,
    currency,
    onDraftStatusChange,
    onSaved,
}: BookingSettingsTabProps) {
    const [savedSetting, setSavedSetting] = useState<OnlineBookingSettingData>(
        () => cloneSetting(initialSetting),
    );
    const [form, setForm] = useState<OnlineBookingSettingData>(() =>
        cloneSetting(initialSetting),
    );
    const [savedServices, setSavedServices] = useState<
        OnlineBookingServiceRow[]
    >(() => initialServices.map((item) => ({ ...item })));
    const [services, setServices] = useState<OnlineBookingServiceRow[]>(() =>
        initialServices.map((item) => ({ ...item })),
    );

    const [blockedDateInput, setBlockedDateInput] = useState('');
    const [savingSettings, setSavingSettings] = useState(false);
    const [savingServices, setSavingServices] = useState(false);
    const [slugState, setSlugState] = useState<{
        checking: boolean;
        available: boolean;
        reason: string | null;
    }>({ checking: false, available: true, reason: null });

    const isSettingsDirty = useMemo(
        () => serializeSetting(form) !== serializeSetting(savedSetting),
        [form, savedSetting],
    );
    const isServicesDirty = useMemo(
        () => serializeServices(services) !== serializeServices(savedServices),
        [savedServices, services],
    );
    const isAnyDirty = isSettingsDirty || isServicesDirty;
    const isEnableStateDirty = form.is_enabled !== savedSetting.is_enabled;

    useEffect(() => {
        onDraftStatusChange?.({
            dirty: isAnyDirty,
            draftEnabled: form.is_enabled,
        });
    }, [form.is_enabled, isAnyDirty, onDraftStatusChange]);

    useEffect(() => {
        const trimmed = form.slug.trim().toLowerCase();
        if (trimmed === savedSetting.slug) {
            setSlugState({ checking: false, available: true, reason: null });
            return;
        }
        const timer = window.setTimeout(() => {
            setSlugState((prev) => ({ ...prev, checking: true }));
            void (async () => {
                try {
                    const response = await fetch(
                        `${checkSlugRoute.url()}?slug=${encodeURIComponent(trimmed)}`,
                        {
                            headers: { Accept: 'application/json' },
                            credentials: 'same-origin',
                        },
                    );
                    if (!response.ok) {
                        setSlugState({
                            checking: false,
                            available: false,
                            reason: 'Could not verify slug.',
                        });
                        return;
                    }
                    const data = (await response.json()) as {
                        available: boolean;
                        reason: string | null;
                    };
                    setSlugState({
                        checking: false,
                        available: data.available,
                        reason: data.reason,
                    });
                } catch {
                    setSlugState({
                        checking: false,
                        available: false,
                        reason: 'Network error while checking slug.',
                    });
                }
            })();
        }, 350);

        return () => window.clearTimeout(timer);
    }, [form.slug, savedSetting.slug]);

    function updateDay(
        key: string,
        patch: Partial<WeeklyHoursMap[string]>,
    ): void {
        setForm((prev) => ({
            ...prev,
            weekly_hours: {
                ...prev.weekly_hours,
                [key]: {
                    ...prev.weekly_hours[key],
                    ...patch,
                },
            },
        }));
    }

    function applyMondayToWeekdays(): void {
        const monday = form.weekly_hours.mon;
        if (!monday) {
            return;
        }
        const targetKeys = ['tue', 'wed', 'thu', 'fri'] as const;
        const alreadyMatches = targetKeys.every((key) => {
            const current = form.weekly_hours[key];
            return (
                current &&
                current.enabled === monday.enabled &&
                current.start === monday.start &&
                current.end === monday.end &&
                (current.break_start || null) ===
                    (monday.break_start || null) &&
                (current.break_end || null) === (monday.break_end || null)
            );
        });

        if (alreadyMatches) {
            toast.info("Tue–Fri already match Monday's hours.");
            return;
        }

        setForm((prev) => {
            const nextHours: WeeklyHoursMap = {};
            for (const [k, rule] of Object.entries(prev.weekly_hours)) {
                nextHours[k] = { ...rule };
            }
            for (const key of targetKeys) {
                nextHours[key] = {
                    enabled: monday.enabled,
                    start: monday.start,
                    end: monday.end,
                    break_start: monday.break_start || null,
                    break_end: monday.break_end || null,
                };
            }
            return { ...prev, weekly_hours: nextHours };
        });

        toast.success(
            "Applied Monday's hours to Tue–Fri. Click Save Settings to keep changes.",
        );
    }

    function addBlockedDate(): void {
        if (
            !blockedDateInput ||
            !/^\d{4}-\d{2}-\d{2}$/.test(blockedDateInput)
        ) {
            return;
        }
        if (form.blocked_dates.includes(blockedDateInput)) {
            return;
        }
        setForm((prev) => ({
            ...prev,
            blocked_dates: [...prev.blocked_dates, blockedDateInput].sort(),
        }));
        setBlockedDateInput('');
    }

    function removeBlockedDate(date: string): void {
        setForm((prev) => ({
            ...prev,
            blocked_dates: prev.blocked_dates.filter((item) => item !== date),
        }));
    }

    function handleDiscardChanges(): void {
        setForm(cloneSetting(savedSetting));
        setServices(savedServices.map((item) => ({ ...item })));
        toast.info('Discarded unsaved changes.');
    }

    async function persistSettings(): Promise<boolean> {
        setSavingSettings(true);
        const normalizedSlug = form.slug.trim().toLowerCase();
        const result = await patchJson<{
            message: string;
            slug: string;
            bookingUrl: string;
        }>(updateSettingsRoute.url(), {
            ...form,
            slug: normalizedSlug,
        });
        setSavingSettings(false);

        if (!result.ok || !result.data) {
            const firstErr = Object.values(result.errors)[0]?.[0];
            toast.error(
                firstErr ?? result.message ?? 'Could not save settings.',
            );
            return false;
        }

        const nextSaved = cloneSetting({
            ...form,
            slug: result.data.slug,
        });
        setSavedSetting(nextSaved);
        setForm(cloneSetting(nextSaved));
        onSaved(result.data.slug, result.data.bookingUrl, nextSaved.is_enabled);
        return true;
    }

    async function persistServices(): Promise<boolean> {
        setSavingServices(true);
        const result = await patchJson<{ message: string }>(
            updateServicesRoute.url(),
            {
                services: services.map((item) => ({
                    id: item.id,
                    is_bookable_online: item.is_bookable_online,
                    booking_duration_minutes: item.booking_duration_minutes,
                })),
            },
        );
        setSavingServices(false);

        if (!result.ok) {
            toast.error(result.message ?? 'Could not update services.');
            return false;
        }

        setSavedServices(services.map((item) => ({ ...item })));
        return true;
    }

    async function handleSaveSettings(event: FormEvent) {
        event.preventDefault();
        const ok = await persistSettings();
        if (ok) {
            toast.success('Online booking settings saved.');
        }
    }

    async function handleSaveServices() {
        const ok = await persistServices();
        if (ok) {
            toast.success('Service online visibility updated.');
        }
    }

    async function handleSaveDirtyFromBar() {
        const needSettings = isSettingsDirty;
        const needServices = isServicesDirty;

        if (needSettings && needServices) {
            const [settingsOk, servicesOk] = await Promise.all([
                persistSettings(),
                persistServices(),
            ]);
            if (settingsOk && servicesOk) {
                toast.success('Booking settings and services saved.');
            }
            return;
        }

        if (needSettings) {
            const ok = await persistSettings();
            if (ok) {
                toast.success('Online booking settings saved.');
            }
            return;
        }

        if (needServices) {
            const ok = await persistServices();
            if (ok) {
                toast.success('Service online visibility updated.');
            }
        }
    }

    const isSavingAny = savingSettings || savingServices;

    return (
        <div className="space-y-6 pb-4">
            <form onSubmit={handleSaveSettings} className="space-y-6">
                <Card className="border-border/80">
                    <CardHeader className="border-b border-dashed border-border/70 pb-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <CardTitle className="text-base">
                                    Public Booking Link &amp; Mode
                                </CardTitle>
                                <CardDescription>
                                    Turn your public link on/off, customize the
                                    slug, and choose whether bookings confirm
                                    automatically or wait for staff approval.
                                </CardDescription>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                {isEnableStateDirty && (
                                    <Badge
                                        variant="outline"
                                        className="border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                    >
                                        {form.is_enabled
                                            ? 'Unsaved — click Save to go live'
                                            : 'Unsaved — click Save to pause'}
                                    </Badge>
                                )}
                                <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/30 px-3 py-2">
                                    <Switch
                                        id="ob-enable"
                                        checked={form.is_enabled}
                                        onCheckedChange={(checked) =>
                                            setForm((prev) => ({
                                                ...prev,
                                                is_enabled: checked,
                                            }))
                                        }
                                    />
                                    <Label
                                        htmlFor="ob-enable"
                                        className="cursor-pointer text-xs font-semibold"
                                    >
                                        {form.is_enabled ? 'Live' : 'Paused'}
                                    </Label>
                                </div>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-5 pt-5">
                        <div className="space-y-1.5">
                            <Label htmlFor="ob-slug">Public Slug</Label>
                            <div className="flex items-center gap-2">
                                <span className="hidden rounded-lg border border-border bg-muted px-3 py-2 font-mono text-xs text-muted-foreground sm:inline-block">
                                    /book/
                                </span>
                                <Input
                                    id="ob-slug"
                                    value={form.slug}
                                    onChange={(e) =>
                                        setForm((prev) => ({
                                            ...prev,
                                            slug: e.target.value
                                                .toLowerCase()
                                                .replace(/[^a-z0-9-]/g, ''),
                                        }))
                                    }
                                    className="font-mono text-sm"
                                    minLength={3}
                                    maxLength={50}
                                    required
                                />
                                {slugState.checking ? (
                                    <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                                ) : slugState.available ? (
                                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                                ) : (
                                    <XCircle className="size-4 shrink-0 text-destructive" />
                                )}
                            </div>
                            {slugState.reason && (
                                <p className="text-xs text-destructive">
                                    {slugState.reason}
                                </p>
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            {(
                                [
                                    {
                                        value: 'request',
                                        title: 'Request to Book (Recommended)',
                                        desc: 'Clients request a slot and wait for front-desk approval before it lands on your schedule.',
                                    },
                                    {
                                        value: 'instant',
                                        title: 'Instant Confirm',
                                        desc: 'Open slots confirm immediately and create the Appointment right away.',
                                    },
                                ] as const
                            ).map((mode) => (
                                <button
                                    key={mode.value}
                                    type="button"
                                    onClick={() =>
                                        setForm((prev) => ({
                                            ...prev,
                                            booking_mode: mode.value,
                                        }))
                                    }
                                    className={`rounded-xl border p-4 text-left transition-colors ${
                                        form.booking_mode === mode.value
                                            ? 'border-emerald-500 bg-emerald-500/[0.06]'
                                            : 'border-border hover:bg-muted/30'
                                    }`}
                                >
                                    <p className="text-sm font-semibold">
                                        {mode.title}
                                    </p>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        {mode.desc}
                                    </p>
                                </button>
                            ))}
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-border/80">
                    <CardHeader className="border-b border-dashed border-border/70 pb-4">
                        <CardTitle className="text-base">
                            Storefront Copy &amp; Branding
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4 pt-5">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="ob-headline">Headline</Label>
                                <Input
                                    id="ob-headline"
                                    value={form.headline}
                                    onChange={(e) =>
                                        setForm((prev) => ({
                                            ...prev,
                                            headline: e.target.value,
                                        }))
                                    }
                                    maxLength={140}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="ob-notify-email">
                                    Notification Email Override
                                </Label>
                                <Input
                                    id="ob-notify-email"
                                    type="email"
                                    value={form.notification_email}
                                    onChange={(e) =>
                                        setForm((prev) => ({
                                            ...prev,
                                            notification_email: e.target.value,
                                        }))
                                    }
                                    placeholder="Defaults to org or owner email"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="ob-welcome">Welcome Message</Label>
                            <Textarea
                                id="ob-welcome"
                                rows={2}
                                value={form.welcome_message}
                                onChange={(e) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        welcome_message: e.target.value,
                                    }))
                                }
                                placeholder="Short booking instructions or arrival notes..."
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="ob-confirm-note">
                                Confirmation Note (shown after booking)
                            </Label>
                            <Textarea
                                id="ob-confirm-note"
                                rows={2}
                                value={form.confirmation_note}
                                onChange={(e) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        confirmation_note: e.target.value,
                                    }))
                                }
                                placeholder="Landmark, parking info, or GCash deposit instructions..."
                            />
                        </div>

                        <div className="space-y-2">
                            <Label>Accent Color</Label>
                            <div className="flex flex-wrap items-center gap-2">
                                {ACCENT_SWATCHES.map((swatch) => (
                                    <button
                                        key={swatch.value}
                                        type="button"
                                        title={swatch.label}
                                        onClick={() =>
                                            setForm((prev) => ({
                                                ...prev,
                                                accent_color: swatch.value,
                                            }))
                                        }
                                        className={`size-8 rounded-lg border-2 transition-transform ${
                                            form.accent_color.toLowerCase() ===
                                            swatch.value
                                                ? 'scale-105 border-foreground'
                                                : 'border-transparent'
                                        }`}
                                        style={{
                                            backgroundColor: swatch.value,
                                        }}
                                    />
                                ))}
                                <Input
                                    value={form.accent_color}
                                    onChange={(e) =>
                                        setForm((prev) => ({
                                            ...prev,
                                            accent_color: e.target.value,
                                        }))
                                    }
                                    className="h-8 w-28 font-mono text-xs"
                                    maxLength={7}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 border-t border-dashed border-border/70 pt-4 sm:grid-cols-3">
                            <div className="flex items-center justify-between rounded-lg border border-border/70 p-3">
                                <Label
                                    htmlFor="ob-show-prices"
                                    className="cursor-pointer text-xs font-medium"
                                >
                                    Show prices
                                </Label>
                                <Switch
                                    id="ob-show-prices"
                                    checked={form.show_prices}
                                    onCheckedChange={(checked) =>
                                        setForm((prev) => ({
                                            ...prev,
                                            show_prices: checked,
                                        }))
                                    }
                                />
                            </div>
                            <div className="flex items-center justify-between rounded-lg border border-border/70 p-3">
                                <Label
                                    htmlFor="ob-require-email"
                                    className="cursor-pointer text-xs font-medium"
                                >
                                    Require email
                                </Label>
                                <Switch
                                    id="ob-require-email"
                                    checked={form.require_email}
                                    onCheckedChange={(checked) =>
                                        setForm((prev) => ({
                                            ...prev,
                                            require_email: checked,
                                        }))
                                    }
                                />
                            </div>
                            <div className="flex items-center justify-between rounded-lg border border-border/70 p-3">
                                <Label
                                    htmlFor="ob-link-intake"
                                    className="cursor-pointer text-xs font-medium"
                                >
                                    Link intake form
                                </Label>
                                <Switch
                                    id="ob-link-intake"
                                    checked={form.link_intake_form}
                                    onCheckedChange={(checked) =>
                                        setForm((prev) => ({
                                            ...prev,
                                            link_intake_form: checked,
                                        }))
                                    }
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="ob-reply-tpl">
                                Custom SMS / Reply Template (optional)
                            </Label>
                            <Input
                                id="ob-reply-tpl"
                                value={form.custom_reply_template}
                                onChange={(e) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        custom_reply_template: e.target.value,
                                    }))
                                }
                                placeholder="Hi! Book online at {clinic} here: {link}"
                            />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-border/80">
                    <CardHeader className="border-b border-dashed border-border/70 pb-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <CardTitle className="text-base">
                                    Weekly Operating Hours &amp; Holidays
                                </CardTitle>
                                <CardDescription>
                                    Optional lunch breaks are automatically
                                    skipped when computing open slots.
                                </CardDescription>
                            </div>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                title="Copies Monday's open/closed status, hours, and break into Tuesday–Friday in this form."
                                onClick={applyMondayToWeekdays}
                            >
                                <ListChecks className="mr-1.5 size-3.5 text-emerald-500" />
                                Apply Mon to Tue–Fri
                            </Button>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4 pt-5">
                        <div className="space-y-2.5">
                            {WEEKDAY_LABELS.map(({ key, label }) => {
                                const rule = form.weekly_hours[key];
                                if (!rule) {
                                    return null;
                                }
                                return (
                                    <div
                                        key={key}
                                        className="flex flex-col gap-3 rounded-lg border border-border/60 p-3.5 lg:flex-row lg:items-center lg:justify-between"
                                    >
                                        <div className="flex w-36 shrink-0 items-center gap-2.5">
                                            <Switch
                                                checked={rule.enabled}
                                                onCheckedChange={(checked) =>
                                                    updateDay(key, {
                                                        enabled: checked,
                                                    })
                                                }
                                            />
                                            <span className="text-xs font-medium">
                                                {label}
                                            </span>
                                        </div>
                                        {rule.enabled ? (
                                            <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-2.5">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="w-11 text-[11px] font-medium text-muted-foreground">
                                                        Hours
                                                    </span>
                                                    <Input
                                                        type="time"
                                                        aria-label={`${label} opening time`}
                                                        value={rule.start}
                                                        onChange={(e) =>
                                                            updateDay(key, {
                                                                start: e.target
                                                                    .value,
                                                            })
                                                        }
                                                        className="h-9 w-[140px] min-w-[138px] shrink-0 px-2.5 text-xs tabular-nums dark:[color-scheme:dark]"
                                                    />
                                                    <span className="text-xs text-muted-foreground">
                                                        to
                                                    </span>
                                                    <Input
                                                        type="time"
                                                        aria-label={`${label} closing time`}
                                                        value={rule.end}
                                                        onChange={(e) =>
                                                            updateDay(key, {
                                                                end: e.target
                                                                    .value,
                                                            })
                                                        }
                                                        className="h-9 w-[140px] min-w-[138px] shrink-0 px-2.5 text-xs tabular-nums dark:[color-scheme:dark]"
                                                    />
                                                </div>

                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="w-11 text-[11px] font-medium text-muted-foreground">
                                                        Break
                                                    </span>
                                                    <Input
                                                        type="time"
                                                        aria-label={`${label} break start`}
                                                        value={
                                                            rule.break_start ??
                                                            ''
                                                        }
                                                        onChange={(e) =>
                                                            updateDay(key, {
                                                                break_start:
                                                                    e.target
                                                                        .value ||
                                                                    null,
                                                            })
                                                        }
                                                        className="h-9 w-[140px] min-w-[138px] shrink-0 px-2.5 text-xs tabular-nums dark:[color-scheme:dark]"
                                                    />
                                                    <span className="text-xs text-muted-foreground">
                                                        –
                                                    </span>
                                                    <Input
                                                        type="time"
                                                        aria-label={`${label} break end`}
                                                        value={
                                                            rule.break_end ?? ''
                                                        }
                                                        onChange={(e) =>
                                                            updateDay(key, {
                                                                break_end:
                                                                    e.target
                                                                        .value ||
                                                                    null,
                                                            })
                                                        }
                                                        className="h-9 w-[140px] min-w-[138px] shrink-0 px-2.5 text-xs tabular-nums dark:[color-scheme:dark]"
                                                    />
                                                </div>
                                            </div>
                                        ) : (
                                            <p className="flex-1 text-xs text-muted-foreground">
                                                Closed
                                            </p>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        <div className="space-y-2 border-t border-dashed border-border/70 pt-4">
                            <Label className="flex items-center gap-1.5 text-xs font-semibold">
                                <CalendarOff className="size-3.5" />
                                Blocked Dates / Holidays
                            </Label>
                            <div className="flex flex-wrap items-center gap-2">
                                <Input
                                    type="date"
                                    value={blockedDateInput}
                                    onChange={(e) =>
                                        setBlockedDateInput(e.target.value)
                                    }
                                    className="h-9 w-44 text-xs dark:[color-scheme:dark]"
                                />
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    onClick={addBlockedDate}
                                >
                                    <Plus className="mr-1 size-3.5" />
                                    Block Date
                                </Button>
                            </div>
                            {form.blocked_dates.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    {form.blocked_dates.map((date) => (
                                        <Badge
                                            key={date}
                                            variant="outline"
                                            className="gap-1.5 font-mono text-xs"
                                        >
                                            {date}
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    removeBlockedDate(date)
                                                }
                                                className="text-muted-foreground hover:text-destructive"
                                            >
                                                <X className="size-3" />
                                            </button>
                                        </Badge>
                                    ))}
                                </div>
                            )}
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-border/80">
                    <CardHeader className="border-b border-dashed border-border/70 pb-4">
                        <CardTitle className="text-base">
                            Slot &amp; Capacity Rules
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 gap-4 pt-5 sm:grid-cols-2 md:grid-cols-3">
                        <div className="space-y-1.5">
                            <Label className="text-xs">Slot Interval</Label>
                            <Select
                                value={String(form.slot_interval_minutes)}
                                onValueChange={(value) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        slot_interval_minutes: Number(value),
                                    }))
                                }
                            >
                                <SelectTrigger className="w-full">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {[15, 20, 30, 45, 60].map((m) => (
                                        <SelectItem key={m} value={String(m)}>
                                            Every {m} min
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs">
                                Default Duration (min)
                            </Label>
                            <Input
                                type="number"
                                min={5}
                                max={480}
                                value={form.default_duration_minutes}
                                onChange={(e) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        default_duration_minutes:
                                            Number(e.target.value) || 30,
                                    }))
                                }
                                className="tabular-nums"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs">Buffer (min)</Label>
                            <Input
                                type="number"
                                min={0}
                                max={120}
                                value={form.buffer_minutes}
                                onChange={(e) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        buffer_minutes:
                                            Number(e.target.value) || 0,
                                    }))
                                }
                                className="tabular-nums"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs">
                                Max Concurrent Bookings
                            </Label>
                            <Input
                                type="number"
                                min={1}
                                max={50}
                                value={form.max_concurrent_bookings}
                                onChange={(e) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        max_concurrent_bookings:
                                            Number(e.target.value) || 1,
                                    }))
                                }
                                className="tabular-nums"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label className="text-xs">Min Notice (min)</Label>
                            <Input
                                type="number"
                                min={0}
                                max={10080}
                                value={form.min_lead_time_minutes}
                                onChange={(e) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        min_lead_time_minutes:
                                            Number(e.target.value) || 0,
                                    }))
                                }
                                className="tabular-nums"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                                <Label className="text-xs">
                                    Max Advance Days
                                </Label>
                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                    {formatAdvanceDaysReadout(
                                        form.max_advance_days,
                                    )}
                                </span>
                            </div>
                            <Input
                                type="number"
                                min={1}
                                max={180}
                                value={form.max_advance_days}
                                onChange={(e) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        max_advance_days: Math.min(
                                            180,
                                            Math.max(
                                                1,
                                                Number(e.target.value) || 30,
                                            ),
                                        ),
                                    }))
                                }
                                className="tabular-nums"
                            />
                            <div className="flex flex-wrap gap-1 pt-0.5">
                                {[14, 30, 60, 90].map((preset) => (
                                    <button
                                        key={preset}
                                        type="button"
                                        onClick={() =>
                                            setForm((prev) => ({
                                                ...prev,
                                                max_advance_days: preset,
                                            }))
                                        }
                                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                                            form.max_advance_days === preset
                                                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                : 'border-border bg-muted/30 text-muted-foreground hover:text-foreground'
                                        }`}
                                    >
                                        {preset}d
                                    </button>
                                ))}
                            </div>
                        </div>
                    </CardContent>
                </Card>

                <div className="flex justify-end">
                    <Button
                        type="submit"
                        disabled={
                            savingSettings ||
                            !isSettingsDirty ||
                            !slugState.available
                        }
                        className="bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                        {savingSettings ? (
                            <Loader2 className="mr-2 size-4 animate-spin" />
                        ) : (
                            <Save className="mr-2 size-4" />
                        )}
                        Save Booking Settings
                    </Button>
                </div>
            </form>

            <Card className="border-border/80">
                <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-dashed border-border/70 pb-4">
                    <div>
                        <CardTitle className="text-base">
                            Service Online Visibility
                        </CardTitle>
                        <CardDescription>
                            Choose which catalog services appear on your public
                            booking page and optionally override duration.
                        </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                        {isServicesDirty && (
                            <Badge
                                variant="outline"
                                className="border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            >
                                Unsaved
                            </Badge>
                        )}
                        <Button
                            type="button"
                            size="sm"
                            disabled={
                                savingServices ||
                                !isServicesDirty ||
                                services.length === 0
                            }
                            onClick={() => void handleSaveServices()}
                        >
                            {savingServices && (
                                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                            )}
                            Save Services
                        </Button>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    {services.length === 0 ? (
                        <p className="px-6 py-8 text-center text-xs text-muted-foreground">
                            No services in your catalog yet. Add services in
                            Service Catalog first.
                        </p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="border-b border-dashed border-border/70 bg-muted/25 text-xs text-muted-foreground">
                                    <tr>
                                        <th className="px-4 py-3 font-medium">
                                            Service
                                        </th>
                                        <th className="px-4 py-3 font-medium">
                                            Rate
                                        </th>
                                        <th className="px-4 py-3 font-medium">
                                            Duration Override (min)
                                        </th>
                                        <th className="px-4 py-3 text-right font-medium">
                                            Bookable Online
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-dashed divide-border/70">
                                    {services.map((svc) => (
                                        <tr
                                            key={svc.id}
                                            className="transition-colors hover:bg-muted/35"
                                        >
                                            <td className="px-4 py-3">
                                                <p className="font-medium">
                                                    {svc.name}
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    {svc.category ??
                                                        'Uncategorized'}
                                                    {!svc.is_active
                                                        ? ' · Inactive in catalog'
                                                        : ''}
                                                </p>
                                            </td>
                                            <td className="px-4 py-3 text-xs tabular-nums">
                                                {formatBookingMoney(
                                                    svc.default_price_minor,
                                                    currency,
                                                )}
                                            </td>
                                            <td className="px-4 py-3">
                                                <Input
                                                    type="number"
                                                    min={5}
                                                    max={480}
                                                    placeholder={String(
                                                        svc.default_duration_minutes ??
                                                            form.default_duration_minutes,
                                                    )}
                                                    value={
                                                        svc.booking_duration_minutes ??
                                                        ''
                                                    }
                                                    onChange={(e) => {
                                                        const val =
                                                            e.target.value.trim();
                                                        setServices((prev) =>
                                                            prev.map((item) =>
                                                                item.id ===
                                                                svc.id
                                                                    ? {
                                                                          ...item,
                                                                          booking_duration_minutes:
                                                                              val ===
                                                                              ''
                                                                                  ? null
                                                                                  : Number(
                                                                                        val,
                                                                                    ),
                                                                      }
                                                                    : item,
                                                            ),
                                                        );
                                                    }}
                                                    className="h-8 w-24 text-xs tabular-nums"
                                                />
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <Switch
                                                    checked={
                                                        svc.is_bookable_online
                                                    }
                                                    onCheckedChange={(
                                                        checked,
                                                    ) =>
                                                        setServices((prev) =>
                                                            prev.map((item) =>
                                                                item.id ===
                                                                svc.id
                                                                    ? {
                                                                          ...item,
                                                                          is_bookable_online:
                                                                              checked,
                                                                      }
                                                                    : item,
                                                            ),
                                                        )
                                                    }
                                                />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </CardContent>
            </Card>

            {isAnyDirty && (
                <div
                    role="region"
                    aria-label="Unsaved changes"
                    className="sticky bottom-4 z-30 flex flex-col gap-3 rounded-xl border border-emerald-500/40 bg-slate-900/95 px-4 py-3 text-slate-100 shadow-xl shadow-black/25 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between"
                >
                    <div className="flex items-center gap-2.5 text-xs sm:text-sm">
                        <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-amber-400" />
                        <span className="font-medium">
                            {isSettingsDirty && isServicesDirty
                                ? 'You have unsaved booking settings and service visibility changes.'
                                : isSettingsDirty
                                  ? 'You have unsaved booking changes.'
                                  : 'You have unsaved service visibility changes.'}
                        </span>
                    </div>
                    <div className="flex shrink-0 items-center justify-end gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isSavingAny}
                            onClick={handleDiscardChanges}
                            className="text-slate-300 hover:bg-slate-800 hover:text-white"
                        >
                            <RotateCcw className="mr-1.5 size-3.5" />
                            Discard
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            disabled={
                                isSavingAny ||
                                (isSettingsDirty && !slugState.available)
                            }
                            onClick={() => void handleSaveDirtyFromBar()}
                            className="bg-emerald-600 text-white hover:bg-emerald-500"
                        >
                            {isSavingAny ? (
                                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                            ) : (
                                <Save className="mr-1.5 size-3.5" />
                            )}
                            {isSettingsDirty && isServicesDirty
                                ? 'Save All Changes'
                                : isSettingsDirty
                                  ? 'Save Settings'
                                  : 'Save Services'}
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}
