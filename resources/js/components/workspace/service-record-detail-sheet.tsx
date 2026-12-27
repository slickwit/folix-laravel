import { Link } from '@inertiajs/react';
import {
    ArrowUpRight,
    CalendarClock,
    CreditCard,
    FileText,
    Mail,
    Paperclip,
    Printer,
} from 'lucide-react';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { show as printServiceRecord } from '@/actions/App/Http/Controllers/Workspace/ServiceRecordPrintController';
import { DentalServiceRecordBadge } from '@/components/modules/dental/dental-service-record-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import {
    WorkspaceRecordSheet,
    type WorkspaceRecordSheetTab,
} from '@/components/workspace/workspace-record-sheet';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { formatDiscountBadgeLabel } from '@/lib/discount-calculator';
import type { MetadataMap, ServiceRecordAttachmentItem } from '@/types';

export type ServiceRecordDetailItem = {
    id: string;
    clientId: string;
    clientName: string;
    clientPhone: string | null;
    clientEmail?: string | null;
    title: string;
    summary: string | null;
    notes?: string | null;
    occurredAt: string;
    occurredAtLocal: string;
    metadata: MetadataMap | null;
    recordedByName: string | null;
    assignedUserId?: string | null;
    assignedUserName?: string | null;
    nextFollowUpAt: string | null;
    followUpNote?: string | null;
    followUpCompletedAt: string | null;
    followUpBucket: 'overdue' | 'due_today' | 'upcoming' | 'completed' | 'none';
    billedAmountMinor?: number | null;
    grossAmountMinor?: number | null;
    discountType?: string | null;
    discountValue?: number | null;
    vatExemptAmountMinor?: number;
    discountAmountMinor?: number;
    isVatExemptApplied?: boolean;
    discountIdNumber?: string | null;
    discountReason?: string | null;
    confirmedPaidMinor?: number;
    pendingPaidMinor?: number;
    remainingBalanceMinor?: number;
    isFullyPaid?: boolean;
    billingStatus?: 'paid' | 'partial' | 'unpaid' | 'no_charge';
    summarySentAt?: string | null;
    summarySentCount?: number;
    summaryLastChannel?: string | null;
    summaryLastRecipient?: string | null;
    attachments?: ServiceRecordAttachmentItem[];
    paymentSummary: {
        confirmedMinor: number;
        pendingMinor: number;
        voidedCount: number;
        currency: string;
        status: 'paid' | 'pending' | 'voided' | 'unpaid';
    };
};

export type ServiceRecordDetailSheetProps = {
    record: ServiceRecordDetailItem | null;
    open: boolean;
    currency: string;
    initialTab?: WorkspaceRecordSheetTab;
    onOpenChange: (open: boolean) => void;
    onReopen?: () => void;
    onCollectPayment?: (record: ServiceRecordDetailItem) => void;
    onSendSummary?: (record: ServiceRecordDetailItem) => void;
};

const FOLLOW_UP_META: Record<
    Exclude<ServiceRecordDetailItem['followUpBucket'], 'none'>,
    { label: string; variant: 'danger' | 'warning' | 'info' | 'success' }
> = {
    overdue: { label: 'Overdue', variant: 'danger' },
    due_today: { label: 'Due Today', variant: 'warning' },
    upcoming: { label: 'Upcoming', variant: 'info' },
    completed: { label: 'Completed', variant: 'success' },
};

function billingBadgeMeta(status: ServiceRecordDetailItem['billingStatus']): {
    label: string;
    variant: 'success' | 'warning' | 'danger' | 'secondary';
} {
    switch (status) {
        case 'paid':
            return { label: 'Paid', variant: 'success' };
        case 'partial':
            return { label: 'Partial', variant: 'warning' };
        case 'unpaid':
            return { label: 'Unpaid', variant: 'danger' };
        default:
            return { label: 'No Charge', variant: 'secondary' };
    }
}

export function ServiceRecordDetailSheet({
    record,
    open,
    currency,
    initialTab = 'details',
    onOpenChange,
    onReopen,
    onCollectPayment,
    onSendSummary,
}: ServiceRecordDetailSheetProps) {
    const { organization, labels, permissions } = useWorkspaceOrganization();
    const providerLabel = labels.provider ?? 'Provider';
    const isDental = organization?.enabledModules
        ? organization.enabledModules.includes('dental')
        : organization?.presetKey === 'dental';

    const rowCurrency = record?.paymentSummary.currency || currency;
    const billedMinor = record?.billedAmountMinor ?? 0;
    const grossMinor = record?.grossAmountMinor ?? billedMinor;
    const confirmedMinor =
        record?.confirmedPaidMinor ??
        record?.paymentSummary.confirmedMinor ??
        0;
    const pendingMinor =
        record?.pendingPaidMinor ?? record?.paymentSummary.pendingMinor ?? 0;
    const remainingMinor = record?.remainingBalanceMinor ?? 0;
    const effectiveBillingStatus =
        record?.billingStatus ??
        (billedMinor === 0
            ? 'no_charge'
            : remainingMinor === 0
              ? 'paid'
              : confirmedMinor > 0
                ? 'partial'
                : 'unpaid');
    const billingMeta = billingBadgeMeta(effectiveBillingStatus);
    const discountLabel = record
        ? formatDiscountBadgeLabel(
              record.discountType,
              record.discountValue,
              record.discountAmountMinor ?? 0,
              rowCurrency,
          )
        : null;
    const canCollect =
        permissions.createPayments &&
        (effectiveBillingStatus === 'unpaid' ||
            effectiveBillingStatus === 'partial') &&
        remainingMinor > 0;
    const fuMeta =
        record && record.followUpBucket !== 'none'
            ? FOLLOW_UP_META[record.followUpBucket]
            : null;

    const closeThen = (fn?: (r: ServiceRecordDetailItem) => void) => {
        if (!record || !fn) {
            return;
        }
        onOpenChange(false);
        fn(record);
    };

    const detailsContent = record ? (
        <>
            {/* Billing Breakdown */}
            <section className="space-y-2 rounded-xl border border-border/80 bg-muted/25 p-4 text-xs">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    <CreditCard aria-hidden="true" className="size-3.5" />
                    <span>Billing Breakdown</span>
                </h3>
                {grossMinor > billedMinor && (
                    <div className="flex justify-between text-muted-foreground">
                        <span>Gross Fee</span>
                        <span className="font-mono tabular-nums">
                            {formatMinorAmount(grossMinor, rowCurrency)}
                        </span>
                    </div>
                )}
                {(record.vatExemptAmountMinor ?? 0) > 0 && (
                    <div className="flex justify-between text-muted-foreground">
                        <span>Less 12% VAT Exempt</span>
                        <span className="font-mono tabular-nums">
                            -
                            {formatMinorAmount(
                                record.vatExemptAmountMinor ?? 0,
                                rowCurrency,
                            )}
                        </span>
                    </div>
                )}
                {(record.discountAmountMinor ?? 0) > 0 && (
                    <div className="flex justify-between text-muted-foreground">
                        <span>
                            Less Discount
                            {discountLabel ? ` (${discountLabel})` : ''}
                        </span>
                        <span className="font-mono tabular-nums">
                            -
                            {formatMinorAmount(
                                record.discountAmountMinor ?? 0,
                                rowCurrency,
                            )}
                        </span>
                    </div>
                )}
                {(record.discountIdNumber || record.discountReason) && (
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                        {record.discountIdNumber && (
                            <span className="font-mono">
                                ID: {record.discountIdNumber}
                            </span>
                        )}
                        {record.discountReason && (
                            <span>Reason: {record.discountReason}</span>
                        )}
                    </div>
                )}
                <div className="flex justify-between border-t border-border/70 pt-2 text-sm font-bold text-foreground">
                    <span>Net Payable</span>
                    <span className="font-mono tabular-nums">
                        {formatMinorAmount(billedMinor, rowCurrency)}
                    </span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                    <span>Confirmed Paid</span>
                    <span className="font-mono font-medium text-foreground tabular-nums">
                        {formatMinorAmount(confirmedMinor, rowCurrency)}
                    </span>
                </div>
                {pendingMinor > 0 && (
                    <div className="flex justify-between text-muted-foreground">
                        <span>Pending Confirmation</span>
                        <span className="font-mono tabular-nums">
                            {formatMinorAmount(pendingMinor, rowCurrency)}
                        </span>
                    </div>
                )}
                {remainingMinor > 0 && (
                    <div className="flex justify-between border-t border-dashed border-border/70 pt-2 font-semibold text-amber-600 dark:text-amber-400">
                        <span>Balance Due</span>
                        <span className="font-mono tabular-nums">
                            {formatMinorAmount(remainingMinor, rowCurrency)}
                        </span>
                    </div>
                )}
            </section>

            {/* Visit Details */}
            <section className="space-y-3 rounded-xl border border-border/80 bg-card p-4 text-xs">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    <FileText aria-hidden="true" className="size-3.5" />
                    <span>Visit Details</span>
                </h3>
                <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                        <dt className="text-muted-foreground">Occurred</dt>
                        <dd className="mt-0.5 font-medium text-foreground">
                            <FormattedTimestamp
                                iso={record.occurredAt}
                                className="tabular-nums"
                            />
                        </dd>
                    </div>
                    <div>
                        <dt className="text-muted-foreground">
                            {providerLabel}
                        </dt>
                        <dd className="mt-0.5 font-medium text-foreground">
                            {record.assignedUserName ?? 'Unassigned'}
                        </dd>
                    </div>
                    {record.recordedByName && (
                        <div>
                            <dt className="text-muted-foreground">
                                Recorded By
                            </dt>
                            <dd className="mt-0.5 font-medium text-foreground">
                                {record.recordedByName}
                            </dd>
                        </div>
                    )}
                    {fuMeta && record.nextFollowUpAt && (
                        <div>
                            <dt className="text-muted-foreground">Follow-Up</dt>
                            <dd className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                <CalendarClock
                                    aria-hidden="true"
                                    className="size-3 text-muted-foreground"
                                />
                                <span className="font-medium text-foreground tabular-nums">
                                    {record.nextFollowUpAt}
                                </span>
                                <Badge variant={fuMeta.variant}>
                                    {fuMeta.label}
                                </Badge>
                            </dd>
                        </div>
                    )}
                </dl>

                {record.followUpNote && (
                    <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                        <p className="text-[11px] font-medium text-muted-foreground">
                            Follow-Up Note
                        </p>
                        <p className="mt-0.5 whitespace-pre-wrap text-foreground">
                            {record.followUpNote}
                        </p>
                    </div>
                )}

                {isDental && (
                    <DentalServiceRecordBadge
                        metadata={record.metadata}
                        verticalConfig={organization?.verticalConfig ?? null}
                        hideFindingsIfMatchesSummary={record.summary}
                    />
                )}

                {record.summary && (
                    <div>
                        <p className="text-[11px] font-medium text-muted-foreground">
                            Summary
                        </p>
                        <p className="mt-0.5 text-sm text-foreground">
                            {record.summary}
                        </p>
                    </div>
                )}

                {record.notes && (
                    <div>
                        <p className="text-[11px] font-medium text-muted-foreground">
                            Detailed Notes
                        </p>
                        <p className="mt-0.5 rounded-lg border border-border/70 bg-muted/20 p-2.5 whitespace-pre-wrap text-foreground">
                            {record.notes}
                        </p>
                    </div>
                )}

                {(record.summarySentCount ?? 0) > 0 && (
                    <p className="border-t border-dashed border-border/70 pt-2 text-[11px] text-muted-foreground">
                        Summary sent {record.summarySentCount}{' '}
                        {record.summarySentCount === 1 ? 'time' : 'times'}
                        {record.summaryLastChannel
                            ? ` via ${record.summaryLastChannel}`
                            : ''}
                        {record.summarySentAt ? (
                            <>
                                {' '}
                                · last{' '}
                                <FormattedTimestamp
                                    iso={record.summarySentAt}
                                />
                            </>
                        ) : null}
                    </p>
                )}
            </section>

            {/* Attachments */}
            {(record.attachments?.length ?? 0) > 0 && (
                <section className="space-y-2.5 rounded-xl border border-border/80 bg-card p-4">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        <Paperclip aria-hidden="true" className="size-3.5" />
                        <span>Attachments ({record.attachments?.length})</span>
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                        {record.attachments?.map((att) => (
                            <a
                                key={att.id}
                                href={att.viewUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="group flex items-center gap-2 overflow-hidden rounded-lg border border-border/70 bg-muted/20 p-2 text-xs transition-colors hover:border-primary/40 hover:bg-muted/40"
                            >
                                {att.isImage ? (
                                    <img
                                        src={att.thumbUrl}
                                        alt={att.caption ?? att.name}
                                        className="size-10 shrink-0 rounded object-cover"
                                    />
                                ) : (
                                    <div className="flex size-10 shrink-0 items-center justify-center rounded bg-muted">
                                        <FileText
                                            aria-hidden="true"
                                            className="size-4 text-muted-foreground"
                                        />
                                    </div>
                                )}
                                <div className="min-w-0 flex-1">
                                    <p className="truncate font-medium text-foreground group-hover:underline">
                                        {att.caption || att.fileName}
                                    </p>
                                    <p className="truncate text-[10px] text-muted-foreground">
                                        {att.isImage ? 'Image' : 'PDF'}
                                    </p>
                                </div>
                            </a>
                        ))}
                    </div>
                </section>
            )}
        </>
    ) : null;

    const detailsFooter = record ? (
        <div className="flex w-full flex-wrap items-center gap-2">
            {canCollect && onCollectPayment && (
                <Button
                    type="button"
                    size="sm"
                    onClick={() => closeThen(onCollectPayment)}
                >
                    <CreditCard aria-hidden="true" />
                    <span>Collect Payment</span>
                </Button>
            )}
            {onSendSummary && (
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => closeThen(onSendSummary)}
                >
                    <Mail aria-hidden="true" />
                    <span>Send Summary</span>
                </Button>
            )}
            <Button asChild size="sm" variant="outline">
                <Link href={printServiceRecord.url(record.id)}>
                    <Printer aria-hidden="true" />
                    <span>Print</span>
                </Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
                <Link href={showClient.url(record.clientId)} prefetch>
                    <span>Full Profile</span>
                    <ArrowUpRight aria-hidden="true" className="size-3.5" />
                </Link>
            </Button>
        </div>
    ) : null;

    return (
        <WorkspaceRecordSheet
            open={open && record !== null}
            onOpenChange={onOpenChange}
            recordKey={record?.id ?? null}
            initialTab={initialTab}
            title={record?.title ?? labels.serviceRecord}
            badges={
                record ? (
                    <>
                        <Badge variant={billingMeta.variant}>
                            {billingMeta.label}
                        </Badge>
                        {discountLabel && (
                            <Badge variant="tagAccent">{discountLabel}</Badge>
                        )}
                    </>
                ) : null
            }
            subtitle={
                record ? (
                    <>
                        <span className="font-medium text-foreground">
                            {record.clientName}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">
                            {formatMinorAmount(billedMinor, rowCurrency)}
                        </span>
                    </>
                ) : null
            }
            detailsTabLabel={labels.serviceRecord}
            detailsContent={detailsContent}
            detailsFooter={detailsFooter}
            clientId={record?.clientId ?? null}
            onReopenSheet={onReopen}
        />
    );
}
