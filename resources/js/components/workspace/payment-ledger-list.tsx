import { Link, router } from '@inertiajs/react';
import {
    Ban,
    Check,
    Mail,
    Pencil,
    Printer,
    Receipt,
    RefreshCw,
} from 'lucide-react';
import { useState } from 'react';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { show as printPayment } from '@/actions/App/Http/Controllers/Workspace/PaymentPrintController';
import {
    send as sendPaymentReceipt,
    show as showPaymentReceipt,
} from '@/actions/App/Http/Controllers/Workspace/PaymentReceiptController';
import {
    SendClientMessageDialog,
    type ClientMessageWarning,
} from '@/components/send-client-message-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { buildPaymentReceiptMessage } from '@/lib/payment-receipt-message';
import type { PaymentItem } from '@/types';

type PaymentLedgerListProps = {
    payments: PaymentItem[];
    showClientLink?: boolean;
    emptyMessage?: string;
    onConfirm: (payment: PaymentItem) => void;
    onEdit?: (payment: PaymentItem) => void;
    onReplace: (payment: PaymentItem) => void;
    onVoid: (payment: PaymentItem) => void;
};

function statusBadgeVariant(
    status: PaymentItem['status'],
): 'success' | 'warning' | 'danger' {
    switch (status) {
        case 'confirmed':
            return 'success';
        case 'pending':
            return 'warning';
        case 'failed':
        case 'voided':
            return 'danger';
    }
}

function statusLabel(status: PaymentItem['status']): string {
    switch (status) {
        case 'confirmed':
            return 'Confirmed';
        case 'pending':
            return 'Pending';
        case 'failed':
            return 'Failed';
        case 'voided':
            return 'Voided';
    }
}

export function PaymentLedgerList({
    payments,
    showClientLink = false,
    emptyMessage = 'No payments recorded yet.',
    onConfirm,
    onEdit,
    onReplace,
    onVoid,
}: PaymentLedgerListProps) {
    const { organization, permissions } = useWorkspaceOrganization();
    const canVoidOrReplace = permissions.voidOrReplacePayments;
    const canEditPending =
        permissions.createPayments || permissions.confirmPayments;
    const [receiptTarget, setReceiptTarget] = useState<{
        payment: PaymentItem;
        subject: string;
        body: string;
        warnings: ClientMessageWarning[];
    } | null>(null);
    const [sendingReceipt, setSendingReceipt] = useState(false);

    const openSendReceipt = (payment: PaymentItem) => {
        const msg = buildPaymentReceiptMessage(payment, organization);
        const warnings: ClientMessageWarning[] = [];
        if (payment.lastReceiptSentAt) {
            const elapsedMs =
                new Date().getTime() -
                new Date(payment.lastReceiptSentAt).getTime();
            const hours = Math.max(0, Math.floor(elapsedMs / (60 * 60 * 1000)));
            const ago =
                hours < 1
                    ? 'less than an hour ago'
                    : hours < 24
                      ? `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`
                      : `${Math.floor(hours / 24)} ${Math.floor(hours / 24) === 1 ? 'day' : 'days'} ago`;
            warnings.push({
                key: 'already-sent',
                message: `Receipt already sent ${ago}. You can still send it again.`,
                variant: 'warning',
            });
        }
        setReceiptTarget({
            payment,
            subject: msg.subject,
            body: msg.body,
            warnings,
        });
    };

    if (payments.length === 0) {
        return (
            <p className="py-6 text-center text-sm text-muted-foreground">
                {emptyMessage}
            </p>
        );
    }

    return (
        <ul className="divide-y divide-dashed divide-border/80">
            {payments.map((payment) => {
                const isVoided = payment.status === 'voided';

                return (
                    <li
                        key={payment.id}
                        className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
                    >
                        <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <span
                                    className={`text-sm font-semibold tabular-nums ${
                                        isVoided
                                            ? 'text-muted-foreground line-through'
                                            : 'text-foreground'
                                    }`}
                                >
                                    {formatMinorAmount(
                                        payment.amountMinor,
                                        payment.currency,
                                    )}
                                </span>

                                <Badge
                                    variant={statusBadgeVariant(payment.status)}
                                >
                                    {statusLabel(payment.status)}
                                </Badge>

                                <Badge variant="tag">
                                    {payment.methodLabel}
                                </Badge>

                                {payment.replacesPaymentId && (
                                    <Badge variant="tagAccent">
                                        Replacement
                                    </Badge>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                {showClientLink && payment.clientName && (
                                    <Link
                                        href={showClient.url(payment.clientId)}
                                        prefetch
                                        className="font-medium text-foreground hover:underline"
                                    >
                                        {payment.clientName}
                                    </Link>
                                )}

                                {payment.serviceRecordTitle && (
                                    <span>{payment.serviceRecordTitle}</span>
                                )}

                                {payment.payerType === 'third_party' &&
                                    payment.payerName && (
                                        <span>Payer: {payment.payerName}</span>
                                    )}

                                {payment.providerReference && (
                                    <span className="tabular-nums">
                                        Ref: {payment.providerReference}
                                    </span>
                                )}

                                <span>
                                    {payment.paidAt ? 'Paid ' : 'Created '}
                                    <FormattedTimestamp
                                        iso={
                                            payment.paidAt ?? payment.createdAt
                                        }
                                        className="tabular-nums"
                                    />
                                </span>
                            </div>

                            {isVoided && payment.voidReason && (
                                <p className="text-xs text-muted-foreground">
                                    Voided
                                    {payment.voidedByName
                                        ? ` by ${payment.voidedByName}`
                                        : ''}
                                    : {payment.voidReason}
                                </p>
                            )}
                        </div>

                        <div className="flex shrink-0 flex-nowrap items-center gap-1.5">
                            {payment.status === 'confirmed' && (
                                <>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => openSendReceipt(payment)}
                                    >
                                        <Mail aria-hidden="true" />
                                        <span>Send Receipt</span>
                                    </Button>
                                    <Button
                                        asChild
                                        variant="ghost"
                                        size="icon"
                                        className="size-8 shrink-0"
                                        title="Print Receipt"
                                    >
                                        <a
                                            href={showPaymentReceipt.url(
                                                payment.id,
                                            )}
                                            target="_blank"
                                            rel="noreferrer"
                                            aria-label="Print Receipt"
                                        >
                                            <Receipt aria-hidden="true" />
                                        </a>
                                    </Button>
                                </>
                            )}

                            <Button
                                asChild
                                variant="ghost"
                                size="icon"
                                className="size-8 shrink-0"
                                title="Print Summary"
                            >
                                <Link
                                    href={printPayment.url(payment.id)}
                                    aria-label="Print Summary"
                                >
                                    <Printer aria-hidden="true" />
                                </Link>
                            </Button>

                            {payment.status === 'pending' &&
                                canEditPending &&
                                onEdit && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => onEdit(payment)}
                                    >
                                        <Pencil aria-hidden="true" />
                                        <span>Edit</span>
                                    </Button>
                                )}

                            {payment.status === 'pending' && (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => onConfirm(payment)}
                                >
                                    <Check aria-hidden="true" />
                                    <span>Confirm</span>
                                </Button>
                            )}

                            {canVoidOrReplace &&
                                payment.status === 'confirmed' && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => onReplace(payment)}
                                    >
                                        <RefreshCw aria-hidden="true" />
                                        <span>Replace</span>
                                    </Button>
                                )}

                            {canVoidOrReplace &&
                                payment.status !== 'voided' && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => onVoid(payment)}
                                    >
                                        <Ban aria-hidden="true" />
                                        <span>Void</span>
                                    </Button>
                                )}
                        </div>
                    </li>
                );
            })}
            <SendClientMessageDialog
                open={receiptTarget !== null}
                onOpenChange={(open) => {
                    if (!open && !sendingReceipt) {
                        setReceiptTarget(null);
                    }
                }}
                title="Send Acknowledgment Receipt"
                description={
                    receiptTarget
                        ? `${formatMinorAmount(receiptTarget.payment.amountMinor, receiptTarget.payment.currency)} · ${receiptTarget.payment.methodLabel}`
                        : undefined
                }
                clientName={receiptTarget?.payment.clientName ?? ''}
                clientEmail={receiptTarget?.payment.clientEmail ?? null}
                clientPhone={receiptTarget?.payment.clientPhone ?? null}
                defaultSubject={receiptTarget?.subject ?? ''}
                defaultMessage={receiptTarget?.body ?? ''}
                warnings={receiptTarget?.warnings ?? []}
                sendingEmail={sendingReceipt}
                onSendEmail={({ recipientEmail, subject, message }) => {
                    if (!receiptTarget) {
                        return;
                    }
                    setSendingReceipt(true);
                    router.post(
                        sendPaymentReceipt.url(receiptTarget.payment.id),
                        {
                            channel: 'email',
                            recipient_email: recipientEmail,
                            subject,
                            message,
                        },
                        {
                            preserveScroll: true,
                            onSuccess: () => setReceiptTarget(null),
                            onFinish: () => setSendingReceipt(false),
                        },
                    );
                }}
                onLogChannel={({ channel, subject, message }) => {
                    if (!receiptTarget) {
                        return;
                    }
                    router.post(
                        sendPaymentReceipt.url(receiptTarget.payment.id),
                        {
                            channel,
                            subject,
                            message,
                        },
                        {
                            preserveScroll: true,
                        },
                    );
                }}
            />
        </ul>
    );
}
