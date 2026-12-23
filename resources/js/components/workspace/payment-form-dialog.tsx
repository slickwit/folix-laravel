import { useForm } from '@inertiajs/react';
import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { store as storePayment } from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import {
    ClientCombobox,
    type ClientSearchResult,
} from '@/components/client-combobox';
import { Button } from '@/components/ui/button';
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
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import type { PaymentClientOption, PaymentServiceRecordOption } from '@/types';

type PaymentFormDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    currency: string;
    defaultPaidAtLocal: string;
    initialServiceRecordId?: string;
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
};

const selectClass =
    'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50';

export function PaymentFormDialog({
    open,
    onOpenChange,
    currency,
    defaultPaidAtLocal,
    initialServiceRecordId = '',
    fixedClient,
    clients = [],
}: PaymentFormDialogProps) {
    const { labels, paymentMethods } = useWorkspaceOrganization();
    const methodKeys = Object.keys(paymentMethods);
    const defaultMethod = methodKeys[0] ?? 'cash';
    const [selectedClientRecords, setSelectedClientRecords] = useState<
        PaymentServiceRecordOption[]
    >([]);
    const [selectedClientLabel, setSelectedClientLabel] = useState('');

    const { data, setData, post, processing, errors, clearErrors } =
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
        });

    useEffect(() => {
        if (!open) {
            return;
        }

        const initialRecord =
            initialServiceRecordId !== ''
                ? fixedClient?.serviceRecords.find(
                      (record) => record.id === initialServiceRecordId,
                  )
                : undefined;

        clearErrors();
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
        });
    }, [
        open,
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

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        post(storePayment.url(), {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Record Payment</DialogTitle>
                    <DialogDescription>
                        {fixedClient
                            ? `Record a payment in ${currency} for ${fixedClient.displayName}.`
                            : `Log a confirmed or pending payment in ${currency}.`}
                    </DialogDescription>
                </DialogHeader>

                <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="flex flex-col gap-4"
                >
                    {!fixedClient && (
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
                                onSelect={(chosen: ClientSearchResult | null) => {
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

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="payment-service-record-id">
                            Linked {labels.serviceRecord} (optional)
                        </Label>
                        <select
                            id="payment-service-record-id"
                            name="service_record_id"
                            disabled={availableServiceRecords.length === 0}
                            value={data.service_record_id}
                            onChange={(event) => {
                                const nextId = event.target.value;
                                const selected = availableServiceRecords.find(
                                    (record) => record.id === nextId,
                                );

                                const suggested =
                                    selected?.suggestedAmountFormatted ??
                                    selected?.defaultPriceFormatted;

                                setData((previous) => ({
                                    ...previous,
                                    service_record_id: nextId,
                                    amount:
                                        previous.amount.trim() === '' &&
                                        suggested
                                            ? suggested
                                            : previous.amount,
                                }));
                            }}
                            className={selectClass}
                        >
                            <option value="">
                                {availableServiceRecords.length === 0
                                    ? `No ${labels.serviceRecords.toLowerCase()} available`
                                    : 'Unlinked / general payment'}
                            </option>
                            {availableServiceRecords.map((record) => (
                                <option key={record.id} value={record.id}>
                                    {record.title}
                                </option>
                            ))}
                        </select>
                        {errors.service_record_id && (
                            <p className="text-xs text-destructive">
                                {errors.service_record_id}
                            </p>
                        )}
                    </div>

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
                                onChange={(event) =>
                                    setData('amount', event.target.value)
                                }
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
                            <select
                                id="payment-method"
                                name="method"
                                value={data.method}
                                onChange={(event) =>
                                    setData('method', event.target.value)
                                }
                                className={selectClass}
                            >
                                {Object.entries(paymentMethods).map(
                                    ([key, label]) => (
                                        <option key={key} value={key}>
                                            {label}
                                        </option>
                                    ),
                                )}
                            </select>
                            {errors.method && (
                                <p className="text-xs text-destructive">
                                    {errors.method}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="payment-status">Status</Label>
                            <select
                                id="payment-status"
                                name="status"
                                value={data.status}
                                onChange={(event) => {
                                    const nextStatus =
                                        event.target.value === 'pending'
                                            ? 'pending'
                                            : 'confirmed';
                                    setData('status', nextStatus);
                                }}
                                className={selectClass}
                            >
                                <option value="confirmed">
                                    Confirmed (received)
                                </option>
                                <option value="pending">
                                    Pending (awaiting confirmation)
                                </option>
                            </select>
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
                                        setData('paid_at', event.target.value)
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

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="payment-payer-type">Payer</Label>
                            <select
                                id="payment-payer-type"
                                name="payer_type"
                                value={data.payer_type}
                                onChange={(event) => {
                                    const nextType =
                                        event.target.value === 'third_party'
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
                                className={selectClass}
                            >
                                <option value="client">{labels.client}</option>
                                <option value="third_party">
                                    Third party
                                </option>
                            </select>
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

                    <DialogFooter className="gap-2 pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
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
                                {processing ? 'Saving…' : 'Save Payment'}
                            </span>
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
