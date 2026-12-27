import { Link } from '@inertiajs/react';
import {
    Ban,
    Check,
    CreditCard,
    FileText,
    Link2Off,
    Mail,
    Pencil,
    Printer,
    Receipt,
    RefreshCw,
} from 'lucide-react';
import { index as checkoutIndex } from '@/actions/App/Http/Controllers/Workspace/CounterCheckoutController';
import { show as printPayment } from '@/actions/App/Http/Controllers/Workspace/PaymentPrintController';
import { show as showPaymentReceipt } from '@/actions/App/Http/Controllers/Workspace/PaymentReceiptController';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import {
    WorkspaceRecordSheet,
    type WorkspaceRecordSheetTab,
} from '@/components/workspace/workspace-record-sheet';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';
import type { PaymentItem } from '@/types';

export type PaymentDetailSheetProps = {
    payment: PaymentItem | null;
    open: boolean;
    initialTab?: WorkspaceRecordSheetTab;
    onOpenChange: (open: boolean) => void;
    onReopen?: () => void;
    onConfirm?: (payment: PaymentItem) => void;
    onEdit?: (payment: PaymentItem) => void;
    onSendReceipt?: (payment: PaymentItem) => void;
    onReplace?: (payment: PaymentItem) => void;
    onVoid?: (payment: PaymentItem) => void;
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

export function PaymentDetailSheet({
    payment,
    open,
    initialTab = 'details',
    onOpenChange,
    onReopen,
    onConfirm,
    onEdit,
    onSendReceipt,
    onReplace,
    onVoid,
}: PaymentDetailSheetProps) {
    const { labels, permissions } = useWorkspaceOrganization();

    const isVoided = payment?.status === 'voided';
    const isPending = payment?.status === 'pending';
    const isConfirmed = payment?.status === 'confirmed';

    const closeThen = (fn?: (p: PaymentItem) => void) => {
        if (!payment || !fn) {
            return;
        }
        onOpenChange(false);
        fn(payment);
    };

    const detailsContent = payment ? (
        <>
            {/* Amount Hero */}
            <div className="rounded-xl border border-border/80 bg-muted/25 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                            Amount
                        </p>
                        <p
                            className={cn(
                                'mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums',
                                isVoided
                                    ? 'text-muted-foreground line-through'
                                    : 'text-foreground',
                            )}
                        >
                            {formatMinorAmount(
                                payment.amountMinor,
                                payment.currency,
                            )}
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="tag">{payment.methodLabel}</Badge>
                        {payment.replacesPaymentId && (
                            <Badge variant="tagAccent">Replacement</Badge>
                        )}
                    </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>
                        {payment.paidAt ? 'Paid: ' : 'Created: '}
                        <FormattedTimestamp
                            iso={payment.paidAt ?? payment.createdAt}
                            className="font-medium text-foreground tabular-nums"
                        />
                    </span>
                </div>
            </div>

            {/* Payment Details */}
            <section className="space-y-2.5 rounded-xl border border-border/80 bg-card p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    <CreditCard aria-hidden="true" className="size-3.5" />
                    <span>Transaction Details</span>
                </h3>
                <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                    <div>
                        <dt className="text-muted-foreground">
                            {labels.client}
                        </dt>
                        <dd className="mt-0.5 font-medium text-foreground">
                            {payment.clientName ?? '—'}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">Payer</dt>
                        <dd className="mt-0.5 font-medium text-foreground">
                            {payment.payerType === 'third_party' &&
                            payment.payerName
                                ? payment.payerName
                                : labels.client}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">Reference #</dt>
                        <dd className="mt-0.5 font-mono font-medium text-foreground tabular-nums">
                            {payment.providerReference ?? (
                                <span className="font-sans text-muted-foreground">
                                    None
                                </span>
                            )}
                        </dd>
                    </div>
                    {payment.lastReceiptSentAt && (
                        <div>
                            <dt className="text-muted-foreground">
                                Last Receipt Sent
                            </dt>
                            <dd className="mt-0.5 font-medium text-foreground">
                                <FormattedTimestamp
                                    iso={payment.lastReceiptSentAt}
                                    className="tabular-nums"
                                />
                            </dd>
                        </div>
                    )}
                </dl>
            </section>

            {/* Linked Service Record */}
            {payment.serviceRecordId ? (
                <section className="space-y-2 rounded-xl border border-border/80 bg-card p-4">
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                            <FileText aria-hidden="true" className="size-3.5" />
                            <span>Linked {labels.serviceRecord}</span>
                        </h3>
                        <Badge variant="info">Linked</Badge>
                    </div>
                    <p className="text-sm font-medium text-foreground">
                        {payment.serviceRecordTitle ?? labels.serviceRecord}
                    </p>
                    {(payment.serviceRecordBilledMinor ?? 0) > 0 && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                            <span>
                                Net:{' '}
                                <strong className="text-foreground">
                                    {formatMinorAmount(
                                        payment.serviceRecordBilledMinor ?? 0,
                                        payment.currency,
                                    )}
                                </strong>
                            </span>
                            {payment.serviceRecordConfirmedPaidMinor !=
                                null && (
                                <span>
                                    Confirmed Paid:{' '}
                                    <strong className="text-foreground">
                                        {formatMinorAmount(
                                            payment.serviceRecordConfirmedPaidMinor,
                                            payment.currency,
                                        )}
                                    </strong>
                                </span>
                            )}
                        </div>
                    )}
                </section>
            ) : (
                <section className="flex items-start gap-2.5 rounded-xl border border-dashed border-border bg-muted/20 p-3.5 text-xs text-muted-foreground">
                    <Link2Off
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0"
                    />
                    <div className="space-y-1">
                        <p className="font-medium text-foreground">
                            Unlinked · General payment
                        </p>
                        <p>
                            Not tied to a specific{' '}
                            {labels.serviceRecord.toLowerCase()}.
                        </p>
                    </div>
                </section>
            )}

            {/* Void Audit Info */}
            {isVoided && (
                <section className="space-y-1.5 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-xs">
                    <p className="font-semibold text-destructive">
                        Voided Payment
                    </p>
                    {payment.voidReason && (
                        <p className="text-foreground">{payment.voidReason}</p>
                    )}
                    <p className="text-muted-foreground">
                        {payment.voidedByName
                            ? `By ${payment.voidedByName}`
                            : 'Voided'}
                        {payment.voidedAt && (
                            <>
                                {' '}
                                on <FormattedTimestamp iso={payment.voidedAt} />
                            </>
                        )}
                    </p>
                </section>
            )}
        </>
    ) : null;

    const detailsFooter = payment ? (
        <div className="flex w-full flex-wrap items-center gap-2">
            {isPending && permissions.confirmPayments && onConfirm && (
                <Button
                    type="button"
                    size="sm"
                    onClick={() => closeThen(onConfirm)}
                >
                    <Check aria-hidden="true" />
                    <span>Confirm</span>
                </Button>
            )}
            {isPending &&
                (permissions.createPayments || permissions.confirmPayments) &&
                onEdit && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => closeThen(onEdit)}
                    >
                        <Pencil aria-hidden="true" />
                        <span>Edit</span>
                    </Button>
                )}
            {isConfirmed && onSendReceipt && (
                <Button
                    type="button"
                    size="sm"
                    onClick={() => closeThen(onSendReceipt)}
                >
                    <Mail aria-hidden="true" />
                    <span>Send Receipt</span>
                </Button>
            )}
            {isConfirmed && (
                <Button asChild size="sm" variant="outline">
                    <a
                        href={showPaymentReceipt.url(payment.id)}
                        target="_blank"
                        rel="noreferrer"
                    >
                        <Receipt aria-hidden="true" />
                        <span>Print Receipt</span>
                    </a>
                </Button>
            )}
            {permissions.createPayments && (
                <Button asChild size="sm" variant="outline">
                    <Link href={printPayment.url(payment.id)}>
                        <Printer aria-hidden="true" />
                        <span>Summary</span>
                    </Link>
                </Button>
            )}
            {isConfirmed &&
                permissions.voidOrReplacePayments &&
                !payment.counterSaleId &&
                onReplace && (
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => closeThen(onReplace)}
                    >
                        <RefreshCw aria-hidden="true" />
                        <span>Replace</span>
                    </Button>
                )}
            {!isVoided &&
                permissions.voidOrReplacePayments &&
                payment.counterSaleId && (
                    <Button asChild size="sm" variant="outline">
                        <Link
                            href={checkoutIndex.url({
                                query: {
                                    tab: 'slips',
                                    search: payment.counterSaleSlipNumber ?? '',
                                },
                            })}
                        >
                            <Receipt aria-hidden="true" />
                            <span>Void in Counter Checkout</span>
                        </Link>
                    </Button>
                )}
            {!isVoided &&
                permissions.voidOrReplacePayments &&
                !payment.counterSaleId &&
                onVoid && (
                    <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => closeThen(onVoid)}
                    >
                        <Ban aria-hidden="true" />
                        <span>Void</span>
                    </Button>
                )}
        </div>
    ) : null;

    return (
        <WorkspaceRecordSheet
            open={open && payment !== null}
            onOpenChange={onOpenChange}
            recordKey={payment?.id ?? null}
            initialTab={initialTab}
            title={payment?.clientName ?? 'Payment Details'}
            badges={
                payment ? (
                    <>
                        <Badge variant={statusBadgeVariant(payment.status)}>
                            {statusLabel(payment.status)}
                        </Badge>
                        {payment.serviceRecordId ? (
                            <Badge variant="outline" className="text-[11px]">
                                Linked
                            </Badge>
                        ) : (
                            <Badge variant="secondary" className="text-[11px]">
                                General
                            </Badge>
                        )}
                    </>
                ) : null
            }
            subtitle={
                payment ? (
                    <>
                        <span className="font-medium text-foreground tabular-nums">
                            {formatMinorAmount(
                                payment.amountMinor,
                                payment.currency,
                            )}
                        </span>
                        <span>·</span>
                        <span>{payment.methodLabel}</span>
                    </>
                ) : null
            }
            detailsTabLabel="Payment"
            detailsContent={detailsContent}
            detailsFooter={detailsFooter}
            clientId={payment?.clientId ?? null}
            onReopenSheet={onReopen}
        />
    );
}
