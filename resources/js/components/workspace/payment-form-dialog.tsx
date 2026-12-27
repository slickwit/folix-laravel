import { zodResolver } from '@hookform/resolvers/zod';
import { router } from '@inertiajs/react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
    store as storePayment,
    update as updatePayment,
} from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import {
    ClientCombobox,
    type ClientSearchResult,
} from '@/components/client-combobox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { applyInertiaFormErrors } from '@/lib/inertia-form-errors';
import type { PaymentClientOption, PaymentServiceRecordOption } from '@/types';

export type EditablePendingPayment = {
    id: string;
    clientId: string;
    clientName: string | null;
    serviceRecordId: string | null;
    serviceRecordTitle: string | null;
    amountMinor: number;
    method: string;
    payerType: 'client' | 'third_party' | null;
    payerName: string | null;
    providerReference: string | null;
    paidAt?: string | null;
    notes?: string | null;
};

type PaymentFormDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    currency: string;
    defaultPaidAtLocal: string;
    initialServiceRecordId?: string;
    editingPayment?: EditablePendingPayment | null;
    fixedClient?: {
        id: string;
        displayName: string;
        serviceRecords: PaymentServiceRecordOption[];
    };
    clients?: PaymentClientOption[];
};

const paymentFormSchema = z
    .object({
        client_id: z.string(),
        service_record_id: z.string(),
        amount: z
            .string()
            .trim()
            .min(1, 'Amount is required.')
            .refine((value) => {
                const parsed = Number.parseFloat(value);
                return Number.isFinite(parsed) && parsed > 0;
            }, 'Enter an amount greater than 0.'),
        method: z.string().min(1, 'Select a payment method.'),
        status: z.enum(['confirmed', 'pending']),
        payer_type: z.enum(['client', 'third_party']),
        payer_name: z.string(),
        provider_reference: z.string(),
        paid_at: z.string(),
        notes: z.string(),
    })
    .superRefine((values, ctx) => {
        if (values.client_id.trim() === '') {
            ctx.addIssue({
                code: 'custom',
                path: ['client_id'],
                message: 'Please select a client.',
            });
        }

        if (
            values.payer_type === 'third_party' &&
            values.payer_name.trim() === ''
        ) {
            ctx.addIssue({
                code: 'custom',
                path: ['payer_name'],
                message: 'Third-party payer name is required.',
            });
        }

        if (values.status === 'confirmed' && values.paid_at.trim() === '') {
            ctx.addIssue({
                code: 'custom',
                path: ['paid_at'],
                message: 'Received date and time is required.',
            });
        }
    });

type PaymentFormValues = z.infer<typeof paymentFormSchema>;

export function PaymentFormDialog({
    open,
    onOpenChange,
    currency,
    defaultPaidAtLocal,
    initialServiceRecordId = '',
    editingPayment = null,
    fixedClient,
    clients = [],
}: PaymentFormDialogProps) {
    const { organization, labels, paymentMethods } = useWorkspaceOrganization();
    const methodKeys = Object.keys(paymentMethods);
    const defaultMethod = methodKeys[0] ?? 'cash';
    const isEditing = editingPayment !== null;

    const [selectedClientRecords, setSelectedClientRecords] = useState<
        PaymentServiceRecordOption[]
    >([]);
    const [selectedClientLabel, setSelectedClientLabel] = useState('');
    const [amountManuallyEdited, setAmountManuallyEdited] = useState(false);
    const [confirmAlreadyPaid, setConfirmAlreadyPaid] = useState(false);
    const [confirmOverpayment, setConfirmOverpayment] = useState(false);
    const [processing, setProcessing] = useState(false);

    const form = useForm<PaymentFormValues>({
        resolver: zodResolver(paymentFormSchema),
        defaultValues: {
            client_id: fixedClient?.id ?? '',
            service_record_id: '',
            amount: '',
            method: defaultMethod,
            status: 'confirmed',
            payer_type: 'client',
            payer_name: '',
            provider_reference: '',
            paid_at: defaultPaidAtLocal,
            notes: '',
        },
    });

    const watchedClientId = useWatch({
        control: form.control,
        name: 'client_id',
    });
    const watchedServiceRecordId = useWatch({
        control: form.control,
        name: 'service_record_id',
    });
    const watchedAmount = useWatch({ control: form.control, name: 'amount' });
    const watchedStatus = useWatch({ control: form.control, name: 'status' });
    const watchedPayerType = useWatch({
        control: form.control,
        name: 'payer_type',
    });

    useEffect(() => {
        if (!open) {
            return;
        }

        setAmountManuallyEdited(false);
        setConfirmAlreadyPaid(false);
        setConfirmOverpayment(false);

        if (editingPayment) {
            setSelectedClientRecords([]);
            setSelectedClientLabel(editingPayment.clientName ?? '');
            form.reset({
                client_id: editingPayment.clientId,
                service_record_id: editingPayment.serviceRecordId ?? '',
                amount: (editingPayment.amountMinor / 100).toFixed(2),
                method: editingPayment.method,
                status: 'pending',
                payer_type: editingPayment.payerType ?? 'client',
                payer_name: editingPayment.payerName ?? '',
                provider_reference: editingPayment.providerReference ?? '',
                paid_at: '',
                notes: editingPayment.notes ?? '',
            });
            return;
        }

        const initialRecord =
            initialServiceRecordId !== ''
                ? fixedClient?.serviceRecords.find(
                      (record) => record.id === initialServiceRecordId,
                  )
                : undefined;

        setSelectedClientRecords([]);
        setSelectedClientLabel('');
        form.reset({
            client_id: fixedClient?.id ?? '',
            service_record_id: initialServiceRecordId,
            amount:
                initialRecord?.suggestedAmountFormatted ??
                initialRecord?.defaultPriceFormatted ??
                '',
            method: defaultMethod,
            status: 'confirmed',
            payer_type: 'client',
            payer_name: '',
            provider_reference: '',
            paid_at: defaultPaidAtLocal,
            notes: '',
        });
    }, [
        open,
        editingPayment,
        fixedClient?.id,
        fixedClient?.serviceRecords,
        initialServiceRecordId,
        defaultMethod,
        defaultPaidAtLocal,
        form,
    ]);

    const availableServiceRecords = useMemo<
        PaymentServiceRecordOption[]
    >(() => {
        if (fixedClient) {
            return fixedClient.serviceRecords;
        }

        if (selectedClientRecords.length > 0) {
            return selectedClientRecords;
        }

        return (
            clients.find((client) => client.id === watchedClientId)
                ?.serviceRecords ?? []
        );
    }, [fixedClient, clients, watchedClientId, selectedClientRecords]);

    const selectedServiceRecord = useMemo(
        () =>
            availableServiceRecords.find(
                (record) => record.id === watchedServiceRecordId,
            ),
        [availableServiceRecords, watchedServiceRecordId],
    );

    const guardrails = useMemo(() => {
        if (isEditing || !selectedServiceRecord) {
            return {
                isAlreadyPaid: false,
                isOverpayment: false,
                billedMinor: 0,
                confirmedMinor: 0,
                pendingMinor: 0,
                overageMinor: 0,
                pendingCausedOverpayment: false,
            };
        }

        const billedMinor = selectedServiceRecord.billedAmountMinor ?? 0;
        const confirmedMinor = selectedServiceRecord.confirmedPaidMinor ?? 0;
        const pendingMinor = selectedServiceRecord.pendingAmountMinor ?? 0;
        const balanceDueMinor = selectedServiceRecord.balanceDueMinor ?? 0;
        const enteredMinor = Math.round(
            (Number.parseFloat(watchedAmount) || 0) * 100,
        );

        const isAlreadyPaid = billedMinor > 0 && balanceDueMinor === 0;
        const projectedTotalMinor =
            confirmedMinor + pendingMinor + enteredMinor;
        const overageMinor =
            billedMinor > 0
                ? Math.max(0, projectedTotalMinor - billedMinor)
                : 0;
        const isOverpayment =
            !isAlreadyPaid &&
            billedMinor > 0 &&
            enteredMinor > 0 &&
            overageMinor > 0;
        const pendingCausedOverpayment =
            isOverpayment &&
            pendingMinor > 0 &&
            confirmedMinor + enteredMinor <= billedMinor;

        return {
            isAlreadyPaid,
            isOverpayment,
            billedMinor,
            confirmedMinor,
            pendingMinor,
            overageMinor,
            pendingCausedOverpayment,
        };
    }, [isEditing, selectedServiceRecord, watchedAmount]);

    useEffect(() => {
        setConfirmAlreadyPaid(false);
        setConfirmOverpayment(false);
    }, [watchedServiceRecordId]);

    const blockedByGuardrail =
        (guardrails.isAlreadyPaid && !confirmAlreadyPaid) ||
        (guardrails.isOverpayment && !confirmOverpayment);

    const onSubmit = (values: PaymentFormValues) => {
        if (blockedByGuardrail) {
            return;
        }

        setProcessing(true);

        const options = {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
            onError: (errors: Record<string, string>) => {
                applyInertiaFormErrors(errors, form.setError);
            },
            onFinish: () => setProcessing(false),
        };

        if (editingPayment) {
            router.patch(updatePayment.url(editingPayment.id), values, options);
            return;
        }

        router.post(storePayment.url(), values, options);
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-lg"
            >
                <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                    <SheetTitle>
                        {isEditing ? 'Edit Pending Payment' : 'Record Payment'}
                    </SheetTitle>
                    <SheetDescription>
                        {isEditing
                            ? `Update pending payment details for ${editingPayment.clientName ?? labels.client}${editingPayment.serviceRecordTitle ? ` (${editingPayment.serviceRecordTitle})` : ''}.`
                            : fixedClient
                              ? `Record a payment in ${currency} for ${fixedClient.displayName}.`
                              : `Log a confirmed or pending payment in ${currency}.`}
                    </SheetDescription>
                </SheetHeader>

                <Form {...form}>
                    <form
                        onSubmit={form.handleSubmit(onSubmit)}
                        noValidate
                        className="flex min-h-0 flex-1 flex-col overflow-hidden"
                    >
                        <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto overscroll-contain px-5 py-4">
                            {!isEditing && !fixedClient && (
                                <FormField
                                    control={form.control}
                                    name="client_id"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                {labels.client}
                                                <span
                                                    aria-hidden="true"
                                                    className="text-destructive"
                                                >
                                                    *
                                                </span>
                                            </FormLabel>
                                            <FormControl>
                                                <ClientCombobox
                                                    id="payment-client-id"
                                                    value={field.value}
                                                    selectedLabel={
                                                        selectedClientLabel
                                                    }
                                                    includeServiceRecords
                                                    currency={currency}
                                                    placeholder={`Search ${labels.client.toLowerCase()} by name or phone…`}
                                                    onSelect={(
                                                        chosen: ClientSearchResult | null,
                                                    ) => {
                                                        setSelectedClientRecords(
                                                            chosen?.serviceRecords ??
                                                                [],
                                                        );
                                                        setSelectedClientLabel(
                                                            chosen
                                                                ? `${chosen.displayName}${chosen.phone ? ` (${chosen.phone})` : ''}`
                                                                : '',
                                                        );
                                                        field.onChange(
                                                            chosen?.id ?? '',
                                                        );
                                                        form.setValue(
                                                            'service_record_id',
                                                            '',
                                                        );
                                                    }}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            )}

                            {!isEditing && (
                                <FormField
                                    control={form.control}
                                    name="service_record_id"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Linked {labels.serviceRecord}{' '}
                                                (optional)
                                            </FormLabel>
                                            <Select
                                                disabled={
                                                    availableServiceRecords.length ===
                                                    0
                                                }
                                                value={field.value || 'none'}
                                                onValueChange={(value) => {
                                                    const nextId =
                                                        value === 'none'
                                                            ? ''
                                                            : value;
                                                    const selected =
                                                        availableServiceRecords.find(
                                                            (record) =>
                                                                record.id ===
                                                                nextId,
                                                        );

                                                    const suggested =
                                                        selected?.suggestedAmountFormatted ??
                                                        selected?.defaultPriceFormatted;

                                                    field.onChange(nextId);
                                                    const currentAmount =
                                                        form.getValues(
                                                            'amount',
                                                        );
                                                    if (
                                                        (!amountManuallyEdited ||
                                                            currentAmount.trim() ===
                                                                '') &&
                                                        suggested
                                                    ) {
                                                        form.setValue(
                                                            'amount',
                                                            suggested,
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
                                                        {availableServiceRecords.length ===
                                                        0
                                                            ? `No ${labels.serviceRecords.toLowerCase()} available`
                                                            : 'Unlinked / general payment'}
                                                    </SelectItem>
                                                    {availableServiceRecords.map(
                                                        (record) => (
                                                            <SelectItem
                                                                key={record.id}
                                                                value={
                                                                    record.id
                                                                }
                                                            >
                                                                {record.title}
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

                            {guardrails.isAlreadyPaid && (
                                <Alert className="border-amber-500/40 bg-status-warning text-status-warning-foreground">
                                    <AlertTriangle className="size-4" />
                                    <AlertTitle>
                                        This{' '}
                                        {labels.serviceRecord.toLowerCase()} is
                                        already fully paid
                                    </AlertTitle>
                                    <AlertDescription className="space-y-2.5">
                                        <p className="tabular-nums">
                                            Billed:{' '}
                                            <strong>
                                                {formatMinorAmount(
                                                    guardrails.billedMinor,
                                                    currency,
                                                )}
                                            </strong>{' '}
                                            · Confirmed Paid:{' '}
                                            <strong>
                                                {formatMinorAmount(
                                                    guardrails.confirmedMinor,
                                                    currency,
                                                )}
                                            </strong>
                                        </p>
                                        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                                            <Checkbox
                                                checked={confirmAlreadyPaid}
                                                onCheckedChange={(checked) =>
                                                    setConfirmAlreadyPaid(
                                                        checked === true,
                                                    )
                                                }
                                            />
                                            <span>
                                                Record additional payment anyway
                                            </span>
                                        </label>
                                    </AlertDescription>
                                </Alert>
                            )}

                            {guardrails.isOverpayment && (
                                <Alert className="border-amber-500/40 bg-status-warning text-status-warning-foreground">
                                    <AlertTriangle className="size-4" />
                                    <AlertTitle>
                                        Payment exceeds billed total by{' '}
                                        <span className="tabular-nums">
                                            {formatMinorAmount(
                                                guardrails.overageMinor,
                                                currency,
                                            )}
                                        </span>
                                    </AlertTitle>
                                    <AlertDescription className="space-y-2.5">
                                        <p className="tabular-nums">
                                            Billed:{' '}
                                            <strong>
                                                {formatMinorAmount(
                                                    guardrails.billedMinor,
                                                    currency,
                                                )}
                                            </strong>{' '}
                                            · Confirmed:{' '}
                                            <strong>
                                                {formatMinorAmount(
                                                    guardrails.confirmedMinor,
                                                    currency,
                                                )}
                                            </strong>{' '}
                                            · Pending:{' '}
                                            <strong>
                                                {formatMinorAmount(
                                                    guardrails.pendingMinor,
                                                    currency,
                                                )}
                                            </strong>
                                            {guardrails.pendingCausedOverpayment &&
                                                ' (pending payments push total over billed)'}
                                        </p>
                                        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                                            <Checkbox
                                                checked={confirmOverpayment}
                                                onCheckedChange={(checked) =>
                                                    setConfirmOverpayment(
                                                        checked === true,
                                                    )
                                                }
                                            />
                                            <span>
                                                Confirm overpayment / extra fee
                                            </span>
                                        </label>
                                    </AlertDescription>
                                </Alert>
                            )}

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <FormField
                                    control={form.control}
                                    name="amount"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Amount ({currency})
                                                <span
                                                    aria-hidden="true"
                                                    className="text-destructive"
                                                >
                                                    *
                                                </span>
                                            </FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="number"
                                                    inputMode="decimal"
                                                    step="0.01"
                                                    min="0.01"
                                                    autoComplete="off"
                                                    placeholder="0.00…"
                                                    className="h-10 tabular-nums"
                                                    {...field}
                                                    onChange={(event) => {
                                                        setAmountManuallyEdited(
                                                            true,
                                                        );
                                                        field.onChange(event);
                                                    }}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={form.control}
                                    name="method"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Payment Method
                                                <span
                                                    aria-hidden="true"
                                                    className="text-destructive"
                                                >
                                                    *
                                                </span>
                                            </FormLabel>
                                            <Select
                                                value={field.value}
                                                onValueChange={field.onChange}
                                            >
                                                <FormControl>
                                                    <SelectTrigger className="h-10 w-full">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    {Object.entries(
                                                        paymentMethods,
                                                    ).map(([key, label]) => (
                                                        <SelectItem
                                                            key={key}
                                                            value={key}
                                                        >
                                                            {label}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </div>

                            {!isEditing && (
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <FormField
                                        control={form.control}
                                        name="status"
                                        render={({ field }) => (
                                            <FormItem className="gap-1.5">
                                                <FormLabel>Status</FormLabel>
                                                <Select
                                                    value={field.value}
                                                    onValueChange={(value) =>
                                                        field.onChange(
                                                            value === 'pending'
                                                                ? 'pending'
                                                                : 'confirmed',
                                                        )
                                                    }
                                                >
                                                    <FormControl>
                                                        <SelectTrigger className="h-10 w-full">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                    </FormControl>
                                                    <SelectContent>
                                                        <SelectItem value="confirmed">
                                                            Confirmed (received)
                                                        </SelectItem>
                                                        <SelectItem value="pending">
                                                            Pending (awaiting
                                                            confirmation)
                                                        </SelectItem>
                                                    </SelectContent>
                                                </Select>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />

                                    {watchedStatus === 'confirmed' && (
                                        <FormField
                                            control={form.control}
                                            name="paid_at"
                                            render={({ field }) => (
                                                <FormItem className="min-w-0 gap-1.5">
                                                    <FormLabel>
                                                        Received Date &amp; Time
                                                        <span
                                                            aria-hidden="true"
                                                            className="text-destructive"
                                                        >
                                                            *
                                                        </span>
                                                    </FormLabel>
                                                    <FormControl>
                                                        <Input
                                                            type="datetime-local"
                                                            className="h-10"
                                                            {...field}
                                                        />
                                                    </FormControl>
                                                    <FormMessage />
                                                </FormItem>
                                            )}
                                        />
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <FormField
                                    control={form.control}
                                    name="payer_type"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>Payer</FormLabel>
                                            <Select
                                                value={field.value}
                                                onValueChange={(value) => {
                                                    const nextType =
                                                        value === 'third_party'
                                                            ? 'third_party'
                                                            : 'client';
                                                    field.onChange(nextType);
                                                    if (nextType === 'client') {
                                                        form.setValue(
                                                            'payer_name',
                                                            '',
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
                                                    <SelectItem value="client">
                                                        {labels.client}
                                                    </SelectItem>
                                                    {(organization?.acceptsThirdPartyPayers !==
                                                        false ||
                                                        isEditing ||
                                                        watchedPayerType ===
                                                            'third_party') && (
                                                        <SelectItem value="third_party">
                                                            Third party
                                                        </SelectItem>
                                                    )}
                                                </SelectContent>
                                            </Select>
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={form.control}
                                    name="provider_reference"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Reference (optional)
                                            </FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="text"
                                                    autoComplete="off"
                                                    spellCheck={false}
                                                    placeholder="Receipt or transfer ref…"
                                                    className="h-10"
                                                    {...field}
                                                />
                                            </FormControl>
                                        </FormItem>
                                    )}
                                />
                            </div>

                            {watchedPayerType === 'third_party' && (
                                <FormField
                                    control={form.control}
                                    name="payer_name"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Third-Party Payer Name
                                                <span
                                                    aria-hidden="true"
                                                    className="text-destructive"
                                                >
                                                    *
                                                </span>
                                            </FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="text"
                                                    autoComplete="off"
                                                    autoCapitalize="words"
                                                    placeholder="Insurer, sponsor, or company name…"
                                                    className="h-10"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            )}

                            {isEditing && (
                                <FormField
                                    control={form.control}
                                    name="notes"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Notes (optional)
                                            </FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="text"
                                                    autoComplete="off"
                                                    placeholder="Optional correction note…"
                                                    className="h-10"
                                                    {...field}
                                                />
                                            </FormControl>
                                        </FormItem>
                                    )}
                                />
                            )}
                        </div>

                        <SheetFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/70 px-5 py-3.5 sm:flex-row sm:justify-end">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => onOpenChange(false)}
                                disabled={processing}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                disabled={processing || blockedByGuardrail}
                            >
                                {processing && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>
                                    {processing
                                        ? 'Saving…'
                                        : isEditing
                                          ? 'Save Changes'
                                          : 'Save Payment'}
                                </span>
                            </Button>
                        </SheetFooter>
                    </form>
                </Form>
            </SheetContent>
        </Sheet>
    );
}
