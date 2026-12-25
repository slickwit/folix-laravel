import { Head, router } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { formatDiscountBadgeLabel } from '@/lib/discount-calculator';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import type { PaymentItem, WorkspaceLabels } from '@/types';

type PrintServiceRecordRow = {
    id: string;
    title: string;
    summary: string | null;
    notes: string | null;
    occurredAtFormatted: string;
    assignedUserName: string | null;
    catalogItemName: string | null;
    nextFollowUpAt: string | null;
    followUpNote: string | null;
    followUpCompleted: boolean;
    billedAmountMinor: number | null;
    grossAmountMinor?: number | null;
    discountType?: string | null;
    discountValue?: number | null;
    vatExemptAmountMinor?: number;
    discountAmountMinor?: number;
    isVatExemptApplied?: boolean;
    discountIdNumber?: string | null;
    discountReason?: string | null;
    confirmedPaidMinor: number;
    pendingAmountMinor: number;
    balanceDueMinor: number;
};

type PrintPaymentRow = PaymentItem & {
    paidAtFormatted: string | null;
    createdAtFormatted: string | null;
    serviceRecordTitle: string | null;
};

type PrintIntakeRow = {
    id: string;
    formTitle: string;
    versionNumber: number | null;
    submittedAtFormatted: string;
    hasSignature: boolean;
    signerName: string | null;
};

type PrintAttachmentRow = {
    id: number;
    label: string;
    fileName: string;
    mimeType: string | null;
    uploadedAtFormatted: string;
};

type PrintClientProfileProps = {
    organization: {
        name: string;
        slogan?: string | null;
        contactEmail?: string | null;
        displaySettings?: {
            show_slogan_on_prints: boolean;
        };
        logoUrl?: string | null;
        address: string | null;
        phone: string | null;
        labels: WorkspaceLabels;
    };
    client: {
        id: string;
        displayName: string;
        phone: string | null;
        email: string | null;
        importantAlerts?: string | null;
        isArchived: boolean;
        createdAtFormatted: string;
        hasSignedIntake: boolean | null;
    };
    totals: {
        total_billed_minor: number;
        confirmed_paid_minor: number;
        pending_amount_minor: number;
        balance_due_minor: number;
    };
    currency: string;
    serviceRecords: PrintServiceRecordRow[];
    payments: PrintPaymentRow[];
    intakeSubmissions: PrintIntakeRow[];
    attachments: PrintAttachmentRow[];
    timezone: string;
    generatedAtFormatted: string;
    backUrl: string;
};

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

function statusChipClasses(status: PaymentItem['status']): string {
    switch (status) {
        case 'confirmed':
            return 'border-emerald-200 bg-emerald-50 text-emerald-800';
        case 'pending':
            return 'border-amber-200 bg-amber-50 text-amber-800';
        case 'failed':
        case 'voided':
            return 'border-rose-200 bg-rose-50 text-rose-800';
    }
}

export default function PrintClientProfile({
    organization,
    client,
    totals,
    currency,
    serviceRecords,
    payments,
    intakeSubmissions,
    attachments,
    timezone,
    generatedAtFormatted,
    backUrl,
}: PrintClientProfileProps) {
    const hasVoided = payments.some((payment) => payment.status === 'voided');

    const handleBack = () => {
        if (window.history.length > 1) {
            window.history.back();

            return;
        }

        router.visit(backUrl);
    };

    return (
        <>
            <Head
                title={`${organization.labels.client} Profile — ${client.displayName}`}
            />

            <div className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 print:min-h-0 print:bg-white print:p-0">
                <div className="mx-auto mb-4 flex max-w-4xl items-center justify-between gap-3 print:hidden">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleBack}
                        className="border-slate-300 bg-white text-slate-900 hover:bg-slate-50 hover:text-slate-900"
                    >
                        <ArrowLeft aria-hidden="true" />
                        <span>Back</span>
                    </Button>

                    <Button
                        type="button"
                        size="sm"
                        onClick={() => window.print()}
                    >
                        <Printer aria-hidden="true" />
                        <span>Print / Save PDF</span>
                    </Button>
                </div>

                <article className="mx-auto max-w-4xl rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xs sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
                    <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-start">
                        <div className="flex items-center gap-3">
                            {organization.logoUrl && (
                                <img
                                    src={organization.logoUrl}
                                    alt={`${organization.name} logo`}
                                    className="h-12 max-w-36 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
                                />
                            )}
                            <div>
                                <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                    {organization.labels.organization}
                                </p>
                                <h1 className="mt-1 text-xl font-bold text-slate-900">
                                    {organization.name}
                                </h1>
                                {organization.slogan &&
                                    (organization.displaySettings
                                        ?.show_slogan_on_prints ??
                                        true) && (
                                        <p className="mt-0.5 text-xs text-slate-600 italic">
                                            {organization.slogan}
                                        </p>
                                    )}
                                {(organization.address ||
                                    organization.phone ||
                                    organization.contactEmail) && (
                                    <p className="mt-1 text-xs text-slate-600">
                                        {[
                                            organization.address,
                                            organization.phone
                                                ? formatPhPhoneDisplay(
                                                      organization.phone,
                                                  )
                                                : null,
                                            organization.contactEmail,
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="text-left sm:text-right">
                            <p className="text-sm font-semibold text-slate-900">
                                {organization.labels.client} Information Sheet
                            </p>
                            <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                                Printed {generatedAtFormatted} ({timezone})
                            </p>
                        </div>
                    </header>

                    {/* Client Details */}
                    <section className="mt-5 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-3">
                        <div>
                            <p className="text-xs text-slate-500">
                                {organization.labels.client}
                            </p>
                            <p className="font-semibold text-slate-900">
                                {client.displayName}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Phone</p>
                            <p className="font-medium text-slate-900 tabular-nums">
                                {client.phone
                                    ? formatPhPhoneDisplay(client.phone)
                                    : '—'}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Email</p>
                            <p className="font-medium text-slate-900">
                                {client.email ?? '—'}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Status</p>
                            <p className="font-medium text-slate-900">
                                {client.isArchived ? 'Archived' : 'Active'}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">
                                {organization.labels.client} Since
                            </p>
                            <p className="font-medium text-slate-900 tabular-nums">
                                {client.createdAtFormatted}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">
                                Consent Status
                            </p>
                            <p className="font-medium text-slate-900">
                                {client.hasSignedIntake
                                    ? 'Signed intake on file'
                                    : 'No signed intake on file'}
                            </p>
                        </div>
                    </section>

                    {client.importantAlerts &&
                        client.importantAlerts.trim() !== '' && (
                            <section className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                                <p className="font-semibold uppercase tracking-wide text-amber-800">
                                    Important Alert
                                </p>
                                <p className="mt-1 break-words whitespace-pre-wrap leading-relaxed">
                                    {client.importantAlerts.trim()}
                                </p>
                            </section>
                        )}

                    {/* Financial Summary */}
                    <section className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="rounded-lg border border-slate-200 p-3">
                            <p className="text-xs text-slate-500">
                                Total Billed
                            </p>
                            <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                                {formatMinorAmount(
                                    totals.total_billed_minor,
                                    currency,
                                )}
                            </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 p-3">
                            <p className="text-xs text-slate-500">
                                Confirmed Paid
                            </p>
                            <p className="mt-1 text-base font-bold text-emerald-700 tabular-nums">
                                {formatMinorAmount(
                                    totals.confirmed_paid_minor,
                                    currency,
                                )}
                            </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 p-3">
                            <p className="text-xs text-slate-500">Pending</p>
                            <p className="mt-1 text-base font-bold text-amber-700 tabular-nums">
                                {formatMinorAmount(
                                    totals.pending_amount_minor,
                                    currency,
                                )}
                            </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 p-3">
                            <p className="text-xs text-slate-500">
                                Remaining Balance
                            </p>
                            <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                                {formatMinorAmount(
                                    totals.balance_due_minor,
                                    currency,
                                )}
                            </p>
                        </div>
                    </section>

                    {/* Service Records */}
                    <section className="mt-6">
                        <h2 className="mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                            {organization.labels.serviceRecords} (
                            {serviceRecords.length})
                        </h2>
                        {serviceRecords.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                                No{' '}
                                {organization.labels.serviceRecords.toLowerCase()}{' '}
                                recorded yet.
                            </p>
                        ) : (
                            <div className="space-y-3">
                                {serviceRecords.map((record) => (
                                    <div
                                        key={record.id}
                                        className="break-inside-avoid rounded-lg border border-slate-200 p-4"
                                    >
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div>
                                                <h3 className="text-sm font-semibold text-slate-900">
                                                    {record.title}
                                                </h3>
                                                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                                                    {record.occurredAtFormatted}
                                                    {record.assignedUserName
                                                        ? ` · ${record.assignedUserName}`
                                                        : ''}
                                                </p>
                                            </div>
                                            {record.billedAmountMinor !==
                                                null &&
                                                record.billedAmountMinor >
                                                    0 && (
                                                    <div className="text-right text-xs tabular-nums">
                                                        {record.discountType &&
                                                        record.discountType !==
                                                            'none' &&
                                                        ((record.discountAmountMinor ??
                                                            0) > 0 ||
                                                            (record.vatExemptAmountMinor ??
                                                                0) > 0) ? (
                                                            <div className="space-y-0.5 text-[11px]">
                                                                <p className="text-slate-500">
                                                                    Gross:{' '}
                                                                    {formatMinorAmount(
                                                                        record.grossAmountMinor ??
                                                                            record.billedAmountMinor,
                                                                        currency,
                                                                    )}
                                                                </p>
                                                                {record.isVatExemptApplied &&
                                                                    (record.vatExemptAmountMinor ??
                                                                        0) >
                                                                        0 && (
                                                                        <p className="text-slate-500">
                                                                            Less
                                                                            VAT:{' '}
                                                                            -
                                                                            {formatMinorAmount(
                                                                                record.vatExemptAmountMinor ??
                                                                                    0,
                                                                                currency,
                                                                            )}
                                                                        </p>
                                                                    )}
                                                                <p className="text-emerald-700">
                                                                    Less{' '}
                                                                    {formatDiscountBadgeLabel(
                                                                        record.discountType,
                                                                        record.discountValue,
                                                                        record.discountAmountMinor ??
                                                                            0,
                                                                        currency,
                                                                    )}
                                                                    {record.discountIdNumber
                                                                        ? ` (${record.discountIdNumber})`
                                                                        : ''}
                                                                    : -
                                                                    {formatMinorAmount(
                                                                        record.discountAmountMinor ??
                                                                            0,
                                                                        currency,
                                                                    )}
                                                                </p>
                                                                <p className="font-semibold text-slate-900">
                                                                    Net Payable:{' '}
                                                                    {formatMinorAmount(
                                                                        record.billedAmountMinor,
                                                                        currency,
                                                                    )}
                                                                </p>
                                                            </div>
                                                        ) : (
                                                            <span className="font-semibold text-slate-900">
                                                                Billed:{' '}
                                                                {formatMinorAmount(
                                                                    record.billedAmountMinor,
                                                                    currency,
                                                                )}
                                                            </span>
                                                        )}
                                                    </div>
                                                )}
                                        </div>
                                        {record.summary && (
                                            <p className="mt-2 text-xs font-medium text-slate-800">
                                                {record.summary}
                                            </p>
                                        )}
                                        {record.notes && (
                                            <p className="mt-1 whitespace-pre-line text-xs text-slate-600">
                                                {record.notes}
                                            </p>
                                        )}
                                        {record.nextFollowUpAt && (
                                            <p className="mt-2 text-xs text-slate-600">
                                                Follow-up:{' '}
                                                <span className="font-medium tabular-nums">
                                                    {record.nextFollowUpAt}
                                                </span>{' '}
                                                (
                                                {record.followUpCompleted
                                                    ? 'Completed'
                                                    : 'Scheduled'}
                                                )
                                                {record.followUpNote
                                                    ? ` — ${record.followUpNote}`
                                                    : ''}
                                            </p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* Payments Ledger */}
                    <section className="mt-6">
                        <h2 className="mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                            Payments Ledger ({payments.length})
                        </h2>
                        <div className="overflow-hidden rounded-lg border border-slate-200">
                            <table className="w-full text-left text-xs">
                                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                                    <tr>
                                        <th className="px-3 py-2 font-semibold">
                                            Date
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            {organization.labels.serviceRecord}
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Method
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Payer / Ref
                                        </th>
                                        <th className="px-3 py-2 font-semibold">
                                            Status
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                            Amount
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                    {payments.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={6}
                                                className="px-3 py-5 text-center text-slate-500"
                                            >
                                                No payments recorded yet.
                                            </td>
                                        </tr>
                                    ) : (
                                        payments.map((payment) => {
                                            const isVoided =
                                                payment.status === 'voided';
                                            return (
                                                <tr
                                                    key={payment.id}
                                                    className="break-inside-avoid"
                                                >
                                                    <td className="px-3 py-2 whitespace-nowrap text-slate-700 tabular-nums">
                                                        {payment.paidAtFormatted ??
                                                            payment.createdAtFormatted ??
                                                            '—'}
                                                    </td>
                                                    <td className="px-3 py-2 text-slate-900">
                                                        {payment.serviceRecordTitle ??
                                                            '—'}
                                                    </td>
                                                    <td className="px-3 py-2 whitespace-nowrap text-slate-700">
                                                        {payment.methodLabel}
                                                    </td>
                                                    <td className="px-3 py-2 text-slate-700">
                                                        {payment.payerName ||
                                                            organization.labels
                                                                .client}
                                                        {payment.providerReference
                                                            ? ` · ${payment.providerReference}`
                                                            : ''}
                                                    </td>
                                                    <td className="px-3 py-2 whitespace-nowrap">
                                                        <span
                                                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusChipClasses(payment.status)}`}
                                                        >
                                                            {statusLabel(
                                                                payment.status,
                                                            )}
                                                        </span>
                                                    </td>
                                                    <td
                                                        className={`px-3 py-2 text-right font-semibold whitespace-nowrap tabular-nums ${
                                                            isVoided
                                                                ? 'text-slate-400 line-through'
                                                                : 'text-slate-900'
                                                        }`}
                                                    >
                                                        {formatMinorAmount(
                                                            payment.amountMinor,
                                                            payment.currency,
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                        {hasVoided && (
                            <p className="mt-2 text-xs text-slate-500 italic">
                                Voided payments are excluded from Confirmed Paid
                                totals.
                            </p>
                        )}
                    </section>

                    {/* Signed Intakes */}
                    <section className="mt-6 break-inside-avoid">
                        <h2 className="mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                            Signed Intakes &amp; Consent History (
                            {intakeSubmissions.length})
                        </h2>
                        {intakeSubmissions.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                                No signed intake forms linked yet.
                            </p>
                        ) : (
                            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                                {intakeSubmissions.map((submission) => (
                                    <li
                                        key={submission.id}
                                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                                    >
                                        <div>
                                            <span className="font-semibold text-slate-900">
                                                {submission.formTitle}
                                            </span>
                                            {submission.versionNumber && (
                                                <span className="ml-1.5 text-slate-500 tabular-nums">
                                                    v{submission.versionNumber}
                                                </span>
                                            )}
                                            {submission.signerName && (
                                                <p className="text-slate-500">
                                                    Signed by{' '}
                                                    {submission.signerName}
                                                </p>
                                            )}
                                        </div>
                                        <span className="shrink-0 text-slate-600 tabular-nums">
                                            {submission.submittedAtFormatted}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    {/* Documents / Attachments Index */}
                    {attachments.length > 0 && (
                        <section className="mt-6 break-inside-avoid">
                            <h2 className="mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                Documents / Attachments Index (
                                {attachments.length})
                            </h2>
                            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                                {attachments.map((attachment) => (
                                    <li
                                        key={attachment.id}
                                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                                    >
                                        <div>
                                            <span className="font-medium text-slate-900">
                                                {attachment.label}
                                            </span>
                                            <span className="ml-2 text-slate-500">
                                                ({attachment.fileName})
                                            </span>
                                        </div>
                                        <span className="shrink-0 text-slate-600 tabular-nums">
                                            {attachment.uploadedAtFormatted}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    <footer className="mt-8 border-t border-slate-200 pt-4 text-center text-xs text-slate-500">
                        {organization.labels.client} Information Sheet —
                        Confidential Workspace Record
                    </footer>
                </article>
            </div>
        </>
    );
}
