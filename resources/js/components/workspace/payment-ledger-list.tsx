import { Link } from '@inertiajs/react';
import { Ban, Check, Pencil, Printer, RefreshCw } from 'lucide-react';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { show as printPayment } from '@/actions/App/Http/Controllers/Workspace/PaymentPrintController';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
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
    const { permissions } = useWorkspaceOrganization();
    const canVoidOrReplace = permissions.voidOrReplacePayments;
    const canEditPending =
        permissions.createPayments || permissions.confirmPayments;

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

                                <Badge variant="outline">
                                    {payment.methodLabel}
                                </Badge>

                                {payment.replacesPaymentId && (
                                    <Badge variant="info">Replacement</Badge>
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

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            <Button
                                asChild
                                variant="ghost"
                                size="icon"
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
        </ul>
    );
}
