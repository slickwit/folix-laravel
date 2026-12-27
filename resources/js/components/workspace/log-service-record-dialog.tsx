import { router } from '@inertiajs/react';
import { AlertCircle, Loader2, Lock } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { store as storeServiceRecord } from '@/actions/App/Http/Controllers/Workspace/ClientServiceRecordController';
import { formOptions as quickActionFormOptions } from '@/actions/App/Http/Controllers/Workspace/QuickActionController';
import {
    ClientCombobox,
    type ClientSearchResult,
} from '@/components/client-combobox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { postJson } from '@/lib/csrf-fetch';
import {
    calculateDiscount,
    DISCOUNT_OPTIONS,
    getDiscountValidationError,
    parseMajorToMinorHalfUp,
    type DiscountType,
} from '@/lib/discount-calculator';

type QuickActionProvider = {
    id: string;
    name: string;
};

type QuickActionCatalogService = {
    id: string;
    name: string;
    category: string | null;
    default_price_minor: number;
    default_duration_minutes: number | null;
    default_summary: string | null;
    default_detailed_notes: string | null;
    default_follow_up_days: number | null;
    default_follow_up_note: string | null;
};

type QuickActionOptionsResponse = {
    providers: QuickActionProvider[];
    catalog_services: QuickActionCatalogService[];
    currency: string;
    is_vat_registered: boolean;
    accepts_third_party_payers: boolean;
    default_occurred_at_local: string;
    default_paid_at_local: string;
    current_user_id: string;
};

type StoreServiceRecordJsonResponse = {
    record: {
        id: string;
        client_id: string;
        title: string;
        billed_amount_minor: number | null;
    };
    message: string;
    next_appointment_url: string | null;
};

export type LogServiceRecordPrefill = {
    appointmentId?: string;
    title?: string;
    serviceCatalogItemId?: string | null;
    assignedUserId?: string | null;
};

export type LogServiceRecordDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    fixedClient?: {
        id: string;
        displayName: string;
        phone?: string | null;
    } | null;
    prefill?: LogServiceRecordPrefill | null;
    onSaved?: (result: StoreServiceRecordJsonResponse) => void;
};

function addDaysToLocalDate(baseDateTimeLocal: string, days: number): string {
    const datePart = baseDateTimeLocal.slice(0, 10);
    const parsed = new Date(`${datePart}T00:00:00`);
    const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    const next = new Date(base.getTime() + days * 86_400_000);
    const pad = (n: number) => String(n).padStart(2, '0');

    return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

export function LogServiceRecordDialog({
    open,
    onOpenChange,
    fixedClient = null,
    prefill = null,
    onSaved,
}: LogServiceRecordDialogProps) {
    const { organization, labels } = useWorkspaceOrganization();
    const providerLabel = labels.provider ?? 'Provider';

    const [options, setOptions] = useState<QuickActionOptionsResponse | null>(
        null,
    );
    const [loadingOptions, setLoadingOptions] = useState(false);
    const [optionsError, setOptionsError] = useState<string | null>(null);

    const [clientId, setClientId] = useState('');
    const [clientLabel, setClientLabel] = useState('');
    const [assignedUserId, setAssignedUserId] = useState('');
    const [catalogItemId, setCatalogItemId] = useState('');
    const [title, setTitle] = useState('');
    const [grossMajor, setGrossMajor] = useState('');
    const [discountType, setDiscountType] = useState<DiscountType>('none');
    const [discountValueRaw, setDiscountValueRaw] = useState('');
    const [discountIdNumber, setDiscountIdNumber] = useState('');
    const [discountReason, setDiscountReason] = useState('');
    const [occurredAt, setOccurredAt] = useState('');
    const [nextFollowUpAt, setNextFollowUpAt] = useState('');
    const [followUpNote, setFollowUpNote] = useState('');
    const [summary, setSummary] = useState('');
    const [notes, setNotes] = useState('');

    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

    const currency =
        options?.currency ?? organization?.defaultCurrency ?? 'PHP';
    const isVatRegistered =
        options?.is_vat_registered ?? organization?.isVatRegistered ?? false;

    useEffect(() => {
        if (!open) {
            return;
        }

        setClientId(fixedClient?.id ?? '');
        setClientLabel(
            fixedClient
                ? `${fixedClient.displayName}${fixedClient.phone ? ` (${fixedClient.phone})` : ''}`
                : '',
        );
        setCatalogItemId(prefill?.serviceCatalogItemId ?? '');
        setTitle(prefill?.title ?? '');
        setGrossMajor('');
        setDiscountType('none');
        setDiscountValueRaw('');
        setDiscountIdNumber('');
        setDiscountReason('');
        setNextFollowUpAt('');
        setFollowUpNote('');
        setSummary('');
        setNotes('');
        setFormError(null);
        setFieldErrors({});

        const controller = new AbortController();
        setLoadingOptions(true);
        setOptionsError(null);

        fetch(quickActionFormOptions.url(), {
            method: 'GET',
            headers: { Accept: 'application/json' },
            credentials: 'same-origin',
            signal: controller.signal,
        })
            .then(async (res) => {
                if (!res.ok) {
                    throw new Error('Could not load form options.');
                }
                return (await res.json()) as QuickActionOptionsResponse;
            })
            .then((payload) => {
                if (controller.signal.aborted) {
                    return;
                }
                setOptions(payload);
                setOccurredAt(payload.default_occurred_at_local);
                const prefillProvider = prefill?.assignedUserId
                    ? payload.providers.find(
                          (p) => p.id === prefill.assignedUserId,
                      )
                    : undefined;
                const selfMatches = payload.providers.some(
                    (p) => p.id === payload.current_user_id,
                );
                setAssignedUserId(
                    prefillProvider
                        ? prefillProvider.id
                        : selfMatches
                          ? payload.current_user_id
                          : '',
                );
                if (prefill?.serviceCatalogItemId) {
                    const matched = payload.catalog_services.find(
                        (s) => s.id === prefill.serviceCatalogItemId,
                    );
                    if (matched) {
                        if (matched.default_price_minor > 0) {
                            setGrossMajor(
                                (matched.default_price_minor / 100).toFixed(2),
                            );
                        }
                        if (!prefill.title) {
                            setTitle(matched.name);
                        }
                        if (matched.default_summary) {
                            setSummary(matched.default_summary);
                        }
                        if (matched.default_detailed_notes) {
                            setNotes(matched.default_detailed_notes);
                        }
                        if (
                            matched.default_follow_up_days !== null &&
                            matched.default_follow_up_days > 0
                        ) {
                            setNextFollowUpAt(
                                addDaysToLocalDate(
                                    payload.default_occurred_at_local,
                                    matched.default_follow_up_days,
                                ),
                            );
                        }
                        if (matched.default_follow_up_note) {
                            setFollowUpNote(matched.default_follow_up_note);
                        }
                    }
                }
                setLoadingOptions(false);
            })
            .catch((err: unknown) => {
                if (
                    controller.signal.aborted ||
                    (err instanceof DOMException && err.name === 'AbortError')
                ) {
                    return;
                }
                setOptionsError(
                    err instanceof Error
                        ? err.message
                        : 'Could not load form options.',
                );
                setLoadingOptions(false);
            });

        return () => controller.abort();
    }, [open, fixedClient, prefill]);

    const grossAmountMinor = useMemo(
        () => parseMajorToMinorHalfUp(grossMajor),
        [grossMajor],
    );

    const numericDiscountValue = useMemo(() => {
        if (discountType !== 'fixed' && discountType !== 'percentage') {
            return null;
        }
        const parsed = Number.parseFloat(discountValueRaw);
        return Number.isFinite(parsed) ? parsed : 0;
    }, [discountType, discountValueRaw]);

    const discountValidationError = useMemo(
        () =>
            getDiscountValidationError({
                grossAmountMinor,
                discountType,
                rawDiscountValue: discountValueRaw,
            }),
        [grossAmountMinor, discountType, discountValueRaw],
    );

    const billing = useMemo(
        () =>
            calculateDiscount({
                grossAmountMinor,
                discountType,
                discountValue: numericDiscountValue,
                isVatRegistered,
            }),
        [grossAmountMinor, discountType, numericDiscountValue, isVatRegistered],
    );

    const handleCatalogSelect = (nextValue: string) => {
        const nextId = nextValue === 'custom' ? '' : nextValue;
        setCatalogItemId(nextId);

        if (!nextId) {
            return;
        }

        const item = options?.catalog_services.find((s) => s.id === nextId);
        if (!item) {
            return;
        }

        setTitle(item.name);
        if (item.default_price_minor > 0) {
            setGrossMajor((item.default_price_minor / 100).toFixed(2));
        }
        if (item.default_summary) {
            setSummary(item.default_summary);
        }
        if (item.default_detailed_notes) {
            setNotes(item.default_detailed_notes);
        }
        if (
            item.default_follow_up_days !== null &&
            item.default_follow_up_days > 0
        ) {
            setNextFollowUpAt(
                addDaysToLocalDate(
                    occurredAt || options?.default_occurred_at_local || '',
                    item.default_follow_up_days,
                ),
            );
        }
        if (item.default_follow_up_note) {
            setFollowUpNote(item.default_follow_up_note);
        }
    };

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setFormError(null);
        setFieldErrors({});

        if (!clientId) {
            setFormError(`Please select a ${labels.client.toLowerCase()}.`);
            return;
        }
        if (!title.trim()) {
            setFieldErrors({ title: 'Enter a service name.' });
            return;
        }
        if (!occurredAt) {
            setFieldErrors({
                occurred_at: 'Enter the date and time this occurred.',
            });
            return;
        }
        if (discountValidationError) {
            setFieldErrors({ discount_value: discountValidationError });
            return;
        }

        setSaving(true);
        try {
            const payload: Record<string, unknown> = {
                appointment_id: prefill?.appointmentId || null,
                service_catalog_item_id: catalogItemId || null,
                assigned_user_id: assignedUserId
                    ? Number(assignedUserId)
                    : null,
                title: title.trim(),
                occurred_at: occurredAt,
                gross_amount: grossMajor.trim() !== '' ? grossMajor.trim() : 0,
                billed_amount: billing.netAmountMinor / 100,
                discount_type: discountType,
                discount_value:
                    discountType === 'fixed' || discountType === 'percentage'
                        ? numericDiscountValue
                        : null,
                discount_id_number:
                    discountType === 'senior_citizen' || discountType === 'pwd'
                        ? discountIdNumber.trim() || null
                        : null,
                discount_reason:
                    discountType === 'fixed' || discountType === 'percentage'
                        ? discountReason.trim() || null
                        : null,
                summary: summary.trim() || null,
                notes: notes.trim() || null,
                next_follow_up_at: nextFollowUpAt.trim() || null,
                follow_up_note: followUpNote.trim() || null,
            };

            const result = await postJson<StoreServiceRecordJsonResponse>(
                storeServiceRecord.url(clientId),
                payload,
            );

            if (!result.ok || !result.data) {
                const flat: Record<string, string> = {};
                for (const [key, messages] of Object.entries(result.errors)) {
                    if (messages[0]) {
                        flat[key] = messages[0];
                    }
                }
                setFieldErrors(flat);
                setFormError(
                    Object.values(flat)[0] ??
                        result.message ??
                        `Could not save ${labels.serviceRecord.toLowerCase()}.`,
                );
                return;
            }

            if (result.data.next_appointment_url) {
                const bookingUrl = result.data.next_appointment_url;
                toast.success(result.data.message, {
                    action: {
                        label: 'Book Appointment',
                        onClick: () => router.visit(bookingUrl),
                    },
                });
            } else {
                toast.success(
                    result.data.message || `${labels.serviceRecord} logged.`,
                );
            }

            onOpenChange(false);
            onSaved?.(result.data);
        } catch {
            setFormError('Network error while saving. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    const isStatutory =
        discountType === 'senior_citizen' || discountType === 'pwd';

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-xl"
            >
                <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                    <SheetTitle>Log {labels.serviceRecord}</SheetTitle>
                    <SheetDescription className="text-xs">
                        Live PH billing math (
                        {isVatRegistered
                            ? 'VAT-Registered: removes 12% VAT before 20% SC/PWD discount'
                            : 'Non-VAT: straight 20% SC/PWD discount'}
                        ).
                    </SheetDescription>
                </SheetHeader>

                <form
                    onSubmit={(e) => void handleSubmit(e)}
                    noValidate
                    className="flex min-h-0 flex-1 flex-col overflow-hidden"
                >
                    <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4">
                        {optionsError && (
                            <Alert variant="destructive">
                                <AlertCircle aria-hidden="true" />
                                <AlertDescription className="text-xs">
                                    {optionsError}
                                </AlertDescription>
                            </Alert>
                        )}

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="quick-sr-client">
                                    {labels.client}
                                    <span className="text-destructive"> *</span>
                                </Label>
                                {fixedClient ? (
                                    <div className="flex h-9 items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 text-sm font-medium text-foreground">
                                        <Lock
                                            aria-hidden="true"
                                            className="size-3.5 shrink-0 text-muted-foreground"
                                        />
                                        <span className="truncate">
                                            {fixedClient.displayName}
                                        </span>
                                    </div>
                                ) : (
                                    <ClientCombobox
                                        id="quick-sr-client"
                                        value={clientId}
                                        selectedLabel={clientLabel}
                                        placeholder={`Search ${labels.client.toLowerCase()}…`}
                                        onSelect={(
                                            chosen: ClientSearchResult | null,
                                        ) => {
                                            setClientId(chosen?.id ?? '');
                                            setClientLabel(
                                                chosen
                                                    ? `${chosen.displayName}${chosen.phone ? ` (${chosen.phone})` : ''}`
                                                    : '',
                                            );
                                        }}
                                    />
                                )}
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="quick-sr-provider">
                                    {providerLabel} (optional)
                                </Label>
                                <Select
                                    value={assignedUserId || 'unassigned'}
                                    onValueChange={(val) =>
                                        setAssignedUserId(
                                            val === 'unassigned' ? '' : val,
                                        )
                                    }
                                    disabled={loadingOptions}
                                >
                                    <SelectTrigger
                                        id="quick-sr-provider"
                                        className="h-9 w-full"
                                    >
                                        <SelectValue placeholder="Unassigned" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="unassigned">
                                            Unassigned
                                        </SelectItem>
                                        {(options?.providers ?? []).map((p) => (
                                            <SelectItem key={p.id} value={p.id}>
                                                {p.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="quick-sr-catalog">
                                    Catalog Service (optional)
                                </Label>
                                <Select
                                    value={catalogItemId || 'custom'}
                                    onValueChange={handleCatalogSelect}
                                    disabled={loadingOptions}
                                >
                                    <SelectTrigger
                                        id="quick-sr-catalog"
                                        className="h-9 w-full"
                                    >
                                        <SelectValue placeholder="Custom entry" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="custom">
                                            Custom entry
                                        </SelectItem>
                                        {(options?.catalog_services ?? []).map(
                                            (service) => (
                                                <SelectItem
                                                    key={service.id}
                                                    value={service.id}
                                                >
                                                    {service.name} (
                                                    {formatMinorAmount(
                                                        service.default_price_minor,
                                                        currency,
                                                    )}
                                                    )
                                                </SelectItem>
                                            ),
                                        )}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="quick-sr-title">
                                    Service Name
                                    <span className="text-destructive"> *</span>
                                </Label>
                                <Input
                                    id="quick-sr-title"
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder={`e.g. ${labels.serviceRecord}`}
                                    className="h-9"
                                    required
                                />
                                {fieldErrors.title && (
                                    <p className="text-xs text-destructive">
                                        {fieldErrors.title}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="quick-sr-gross">
                                    Gross Fee ({currency})
                                </Label>
                                <Input
                                    id="quick-sr-gross"
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    inputMode="decimal"
                                    value={grossMajor}
                                    onChange={(e) =>
                                        setGrossMajor(e.target.value)
                                    }
                                    placeholder="0.00"
                                    className="h-9 tabular-nums"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="quick-sr-discount">
                                    Discount
                                </Label>
                                <Select
                                    value={discountType}
                                    onValueChange={(val) => {
                                        setDiscountType(val as DiscountType);
                                        setDiscountValueRaw('');
                                    }}
                                >
                                    <SelectTrigger
                                        id="quick-sr-discount"
                                        className="h-9 w-full"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {DISCOUNT_OPTIONS.map((opt) => (
                                            <SelectItem
                                                key={opt.value}
                                                value={opt.value}
                                            >
                                                {opt.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        {(discountType === 'fixed' ||
                            discountType === 'percentage') && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="quick-sr-discount-value">
                                        {discountType === 'fixed'
                                            ? `Fixed Discount (${currency})`
                                            : 'Discount Percentage (%)'}
                                    </Label>
                                    <Input
                                        id="quick-sr-discount-value"
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        inputMode="decimal"
                                        value={discountValueRaw}
                                        onChange={(e) =>
                                            setDiscountValueRaw(e.target.value)
                                        }
                                        placeholder={
                                            discountType === 'fixed'
                                                ? '200.00'
                                                : '10'
                                        }
                                        className="h-9 tabular-nums"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="quick-sr-discount-reason">
                                        Reason (optional)
                                    </Label>
                                    <Input
                                        id="quick-sr-discount-reason"
                                        value={discountReason}
                                        onChange={(e) =>
                                            setDiscountReason(e.target.value)
                                        }
                                        placeholder="Promo, courtesy…"
                                        className="h-9"
                                    />
                                </div>
                            </div>
                        )}

                        {isStatutory && (
                            <div className="space-y-1.5">
                                <Label htmlFor="quick-sr-osca-id">
                                    OSCA / PWD ID # (optional)
                                </Label>
                                <Input
                                    id="quick-sr-osca-id"
                                    value={discountIdNumber}
                                    onChange={(e) =>
                                        setDiscountIdNumber(e.target.value)
                                    }
                                    placeholder="e.g. OSCA-123456"
                                    className="h-9"
                                />
                            </div>
                        )}

                        <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs">
                            <div className="flex justify-between text-muted-foreground">
                                <span>Gross Fee</span>
                                <span className="font-mono tabular-nums">
                                    {formatMinorAmount(
                                        billing.grossAmountMinor,
                                        currency,
                                    )}
                                </span>
                            </div>
                            {billing.isVatExemptApplied &&
                                billing.vatExemptAmountMinor > 0 && (
                                    <div className="mt-1 flex justify-between text-muted-foreground">
                                        <span>Less 12% VAT Exempt</span>
                                        <span className="font-mono tabular-nums">
                                            -
                                            {formatMinorAmount(
                                                billing.vatExemptAmountMinor,
                                                currency,
                                            )}
                                        </span>
                                    </div>
                                )}
                            {billing.discountAmountMinor > 0 && (
                                <div className="mt-1 flex justify-between text-muted-foreground">
                                    <span>Less Discount</span>
                                    <span className="font-mono tabular-nums">
                                        -
                                        {formatMinorAmount(
                                            billing.discountAmountMinor,
                                            currency,
                                        )}
                                    </span>
                                </div>
                            )}
                            <div className="mt-2 flex justify-between border-t border-border pt-2 text-sm font-bold text-foreground">
                                <span>Net Payable</span>
                                <span className="font-mono text-primary tabular-nums">
                                    {formatMinorAmount(
                                        billing.netAmountMinor,
                                        currency,
                                    )}
                                </span>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="min-w-0 space-y-1.5">
                                <Label htmlFor="quick-sr-occurred">
                                    Date &amp; Time Occurred
                                </Label>
                                <Input
                                    id="quick-sr-occurred"
                                    type="datetime-local"
                                    value={occurredAt}
                                    onChange={(e) =>
                                        setOccurredAt(e.target.value)
                                    }
                                    className="h-9 min-w-0"
                                    required
                                />
                            </div>
                            <div className="min-w-0 space-y-1.5">
                                <Label htmlFor="quick-sr-followup">
                                    Next Follow-Up (optional)
                                </Label>
                                <Input
                                    id="quick-sr-followup"
                                    type="date"
                                    value={nextFollowUpAt}
                                    onChange={(e) =>
                                        setNextFollowUpAt(e.target.value)
                                    }
                                    className="h-9 min-w-0"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="quick-sr-summary">
                                Summary (optional)
                            </Label>
                            <Input
                                id="quick-sr-summary"
                                value={summary}
                                onChange={(e) => setSummary(e.target.value)}
                                placeholder="Short visit summary…"
                                className="h-9"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="quick-sr-notes">
                                Notes (optional)
                            </Label>
                            <Textarea
                                id="quick-sr-notes"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Detailed procedure notes…"
                                rows={2}
                            />
                        </div>

                        {(formError || discountValidationError) && (
                            <Alert variant="destructive">
                                <AlertCircle aria-hidden="true" />
                                <AlertDescription className="text-xs">
                                    {formError ?? discountValidationError}
                                </AlertDescription>
                            </Alert>
                        )}
                    </div>

                    <SheetFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/70 bg-card px-5 py-3.5 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={saving}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={
                                saving ||
                                loadingOptions ||
                                Boolean(discountValidationError)
                            }
                        >
                            {saving && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            <span>
                                {saving
                                    ? 'Saving…'
                                    : `Save ${labels.serviceRecord}`}
                            </span>
                        </Button>
                    </SheetFooter>
                </form>
            </SheetContent>
        </Sheet>
    );
}
