import { useForm } from '@inertiajs/react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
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

type PaymentFormValues = {
    client_id: string;
    service_record_id: string;
    amount: string;
    method: string;
    status: 'confirmed' | 'pending';
    payer_type: 'client' | 'third_party';
    payer_name: string;
    provider_reference: string;
    paid_at: string;
    notes: string;
};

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
    const { labels, paymentMethods } = useWorkspaceOrganization();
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

    const { data, setData, post, patch, processing, errors, clearErrors } =
        useForm<PaymentFormValues>({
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
        });

    useEffect(() => {
        if (!open) {
            return;
        }

        clearErrors();
        setAmountManuallyEdited(false);
        setConfirmAlreadyPaid(false);
        setConfirmOverpayment(false);

        if (editingPayment) {
            setSelectedClientRecords([]);
            setSelectedClientLabel(editingPayment.clientName ?? '');
            setData({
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
        setData({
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
        clearErrors,
        setData,
    ]);

    const availableServiceRecords = useMemo<PaymentServiceRecordOption[]>(() => {
        if (fixedClient) {
            return fixedClient.serviceRecords;
        }

        if (selectedClientRecords.length > 0) {
            return selectedClientRecords;
        }

        return (
            clients.find((client) => client.id === data.client_id)
                ?.serviceRecords ?? []
        );
    }, [fixedClient, clients, data.client_id, selectedClientRecords]);

    const selectedServiceRecord = useMemo(
        () =>
            availableServiceRecords.find(
                (record) => record.id === data.service_record_id,
            ),
        [availableServiceRecords, data.service_record_id],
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
            (Number.parseFloat(data.amount) || 0) * 100,
        );

        const isAlreadyPaid = billedMinor > 0 && balanceDueMinor === 0;
        const projectedTotalMinor =
            confirmedMinor + pendingMinor + enteredMinor;
        const overageMinor =
            billedMinor > 0 ? Math.max(0, projectedTotalMinor - billedMinor) : 0;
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
    }, [isEditing, selectedServiceRecord, data.amount]);

    useEffect(() => {
        setConfirmAlreadyPaid(false);
        setConfirmOverpayment(false);
    }, [data.service_record_id]);

    const blockedByGuardrail =
        (guardrails.isAlreadyPaid && !confirmAlreadyPaid) ||
        (guardrails.isOverpayment && !confirmOverpayment);

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (blockedByGuardrail) {
            return;
        }

        if (editingPayment) {
            patch(updatePayment.url(editingPayment.id), {
                preserveScroll: true,
                onSuccess: () => onOpenChange(false),
            });
            return;
        }

        post(storePayment.url(), {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>
                        {isEditing ? 'Edit Pending Payment' : 'Record Payment'}
                    </DialogTitle>
                    <DialogDescription>
                        {isEditing
                            ? `Update pending payment details for ${editingPayment.clientName ?? labels.client}${editingPayment.serviceRecordTitle ? ` (${editingPayment.serviceRecordTitle})` : ''}.`
                            : fixedClient
                              ? `Record a payment in ${currency} for ${fixedClient.displayName}.`
                              : `Log a confirmed or pending payment in ${currency}.`}
                    </DialogDescription>
                </DialogHeader>

                <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="flex flex-col gap-4"
                >
                    {!isEditing && !fixedClient && (
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="payment-client-id">
                                {labels.client}
                                <span
                                    aria-hidden="true"
                                    className="text-destructive"
                                >
                                    *
                                </span>
                            </Label>
                            <ClientCombobox
                                id="payment-client-id"
                                value={data.client_id}
                                selectedLabel={selectedClientLabel}
                                includeServiceRecords
                                currency={currency}
                                placeholder={`Search ${labels.client.toLowerCase()} by name or phone…`}
                                onSelect={(
                                    chosen: ClientSearchResult | null,
                                ) => {
                                    setSelectedClientRecords(
                                        chosen?.serviceRecords ?? [],
                                    );
                                    setSelectedClientLabel(
                                        chosen
                                            ? `${chosen.displayName}${chosen.phone ? ` (${chosen.phone})` : ''}`
                                            : '',
                                    );
                                    setData((previous) => ({
                                        ...previous,
                                        client_id: chosen?.id ?? '',
                                        service_record_id: '',
                                    }));
                                }}
                            />
                            {errors.client_id && (
                                <p className="text-xs text-destructive">
                                    {errors.client_id}
                                </p>
                            )}
                        </div>
                    )}

                    {!isEditing && (
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="payment-service-record-id">
                                Linked {labels.serviceRecord} (optional)
                            </Label>
                            <Select
                                disabled={availableServiceRecords.length === 0}
                                value={data.service_record_id || 'none'}
                                onValueChange={(value) => {
                                    const nextId =
                                        value === 'none' ? '' : value;
                                    const selected =
                                        availableServiceRecords.find(
                                            (record) => record.id === nextId,
                                        );

                                    const suggested =
                                        selected?.suggestedAmountFormatted ??
                                        selected?.defaultPriceFormatted;

                                    setData((previous) => ({
                                        ...previous,
                                        service_record_id: nextId,
                                        amount:
                                            (!amountManuallyEdited ||
                                                previous.amount.trim() ===
                                                    '') &&
                                            suggested
                                                ? suggested
                                                : previous.amount,
                                    }));
                                }}
                            >
                                <SelectTrigger
                                    id="payment-service-record-id"
                                    className="h-10 w-full"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">
                                        {availableServiceRecords.length === 0
                                            ? `No ${labels.serviceRecords.toLowerCase()} available`
                                            : 'Unlinked / general payment'}
                                    </SelectItem>
                                    {availableServiceRecords.map((record) => (
                                        <SelectItem
                                            key={record.id}
                                            value={record.id}
                                        >
                                            {record.title}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {errors.service_record_id && (
                                <p className="text-xs text-destructive">
                                    {errors.service_record_id}
                                </p>
                            )}
                        </div>
                    )}

                    {guardrails.isAlreadyPaid && (
                        <Alert className="border-amber-500/40 bg-status-warning text-status-warning-foreground">
                            <AlertTriangle className="size-4" />
                            <AlertTitle>
                                This {labels.serviceRecord.toLowerCase()} is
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
                                <label className="flex items-center gap-2 text-xs font-medium text-foreground">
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
                                <label className="flex items-center gap-2 text-xs font-medium text-foreground">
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
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="payment-amount">
                                Amount ({currency})
                                <span
                                    aria-hidden="true"
                                    className="text-destructive"
                                >
                                    *
                                </span>
                            </Label>
                            <Input
                                id="payment-amount"
                                name="amount"
                                type="number"
                                inputMode="decimal"
                                step="0.01"
                                min="0.01"
                                required
                                autoComplete="off"
                                placeholder="0.00…"
                                value={data.amount}
                                aria-invalid={
                                    Boolean(errors.amount) || undefined
                                }
                                onChange={(event) => {
                                    setAmountManuallyEdited(true);
                                    setData('amount', event.target.value);
                                }}
                                className="h-10 tabular-nums"
                            />
                            {errors.amount && (
                                <p className="text-xs text-destructive">
                                    {errors.amount}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="payment-method">
                                Payment Method
                                <span
                                    aria-hidden="true"
                                    className="text-destructive"
                                >
                                    *
                                </span>
                            </Label>
                            <Select
                                value={data.method}
                                onValueChange={(value) =>
                                    setData('method', value)
                                }
                            >
                                <SelectTrigger
                                    id="payment-method"
                                    className="h-10 w-full"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {Object.entries(paymentMethods).map(
                                        ([key, label]) => (
                                            <SelectItem key={key} value={key}>
                                                {label}
                                            </SelectItem>
                                        ),
                                    )}
                                </SelectContent>
                            </Select>
                            {errors.method && (
                                <p className="text-xs text-destructive">
                                    {errors.method}
                                </p>
                            )}
                        </div>
                    </div>

                    {!isEditing && (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="payment-status">Status</Label>
                                <Select
                                    value={data.status}
                                    onValueChange={(value) =>
                                        setData(
                                            'status',
                                            value === 'pending'
                                                ? 'pending'
                                                : 'confirmed',
                                        )
                                    }
                                >
                                    <SelectTrigger
                                        id="payment-status"
                                        className="h-10 w-full"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="confirmed">
                                            Confirmed (received)
                                        </SelectItem>
                                        <SelectItem value="pending">
                                            Pending (awaiting confirmation)
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                                {errors.status && (
                                    <p className="text-xs text-destructive">
                                        {errors.status}
                                    </p>
                                )}
                            </div>

                            {data.status === 'confirmed' && (
                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="payment-paid-at">
                                        Received Date &amp; Time
                                        <span
                                            aria-hidden="true"
                                            className="text-destructive"
                                        >
                                            *
                                        </span>
                                    </Label>
                                    <Input
                                        id="payment-paid-at"
                                        name="paid_at"
                                        type="datetime-local"
                                        required
                                        value={data.paid_at}
                                        onChange={(event) =>
                                            setData(
                                                'paid_at',
                                                event.target.value,
                                            )
                                        }
                                        className="h-10"
                                    />
                                    {errors.paid_at && (
                                        <p className="text-xs text-destructive">
                                            {errors.paid_at}
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="payment-payer-type">Payer</Label>
                            <Select
                                value={data.payer_type}
                                onValueChange={(value) => {
                                    const nextType =
                                        value === 'third_party'
                                            ? 'third_party'
                                            : 'client';
                                    setData((previous) => ({
                                        ...previous,
                                        payer_type: nextType,
                                        payer_name:
                                            nextType === 'client'
                                                ? ''
                                                : previous.payer_name,
                                    }));
                                }}
                            >
                                <SelectTrigger
                                    id="payment-payer-type"
                                    className="h-10 w-full"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="client">
                                        {labels.client}
                                    </SelectItem>
                                    <SelectItem value="third_party">
                                        Third party
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="payment-reference">
                                Reference (optional)
                            </Label>
                            <Input
                                id="payment-reference"
                                name="provider_reference"
                                type="text"
                                autoComplete="off"
                                spellCheck={false}
                                placeholder="Receipt or transfer ref…"
                                value={data.provider_reference}
                                onChange={(event) =>
                                    setData(
                                        'provider_reference',
                                        event.target.value,
                                    )
                                }
                                className="h-10"
                            />
                        </div>
                    </div>

                    {data.payer_type === 'third_party' && (
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="payment-payer-name">
                                Third-Party Payer Name
                                <span
                                    aria-hidden="true"
                                    className="text-destructive"
                                >
                                    *
                                </span>
                            </Label>
                            <Input
                                id="payment-payer-name"
                                name="payer_name"
                                type="text"
                                required
                                autoComplete="off"
                                placeholder="Insurer, sponsor, or company name…"
                                value={data.payer_name}
                                onChange={(event) =>
                                    setData('payer_name', event.target.value)
                                }
                                className="h-10"
                            />
                            {errors.payer_name && (
                                <p className="text-xs text-destructive">
                                    {errors.payer_name}
                                </p>
                            )}
                        </div>
                    )}

                    {isEditing && (
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="payment-notes">
                                Notes (optional)
                            </Label>
                            <Input
                                id="payment-notes"
                                name="notes"
                                type="text"
                                autoComplete="off"
                                placeholder="Optional correction note…"
                                value={data.notes}
                                onChange={(event) =>
                                    setData('notes', event.target.value)
                                }
                                className="h-10"
                            />
                        </div>
                    )}

                    <DialogFooter className="gap-2 pt-2">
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
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
