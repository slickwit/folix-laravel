import { AlertCircle, AlertTriangle, Loader2, Lock } from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { store as storePayment } from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import type { PaymentServiceRecordOption } from '@/types';

export type CollectPaymentDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    client: {
        id: string;
        displayName: string;
    };
    serviceRecords: PaymentServiceRecordOption[];
    initialServiceRecordId?: string;
    currency?: string;
    defaultPaidAtLocal?: string;
    onSaved?: () => void;
};

export function CollectPaymentDialog({
    open,
    onOpenChange,
    client,
    serviceRecords,
    initialServiceRecordId = '',
    currency = 'PHP',
    defaultPaidAtLocal = '',
    onSaved,
}: CollectPaymentDialogProps) {
    const { organization, labels, paymentMethods } = useWorkspaceOrganization();
    const acceptsThirdParty = organization?.acceptsThirdPartyPayers !== false;
    const methodKeys = Object.keys(paymentMethods);
    const defaultMethod = methodKeys[0] ?? 'cash';

    const [serviceRecordId, setServiceRecordId] = useState('');
    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState(defaultMethod);
    const [status, setStatus] = useState<'confirmed' | 'pending'>('confirmed');
    const [payerType, setPayerType] = useState<'client' | 'third_party'>(
        'client',
    );
    const [payerName, setPayerName] = useState('');
    const [reference, setReference] = useState('');
    const [paidAt, setPaidAt] = useState('');
    const [notes, setNotes] = useState('');
    const [allowOverpayment, setAllowOverpayment] = useState(false);

    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState<string | null>(null);

    const unpaidRecords = useMemo(
        () => serviceRecords.filter((r) => (r.balanceDueMinor ?? 0) > 0),
        [serviceRecords],
    );

    useEffect(() => {
        if (!open) {
            return;
        }

        const initialRecord =
            (initialServiceRecordId
                ? serviceRecords.find((r) => r.id === initialServiceRecordId)
                : null) ??
            unpaidRecords[0] ??
            null;

        setServiceRecordId(initialRecord?.id ?? '');
        setAmount(
            initialRecord && (initialRecord.balanceDueMinor ?? 0) > 0
                ? ((initialRecord.balanceDueMinor ?? 0) / 100).toFixed(2)
                : '',
        );
        setMethod(defaultMethod);
        setStatus('confirmed');
        setPayerType('client');
        setPayerName('');
        setReference('');
        setPaidAt(defaultPaidAtLocal);
        setNotes('');
        setAllowOverpayment(false);
        setFormError(null);
    }, [
        open,
        initialServiceRecordId,
        serviceRecords,
        unpaidRecords,
        defaultMethod,
        defaultPaidAtLocal,
    ]);

    const selectedRecord = useMemo(
        () => serviceRecords.find((r) => r.id === serviceRecordId) ?? null,
        [serviceRecords, serviceRecordId],
    );

    const remainingMinor = selectedRecord?.balanceDueMinor ?? 0;
    const enteredMinor = Math.round((Number.parseFloat(amount) || 0) * 100);
    const isOverpayment =
        selectedRecord !== null &&
        (selectedRecord.billedAmountMinor ?? 0) > 0 &&
        enteredMinor > 0 &&
        enteredMinor > remainingMinor;

    const handleRecordChange = (nextVal: string) => {
        const nextId = nextVal === 'none' ? '' : nextVal;
        setServiceRecordId(nextId);
        setAllowOverpayment(false);

        const match = serviceRecords.find((r) => r.id === nextId);
        if (match && (match.balanceDueMinor ?? 0) > 0) {
            setAmount(((match.balanceDueMinor ?? 0) / 100).toFixed(2));
        }
    };

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setFormError(null);

        if (enteredMinor <= 0) {
            setFormError('Enter a payment amount greater than 0.');
            return;
        }
        if (isOverpayment && !allowOverpayment) {
            setFormError(
                'Confirm the overpayment checkbox below before saving.',
            );
            return;
        }
        if (payerType === 'third_party' && payerName.trim() === '') {
            setFormError('Enter the third-party / HMO payer name.');
            return;
        }
        if (status === 'confirmed' && paidAt.trim() === '') {
            setFormError('Enter the date and time this payment was received.');
            return;
        }

        setSaving(true);
        try {
            const result = await postJson<{ message?: string }>(
                storePayment.url(),
                {
                    client_id: client.id,
                    service_record_id: serviceRecordId || null,
                    amount: amount.trim(),
                    method,
                    status,
                    payer_type: acceptsThirdParty ? payerType : 'client',
                    payer_name:
                        acceptsThirdParty && payerType === 'third_party'
                            ? payerName.trim()
                            : null,
                    provider_reference: reference.trim() || null,
                    paid_at: status === 'confirmed' ? paidAt : null,
                    notes: notes.trim() || null,
                    enforce_overpayment_guard: true,
                    allow_overpayment: allowOverpayment,
                },
            );

            if (!result.ok) {
                const firstErr = Object.values(result.errors)[0]?.[0];
                setFormError(
                    firstErr ?? result.message ?? 'Could not record payment.',
                );
                return;
            }

            toast.success(result.data?.message || 'Payment recorded.');
            onOpenChange(false);
            onSaved?.();
        } catch {
            setFormError('Network error while saving payment.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-lg"
            >
                <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                    <SheetTitle>Collect Payment</SheetTitle>
                    <SheetDescription className="text-xs">
                        Record a full or partial payment for{' '}
                        <span className="font-medium text-foreground">
                            {client.displayName}
                        </span>
                        .
                    </SheetDescription>
                </SheetHeader>

                <form
                    onSubmit={(e) => void handleSubmit(e)}
                    noValidate
                    className="flex min-h-0 flex-1 flex-col overflow-hidden"
                >
                    <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4">
                        <div className="flex h-9 items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 text-sm font-medium text-foreground">
                            <Lock
                                aria-hidden="true"
                                className="size-3.5 shrink-0 text-muted-foreground"
                            />
                            <span className="truncate">
                                {client.displayName}
                            </span>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="collect-sr">
                                Linked {labels.serviceRecord}
                            </Label>
                            <Select
                                value={serviceRecordId || 'none'}
                                onValueChange={handleRecordChange}
                            >
                                <SelectTrigger
                                    id="collect-sr"
                                    className="h-9 w-full"
                                >
                                    <SelectValue placeholder="Unlinked / general payment" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="none">
                                        Unlinked / general payment
                                    </SelectItem>
                                    {serviceRecords.map((rec) => {
                                        const due = rec.balanceDueMinor ?? 0;
                                        return (
                                            <SelectItem
                                                key={rec.id}
                                                value={rec.id}
                                            >
                                                {rec.title}
                                                {due > 0
                                                    ? ` — Due ${formatMinorAmount(due, currency)}`
                                                    : ' (Settled)'}
                                            </SelectItem>
                                        );
                                    })}
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                    <Label htmlFor="collect-amount">
                                        Amount ({currency})
                                        <span className="text-destructive">
                                            {' '}
                                            *
                                        </span>
                                    </Label>
                                    {remainingMinor > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setAmount(
                                                    (
                                                        remainingMinor / 100
                                                    ).toFixed(2),
                                                );
                                                setAllowOverpayment(false);
                                            }}
                                            className="cursor-pointer text-[11px] font-medium text-primary hover:underline tabular-nums"
                                        >
                                            Fill{' '}
                                            {formatMinorAmount(
                                                remainingMinor,
                                                currency,
                                            )}
                                        </button>
                                    )}
                                </div>
                                <Input
                                    id="collect-amount"
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    inputMode="decimal"
                                    value={amount}
                                    onChange={(e) => {
                                        setAmount(e.target.value);
                                        setAllowOverpayment(false);
                                    }}
                                    placeholder="0.00"
                                    className="h-9 tabular-nums"
                                    required
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="collect-method">
                                    Payment Method
                                </Label>
                                <Select
                                    value={method}
                                    onValueChange={setMethod}
                                >
                                    <SelectTrigger
                                        id="collect-method"
                                        className="h-9 w-full"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {methodKeys.map((key) => (
                                            <SelectItem key={key} value={key}>
                                                {paymentMethods[key]}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        {isOverpayment && (
                            <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200 [&>svg]:text-amber-600 dark:[&>svg]:text-amber-400">
                                <AlertTriangle aria-hidden="true" />
                                <AlertDescription className="space-y-2 text-xs">
                                    <p>
                                        This amount exceeds the remaining
                                        balance of{' '}
                                        <strong className="tabular-nums">
                                            {formatMinorAmount(
                                                remainingMinor,
                                                currency,
                                            )}
                                        </strong>
                                        .
                                    </p>
                                    <label className="flex cursor-pointer items-center gap-2 font-medium">
                                        <Checkbox
                                            checked={allowOverpayment}
                                            onCheckedChange={(checked) =>
                                                setAllowOverpayment(
                                                    checked === true,
                                                )
                                            }
                                        />
                                        <span>Allow overpayment</span>
                                    </label>
                                </AlertDescription>
                            </Alert>
                        )}

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="collect-status">Status</Label>
                                <Select
                                    value={status}
                                    onValueChange={(val) =>
                                        setStatus(
                                            val as 'confirmed' | 'pending',
                                        )
                                    }
                                >
                                    <SelectTrigger
                                        id="collect-status"
                                        className="h-9 w-full"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="confirmed">
                                            Confirmed (Received)
                                        </SelectItem>
                                        <SelectItem value="pending">
                                            Pending Verification
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            {status === 'confirmed' && (
                                <div className="min-w-0 space-y-1.5">
                                    <Label htmlFor="collect-paid-at">
                                        Date Received
                                    </Label>
                                    <Input
                                        id="collect-paid-at"
                                        type="datetime-local"
                                        value={paidAt}
                                        onChange={(e) =>
                                            setPaidAt(e.target.value)
                                        }
                                        className="h-9 min-w-0"
                                        required
                                    />
                                </div>
                            )}
                        </div>

                        {acceptsThirdParty && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <Label htmlFor="collect-payer-type">
                                        Payer
                                    </Label>
                                    <Select
                                        value={payerType}
                                        onValueChange={(val) =>
                                            setPayerType(
                                                val as 'client' | 'third_party',
                                            )
                                        }
                                    >
                                        <SelectTrigger
                                            id="collect-payer-type"
                                            className="h-9 w-full"
                                        >
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="client">
                                                {labels.client}
                                            </SelectItem>
                                            <SelectItem value="third_party">
                                                HMO / Third-Party
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                {payerType === 'third_party' && (
                                    <div className="space-y-1.5">
                                        <Label htmlFor="collect-payer-name">
                                            Payer Name
                                            <span className="text-destructive">
                                                {' '}
                                                *
                                            </span>
                                        </Label>
                                        <Input
                                            id="collect-payer-name"
                                            value={payerName}
                                            onChange={(e) =>
                                                setPayerName(e.target.value)
                                            }
                                            placeholder="e.g. Maxicare, Intellicare"
                                            className="h-9"
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="collect-ref">
                                Reference # (optional)
                            </Label>
                            <Input
                                id="collect-ref"
                                value={reference}
                                onChange={(e) => setReference(e.target.value)}
                                placeholder="GCash ref, bank slip, or LOA #"
                                className="h-9"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="collect-notes">
                                Notes (optional)
                            </Label>
                            <Textarea
                                id="collect-notes"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Optional payment notes…"
                                rows={2}
                            />
                        </div>

                        {formError && (
                            <Alert variant="destructive">
                                <AlertCircle aria-hidden="true" />
                                <AlertDescription className="text-xs">
                                    {formError}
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
                        <Button type="submit" disabled={saving}>
                            {saving && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            <span>
                                {saving ? 'Recording…' : 'Save Payment'}
                            </span>
                        </Button>
                    </SheetFooter>
                </form>
            </SheetContent>
        </Sheet>
    );
}
