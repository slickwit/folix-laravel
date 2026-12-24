import { useForm } from '@inertiajs/react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    confirm as confirmPayment,
    replace as replacePayment,
    voidMethod as voidPayment,
} from '@/actions/App/Http/Controllers/Workspace/PaymentController';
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
import { formatMinorAmount } from '@/components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import type { PaymentItem, PaymentServiceRecordOption } from '@/types';

const selectClass =
    'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50';

export function ConfirmPaymentDialog({
    payment,
    serviceRecords = [],
    defaultPaidAtLocal,
    onOpenChange,
}: {
    payment: PaymentItem | null;
    serviceRecords?: PaymentServiceRecordOption[];
    defaultPaidAtLocal: string;
    onOpenChange: (open: boolean) => void;
}) {
    const [confirmOverpayment, setConfirmOverpayment] = useState(false);
    const { data, setData, post, processing, errors, clearErrors } = useForm({
        paid_at: defaultPaidAtLocal,
    });

    useEffect(() => {
        if (!payment) {
            return;
        }

        clearErrors();
        setConfirmOverpayment(false);
        setData('paid_at', defaultPaidAtLocal);
    }, [payment, defaultPaidAtLocal, clearErrors, setData]);

    const matchedRecord = payment?.serviceRecordId
        ? serviceRecords.find((r) => r.id === payment.serviceRecordId)
        : undefined;

    const billedMinor =
        matchedRecord?.billedAmountMinor ??
        payment?.serviceRecordBilledMinor ??
        0;
    const confirmedMinor =
        matchedRecord?.confirmedPaidMinor ??
        payment?.serviceRecordConfirmedPaidMinor ??
        0;
    const projectedTotalMinor =
        confirmedMinor + (payment?.amountMinor ?? 0);
    const overageMinor =
        billedMinor > 0 ? Math.max(0, projectedTotalMinor - billedMinor) : 0;
    const exceedsBilled = payment !== null && billedMinor > 0 && overageMinor > 0;
    const alreadyPaid = billedMinor > 0 && confirmedMinor >= billedMinor;

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (!payment || (exceedsBilled && !confirmOverpayment)) {
            return;
        }

        post(confirmPayment.url(payment.id), {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        });
    };

    const paymentError = (errors as Record<string, string | undefined>).payment;

    return (
        <Dialog open={payment !== null} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Confirm Payment</DialogTitle>
                    <DialogDescription>
                        {payment
                            ? `Confirm receipt of ${formatMinorAmount(payment.amountMinor, payment.currency)} (${payment.methodLabel}).`
                            : ''}
                    </DialogDescription>
                </DialogHeader>

                <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="flex flex-col gap-4"
                >
                    {paymentError && (
                        <p role="alert" className="text-sm text-destructive">
                            {paymentError}
                        </p>
                    )}

                    {exceedsBilled && payment && (
                        <Alert className="border-amber-500/40 bg-status-warning text-status-warning-foreground">
                            <AlertTriangle className="size-4" />
                            <AlertTitle>
                                {alreadyPaid
                                    ? 'Linked service is already fully paid'
                                    : `Confirming exceeds billed total by ${formatMinorAmount(overageMinor, payment.currency)}`}
                            </AlertTitle>
                            <AlertDescription className="space-y-2.5">
                                <p className="tabular-nums">
                                    Billed:{' '}
                                    <strong>
                                        {formatMinorAmount(
                                            billedMinor,
                                            payment.currency,
                                        )}
                                    </strong>{' '}
                                    · Confirmed:{' '}
                                    <strong>
                                        {formatMinorAmount(
                                            confirmedMinor,
                                            payment.currency,
                                        )}
                                    </strong>{' '}
                                    · This payment:{' '}
                                    <strong>
                                        {formatMinorAmount(
                                            payment.amountMinor,
                                            payment.currency,
                                        )}
                                    </strong>
                                    . You can <strong>Edit</strong> this pending
                                    payment first if the amount needs
                                    adjustment.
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
                                    <span>Confirm overpayment anyway</span>
                                </label>
                            </AlertDescription>
                        </Alert>
                    )}

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="confirm-paid-at">
                            Received Date &amp; Time
                        </Label>
                        <Input
                            id="confirm-paid-at"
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

                    <DialogFooter className="gap-2">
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
                            disabled={
                                processing ||
                                (exceedsBilled && !confirmOverpayment)
                            }
                        >
                            {processing && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            <span>
                                {processing
                                    ? 'Confirming…'
                                    : 'Confirm Receipt'}
                            </span>
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export function VoidPaymentDialog({
    payment,
    onOpenChange,
}: {
    payment: PaymentItem | null;
    onOpenChange: (open: boolean) => void;
}) {
    const { data, setData, post, processing, errors, clearErrors } = useForm({
        reason: '',
    });

    useEffect(() => {
        if (!payment) {
            return;
        }

        clearErrors();
        setData('reason', '');
    }, [payment, clearErrors, setData]);

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (!payment) {
            return;
        }

        post(voidPayment.url(payment.id), {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        });
    };

    const paymentError = (errors as Record<string, string | undefined>).payment;

    return (
        <Dialog open={payment !== null} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Void Payment</DialogTitle>
                    <DialogDescription>
                        {payment
                            ? `Mark ${formatMinorAmount(payment.amountMinor, payment.currency)} (${payment.methodLabel}) as erroneous. The entry remains preserved in the ledger.`
                            : ''}
                    </DialogDescription>
                </DialogHeader>

                <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="flex flex-col gap-4"
                >
                    {paymentError && (
                        <p role="alert" className="text-sm text-destructive">
                            {paymentError}
                        </p>
                    )}

                    {exceedsBilled && payment && (
                        <Alert className="border-amber-500/40 bg-status-warning text-status-warning-foreground">
                            <AlertTriangle className="size-4" />
                            <AlertTitle>
                                {alreadyPaid
                                    ? 'Linked service is already fully paid'
                                    : `Confirming exceeds billed total by ${formatMinorAmount(overageMinor, payment.currency)}`}
                            </AlertTitle>
                            <AlertDescription className="space-y-2.5">
                                <p className="tabular-nums">
                                    Billed:{' '}
                                    <strong>
                                        {formatMinorAmount(
                                            billedMinor,
                                            payment.currency,
                                        )}
                                    </strong>{' '}
                                    · Confirmed:{' '}
                                    <strong>
                                        {formatMinorAmount(
                                            confirmedMinor,
                                            payment.currency,
                                        )}
                                    </strong>{' '}
                                    · This payment:{' '}
                                    <strong>
                                        {formatMinorAmount(
                                            payment.amountMinor,
                                            payment.currency,
                                        )}
                                    </strong>
                                    . You can <strong>Edit</strong> this pending
                                    payment first if the amount needs
                                    adjustment.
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
                                    <span>Confirm overpayment anyway</span>
                                </label>
                            </AlertDescription>
                        </Alert>
                    )}

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="void-reason">
                            Reason
                            <span aria-hidden="true" className="text-destructive">
                                *
                            </span>
                        </Label>
                        <textarea
                            id="void-reason"
                            name="reason"
                            rows={3}
                            required
                            autoComplete="off"
                            placeholder="Explain why this entry is being voided…"
                            value={data.reason}
                            onChange={(event) =>
                                setData('reason', event.target.value)
                            }
                            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        />
                        {errors.reason && (
                            <p className="text-xs text-destructive">
                                {errors.reason}
                            </p>
                        )}
                    </div>

                    <DialogFooter className="gap-2">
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
                            variant="destructive"
                            disabled={processing}
                        >
                            {processing && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            <span>
                                {processing ? 'Voiding…' : 'Void Payment'}
                            </span>
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export function ReplacePaymentDialog({
    payment,
    serviceRecords = [],
    defaultPaidAtLocal,
    onOpenChange,
}: {
    payment: PaymentItem | null;
    serviceRecords?: PaymentServiceRecordOption[];
    defaultPaidAtLocal: string;
    onOpenChange: (open: boolean) => void;
}) {
    const { labels, paymentMethods } = useWorkspaceOrganization();

    const { data, setData, post, processing, errors, clearErrors } = useForm({
        amount: '',
        method: 'cash',
        payer_type: 'client' as 'client' | 'third_party',
        payer_name: '',
        provider_reference: '',
        paid_at: defaultPaidAtLocal,
        service_record_id: '',
        reason: '',
    });

    useEffect(() => {
        if (!payment) {
            return;
        }

        clearErrors();
        setData({
            amount: payment.amountFormatted,
            method: payment.method,
            payer_type:
                payment.payerType === 'third_party' ? 'third_party' : 'client',
            payer_name: payment.payerName ?? '',
            provider_reference: payment.providerReference ?? '',
            paid_at: payment.paidAtLocal ?? defaultPaidAtLocal,
            service_record_id: payment.serviceRecordId ?? '',
            reason: '',
        });
    }, [payment, defaultPaidAtLocal, clearErrors, setData]);

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (!payment) {
            return;
        }

        post(replacePayment.url(payment.id), {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        });
    };

    const paymentError = (errors as Record<string, string | undefined>).payment;

    return (
        <Dialog open={payment !== null} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Void &amp; Replace Confirmed Payment</DialogTitle>
                    <DialogDescription>
                        {payment
                            ? `The original ${formatMinorAmount(payment.amountMinor, payment.currency)} entry will be marked voided and linked to this confirmed replacement.`
                            : ''}
                    </DialogDescription>
                </DialogHeader>

                <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="flex flex-col gap-4"
                >
                    {paymentError && (
                        <p role="alert" className="text-sm text-destructive">
                            {paymentError}
                        </p>
                    )}

                    {exceedsBilled && payment && (
                        <Alert className="border-amber-500/40 bg-status-warning text-status-warning-foreground">
                            <AlertTriangle className="size-4" />
                            <AlertTitle>
                                {alreadyPaid
                                    ? 'Linked service is already fully paid'
                                    : `Confirming exceeds billed total by ${formatMinorAmount(overageMinor, payment.currency)}`}
                            </AlertTitle>
                            <AlertDescription className="space-y-2.5">
                                <p className="tabular-nums">
                                    Billed:{' '}
                                    <strong>
                                        {formatMinorAmount(
                                            billedMinor,
                                            payment.currency,
                                        )}
                                    </strong>{' '}
                                    · Confirmed:{' '}
                                    <strong>
                                        {formatMinorAmount(
                                            confirmedMinor,
                                            payment.currency,
                                        )}
                                    </strong>{' '}
                                    · This payment:{' '}
                                    <strong>
                                        {formatMinorAmount(
                                            payment.amountMinor,
                                            payment.currency,
                                        )}
                                    </strong>
                                    . You can <strong>Edit</strong> this pending
                                    payment first if the amount needs
                                    adjustment.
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
                                    <span>Confirm overpayment anyway</span>
                                </label>
                            </AlertDescription>
                        </Alert>
                    )}

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="replace-amount">
                                Corrected Amount ({payment?.currency ?? 'PHP'})
                                <span aria-hidden="true" className="text-destructive">
                                    *
                                </span>
                            </Label>
                            <Input
                                id="replace-amount"
                                name="amount"
                                type="number"
                                inputMode="decimal"
                                step="0.01"
                                min="0.01"
                                required
                                value={data.amount}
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
                            <Label htmlFor="replace-method">
                                Payment Method
                            </Label>
                            <select
                                id="replace-method"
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
                        </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="replace-paid-at">
                                Received Date &amp; Time
                            </Label>
                            <Input
                                id="replace-paid-at"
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

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="replace-payer-type">Payer</Label>
                            <select
                                id="replace-payer-type"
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
                                <option value="third_party">Third party</option>
                            </select>
                        </div>
                    </div>

                    {data.payer_type === 'third_party' && (
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="replace-payer-name">
                                Third-Party Payer Name
                            </Label>
                            <Input
                                id="replace-payer-name"
                                name="payer_name"
                                type="text"
                                required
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

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="replace-reference">
                                Reference (optional)
                            </Label>
                            <Input
                                id="replace-reference"
                                name="provider_reference"
                                type="text"
                                autoComplete="off"
                                spellCheck={false}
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

                        {serviceRecords.length > 0 && (
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="replace-service-record">
                                    Linked {labels.serviceRecord}
                                </Label>
                                <select
                                    id="replace-service-record"
                                    name="service_record_id"
                                    value={data.service_record_id}
                                    onChange={(event) =>
                                        setData(
                                            'service_record_id',
                                            event.target.value,
                                        )
                                    }
                                    className={selectClass}
                                >
                                    <option value="">Unlinked</option>
                                    {serviceRecords.map((record) => (
                                        <option
                                            key={record.id}
                                            value={record.id}
                                        >
                                            {record.title}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </div>

                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="replace-reason">
                            Reason for Correction
                            <span aria-hidden="true" className="text-destructive">
                                *
                            </span>
                        </Label>
                        <textarea
                            id="replace-reason"
                            name="reason"
                            rows={2}
                            required
                            autoComplete="off"
                            placeholder="Explain what was wrong in the original entry…"
                            value={data.reason}
                            onChange={(event) =>
                                setData('reason', event.target.value)
                            }
                            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        />
                        {errors.reason && (
                            <p className="text-xs text-destructive">
                                {errors.reason}
                            </p>
                        )}
                    </div>

                    <DialogFooter className="gap-2 pt-1">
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
                            disabled={
                                processing ||
                                (exceedsBilled && !confirmOverpayment)
                            }
                        >
                            {processing && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            <span>
                                {processing
                                    ? 'Replacing…'
                                    : 'Void & Save Replacement'}
                            </span>
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
