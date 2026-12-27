import {
    Building2,
    Check,
    Clock,
    FileText,
    Link2,
    Link2Off,
    Pencil,
    Receipt,
} from 'lucide-react';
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

export type ReceivableDetailItem = {
    id: string;
    clientId: string;
    clientName: string | null;
    serviceRecordId: string | null;
    serviceRecordTitle: string | null;
    amountMinor: number;
    currency: string;
    method: string;
    methodLabel: string;
    payerName: string;
    providerReference: string | null;
    status: 'pending' | 'confirmed' | 'failed' | 'voided';
    paidAtLocal: string | null;
    createdAt: string | null;
    ageDays: number;
};

export type ReceivableDetailSheetProps = {
    receivable: ReceivableDetailItem | null;
    open: boolean;
    initialTab?: WorkspaceRecordSheetTab;
    onOpenChange: (open: boolean) => void;
    onReopen?: () => void;
    onConfirmPayout?: (item: ReceivableDetailItem) => void;
    onEditReference?: (item: ReceivableDetailItem) => void;
    onEditClaim?: (item: ReceivableDetailItem) => void;
};

function statusBadgeVariant(
    status: ReceivableDetailItem['status'],
): 'warning' | 'success' | 'danger' | 'outline' {
    switch (status) {
        case 'pending':
            return 'warning';
        case 'confirmed':
            return 'success';
        case 'voided':
        case 'failed':
            return 'danger';
    }
}

export function ReceivableDetailSheet({
    receivable,
    open,
    initialTab = 'details',
    onOpenChange,
    onReopen,
    onConfirmPayout,
    onEditReference,
    onEditClaim,
}: ReceivableDetailSheetProps) {
    const { labels, permissions } = useWorkspaceOrganization();

    const isPending = receivable?.status === 'pending';
    const isConfirmed = receivable?.status === 'confirmed';
    const isLinked = Boolean(receivable?.serviceRecordId);
    const canEditClaim =
        isPending &&
        (permissions.createPayments || permissions.confirmPayments);

    const closeThen = (fn?: (item: ReceivableDetailItem) => void) => {
        if (!receivable || !fn) {
            return;
        }
        onOpenChange(false);
        fn(receivable);
    };

    const detailsContent = receivable ? (
        <>
            {/* Hero Amount + Aging */}
            <div className="rounded-xl border border-border/80 bg-muted/25 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                            Claim Amount
                        </p>
                        <p className="mt-1 font-mono text-2xl font-bold tracking-tight text-foreground tabular-nums">
                            {formatMinorAmount(
                                receivable.amountMinor,
                                receivable.currency,
                            )}
                        </p>
                    </div>
                    {isPending && (
                        <Badge
                            variant={
                                receivable.ageDays > 30
                                    ? 'danger'
                                    : receivable.ageDays > 7
                                      ? 'warning'
                                      : 'outline'
                            }
                            className="gap-1 tabular-nums"
                        >
                            <Clock aria-hidden="true" className="size-3" />
                            <span>
                                {receivable.ageDays === 0
                                    ? 'Today'
                                    : `${receivable.ageDays}d pending`}
                            </span>
                        </Badge>
                    )}
                </div>
                <div className="mt-2.5 text-xs text-muted-foreground">
                    {isConfirmed && receivable.paidAtLocal ? (
                        <span>
                            Paid on{' '}
                            <strong className="font-medium text-foreground">
                                {receivable.paidAtLocal}
                            </strong>
                        </span>
                    ) : receivable.createdAt ? (
                        <span>
                            Submitted{' '}
                            <FormattedTimestamp
                                iso={receivable.createdAt}
                                includeTime={false}
                                className="font-medium text-foreground tabular-nums"
                            />
                        </span>
                    ) : null}
                </div>
            </div>

            {/* Claim Metadata */}
            <section className="space-y-3 rounded-xl border border-border/80 bg-card p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    <Building2 aria-hidden="true" className="size-3.5" />
                    <span>Payer &amp; Claim Details</span>
                </h3>
                <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                    <div>
                        <dt className="text-muted-foreground">Payer</dt>
                        <dd className="mt-0.5 font-medium text-foreground">
                            {receivable.payerName}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">Method</dt>
                        <dd className="mt-0.5 font-medium text-foreground">
                            {receivable.methodLabel}
                        </dd>
                    </div>
                    <div className="sm:col-span-2">
                        <dt className="text-muted-foreground">
                            Reference / LOA #
                        </dt>
                        <dd className="mt-1 flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/20 px-3 py-2">
                            <span
                                className={cn(
                                    'font-mono text-xs tabular-nums',
                                    receivable.providerReference
                                        ? 'font-medium text-foreground'
                                        : 'font-sans text-muted-foreground',
                                )}
                            >
                                {receivable.providerReference ?? 'Not provided'}
                            </span>
                            {isPending &&
                                permissions.confirmPayments &&
                                onEditReference && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="h-7 px-2 text-xs"
                                        onClick={() =>
                                            closeThen(onEditReference)
                                        }
                                    >
                                        <Pencil
                                            aria-hidden="true"
                                            className="size-3"
                                        />
                                        <span>Edit Ref</span>
                                    </Button>
                                )}
                        </dd>
                    </div>
                </dl>
            </section>

            {/* Linked vs Unlinked differentiation */}
            {isLinked ? (
                <section className="space-y-2.5 rounded-xl border border-primary/25 bg-primary/5 p-4">
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-foreground uppercase">
                            <FileText
                                aria-hidden="true"
                                className="size-3.5 text-primary"
                            />
                            <span>Linked {labels.serviceRecord}</span>
                        </h3>
                        <Badge variant="success">Linked</Badge>
                    </div>
                    <p className="text-sm font-medium text-foreground">
                        {receivable.serviceRecordTitle ?? labels.serviceRecord}
                    </p>
                    <p className="text-xs text-muted-foreground">
                        Open the <strong>{labels.client} Profile</strong> tab
                        above to review the full billing history and balance.
                    </p>
                </section>
            ) : (
                <section className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
                    <div className="flex items-start gap-2.5">
                        <Link2Off
                            aria-hidden="true"
                            className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                        />
                        <div className="space-y-1 text-xs">
                            <p className="font-semibold text-amber-900 dark:text-amber-200">
                                Unlinked · General Payment
                            </p>
                            <p className="text-amber-800/90 dark:text-amber-300/90">
                                Not linked to a specific{' '}
                                {labels.serviceRecord.toLowerCase()} (recorded
                                as a general payment).
                            </p>
                        </div>
                    </div>
                    {canEditClaim && onEditClaim && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => closeThen(onEditClaim)}
                        >
                            <Link2 aria-hidden="true" />
                            <span>Link to {labels.serviceRecord}</span>
                        </Button>
                    )}
                </section>
            )}
        </>
    ) : null;

    const detailsFooter = receivable ? (
        <div className="flex w-full flex-wrap items-center gap-2">
            {isPending && permissions.confirmPayments && onConfirmPayout && (
                <Button
                    type="button"
                    size="sm"
                    onClick={() => closeThen(onConfirmPayout)}
                >
                    <Check aria-hidden="true" />
                    <span>Confirm Payout</span>
                </Button>
            )}
            {isPending && permissions.confirmPayments && onEditReference && (
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => closeThen(onEditReference)}
                >
                    <Pencil aria-hidden="true" />
                    <span>Edit Reference / LOA</span>
                </Button>
            )}
            {canEditClaim && onEditClaim && (
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => closeThen(onEditClaim)}
                >
                    <span>Edit Claim</span>
                </Button>
            )}
            {isConfirmed && (
                <Button asChild size="sm" variant="outline">
                    <a
                        href={showPaymentReceipt.url(receivable.id)}
                        target="_blank"
                        rel="noreferrer"
                    >
                        <Receipt aria-hidden="true" />
                        <span>Print Receipt</span>
                    </a>
                </Button>
            )}
        </div>
    ) : null;

    return (
        <WorkspaceRecordSheet
            open={open && receivable !== null}
            onOpenChange={onOpenChange}
            recordKey={receivable?.id ?? null}
            initialTab={initialTab}
            title={
                receivable?.clientName ?? receivable?.payerName ?? 'Receivable'
            }
            badges={
                receivable ? (
                    <>
                        <Badge variant={statusBadgeVariant(receivable.status)}>
                            {receivable.status.charAt(0).toUpperCase() +
                                receivable.status.slice(1)}
                        </Badge>
                        {isLinked ? (
                            <Badge variant="outline" className="text-[11px]">
                                Linked {labels.serviceRecord}
                            </Badge>
                        ) : (
                            <Badge variant="warning" className="text-[11px]">
                                Unlinked
                            </Badge>
                        )}
                    </>
                ) : null
            }
            subtitle={
                receivable ? (
                    <>
                        <span className="font-medium text-foreground">
                            {receivable.payerName}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">
                            {formatMinorAmount(
                                receivable.amountMinor,
                                receivable.currency,
                            )}
                        </span>
                    </>
                ) : null
            }
            detailsTabLabel="Receivable"
            detailsContent={detailsContent}
            detailsFooter={detailsFooter}
            clientId={receivable?.clientId || null}
            unlinkedClientContent={
                <p className="rounded-xl border border-dashed py-8 text-center text-xs text-muted-foreground">
                    No {labels.client.toLowerCase()} profile is attached to this
                    claim.
                </p>
            }
            onReopenSheet={onReopen}
        />
    );
}
