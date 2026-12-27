import { Head, router } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';
import { DentalServiceRecordBadge } from '@/components/modules/dental/dental-service-record-badge';
import { Button } from '@/components/ui/button';
import { formatMinorAmount } from '@/components/workspace/format-money';
import type { MetadataMap, PaymentItem, WorkspaceLabels } from '@/types';

type PrintVisitSummaryProps = {
    documentTitle: string;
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
        presetKey: string | null;
        enabledModules?: string[];
        verticalConfig: Record<string, unknown> | null;
    };
    client: {
        id: string;
        displayName: string;
        phone: string | null;
        email: string | null;
    } | null;
    serviceRecord: {
        id: string;
        title: string;
        summary: string | null;
        notes: string | null;
        occurredAtFormatted: string;
        recordedByName: string | null;
        assignedUserName?: string | null;
        metadata: MetadataMap | null;
        billedAmountMinor?: number | null;
        confirmedPaidMinor?: number;
        balanceDueMinor?: number;
    } | null;
    payments: Array<
        PaymentItem & {
            paidAtFormatted: string | null;
            createdAtFormatted: string | null;
        }
    >;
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

export default function PrintVisitSummary({
    documentTitle,
    organization,
    client,
    serviceRecord,
    payments,
    timezone,
    generatedAtFormatted,
    backUrl,
}: PrintVisitSummaryProps) {
    const isDental = organization.enabledModules
        ? organization.enabledModules.includes('dental')
        : organization.presetKey === 'dental';
    const confirmedTotalMinor = payments
        .filter((payment) => payment.status === 'confirmed')
        .reduce((sum, payment) => sum + payment.amountMinor, 0);
    const pendingTotalMinor = payments
        .filter((payment) => payment.status === 'pending')
        .reduce((sum, payment) => sum + payment.amountMinor, 0);
    const displayCurrency = payments[0]?.currency ?? 'PHP';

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
                title={`${documentTitle} — ${client?.displayName ?? organization.name}`}
            />

            <div className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 print:min-h-0 print:bg-white print:p-0">
                <div className="mx-auto mb-4 flex max-w-3xl items-center justify-between gap-3 print:hidden">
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
                        <span>Print Summary</span>
                    </Button>
                </div>

                <article className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xs sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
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
                                            organization.phone,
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
                                {organization.labels.serviceRecord} &amp;
                                Payment Summary
                            </p>
                            <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                                Printed {generatedAtFormatted} ({timezone})
                            </p>
                        </div>
                    </header>

                    <section className="mt-5 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-3">
                        <div>
                            <p className="text-xs text-slate-500">
                                {organization.labels.client}
                            </p>
                            <p className="font-semibold text-slate-900">
                                {client?.displayName ?? '—'}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Phone</p>
                            <p className="font-medium text-slate-900 tabular-nums">
                                {client?.phone ?? '—'}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Email</p>
                            <p className="font-medium text-slate-900">
                                {client?.email ?? '—'}
                            </p>
                        </div>
                    </section>

                    {serviceRecord && (
                        <section className="mt-6 rounded-lg border border-slate-200 p-5">
                            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                                <div>
                                    <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                        {organization.labels.serviceRecord}
                                    </p>
                                    <h2 className="mt-0.5 text-base font-bold text-slate-900">
                                        {serviceRecord.title}
                                    </h2>
                                </div>
                                <div className="text-left text-xs text-slate-600 sm:text-right">
                                    <p className="font-medium text-slate-900 tabular-nums">
                                        {serviceRecord.occurredAtFormatted}
                                    </p>
                                    {serviceRecord.assignedUserName && (
                                        <p className="font-medium text-slate-700">
                                            {organization.labels.provider ??
                                                'Provider'}
                                            : {serviceRecord.assignedUserName}
                                        </p>
                                    )}
                                    {serviceRecord.recordedByName && (
                                        <p>
                                            Recorded by{' '}
                                            {serviceRecord.recordedByName}
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="mt-3 space-y-2.5 text-sm text-slate-800">
                                {isDental && serviceRecord.metadata && (
                                    <div className="light text-slate-900">
                                        <DentalServiceRecordBadge
                                            metadata={serviceRecord.metadata}
                                            verticalConfig={
                                                organization.verticalConfig
                                            }
                                            hideFindingsIfMatchesSummary={
                                                serviceRecord.summary
                                            }
                                            forPrint
                                        />
                                    </div>
                                )}

                                {serviceRecord.summary && (
                                    <p className="leading-relaxed">
                                        {serviceRecord.summary}
                                    </p>
                                )}

                                {serviceRecord.notes && (
                                    <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed whitespace-pre-line text-slate-700">
                                        {serviceRecord.notes}
                                    </p>
                                )}
                            </div>
                        </section>
                    )}

                    <section className="mt-6 break-inside-avoid rounded-lg border border-slate-200 p-5">
                        <h2 className="mb-3 text-xs font-semibold tracking-wider text-slate-700 uppercase">
                            Payment Breakdown
                        </h2>

                        {serviceRecord?.billedAmountMinor !== null &&
                            serviceRecord?.billedAmountMinor !== undefined &&
                            serviceRecord.billedAmountMinor > 0 && (
                                <div className="mb-4 grid grid-cols-3 gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-3 text-xs">
                                    <div>
                                        <p className="text-slate-500">
                                            Billed Amount
                                        </p>
                                        <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                                            {formatMinorAmount(
                                                serviceRecord.billedAmountMinor,
                                                displayCurrency,
                                            )}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-slate-500">
                                            Total Confirmed Paid
                                        </p>
                                        <p className="mt-0.5 text-sm font-semibold text-emerald-700 tabular-nums">
                                            {formatMinorAmount(
                                                serviceRecord.confirmedPaidMinor ??
                                                    confirmedTotalMinor,
                                                displayCurrency,
                                            )}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-slate-500">
                                            Remaining Balance
                                        </p>
                                        <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                                            {formatMinorAmount(
                                                serviceRecord.balanceDueMinor ??
                                                    0,
                                                displayCurrency,
                                            )}
                                        </p>
                                    </div>
                                </div>
                            )}

                        {payments.length === 0 ? (
                            <p className="py-3 text-sm text-slate-500">
                                No payments linked to this{' '}
                                {organization.labels.serviceRecord.toLowerCase()}
                                .
                            </p>
                        ) : (
                            <>
                                <div className="overflow-x-auto">
                                    <table className="w-full border-collapse text-left text-sm">
                                        <thead>
                                            <tr className="border-b border-slate-200 text-xs text-slate-500">
                                                <th className="py-2 pr-3 font-medium">
                                                    Method &amp; Payer
                                                </th>
                                                <th className="py-2 pr-3 font-medium">
                                                    Status
                                                </th>
                                                <th className="py-2 pr-3 font-medium">
                                                    Date
                                                </th>
                                                <th className="py-2 text-right font-medium">
                                                    Amount
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {payments.map((payment) => {
                                                const isVoided =
                                                    payment.status === 'voided';
                                                return (
                                                    <tr key={payment.id}>
                                                        <td className="py-2.5 pr-3 align-top">
                                                            <p className="font-medium text-slate-900">
                                                                {
                                                                    payment.methodLabel
                                                                }
                                                            </p>
                                                            {payment.payerType ===
                                                                'third_party' &&
                                                                payment.payerName && (
                                                                    <p className="text-xs text-slate-600">
                                                                        Payer:{' '}
                                                                        {
                                                                            payment.payerName
                                                                        }
                                                                    </p>
                                                                )}
                                                            {payment.providerReference && (
                                                                <p className="text-xs text-slate-600 tabular-nums">
                                                                    Ref:{' '}
                                                                    {
                                                                        payment.providerReference
                                                                    }
                                                                </p>
                                                            )}
                                                            {isVoided &&
                                                                payment.voidReason && (
                                                                    <p className="mt-0.5 text-xs text-rose-700">
                                                                        Void
                                                                        reason:{' '}
                                                                        {
                                                                            payment.voidReason
                                                                        }
                                                                    </p>
                                                                )}
                                                        </td>
                                                        <td className="py-2.5 pr-3 align-top">
                                                            <span
                                                                className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${statusChipClasses(payment.status)}`}
                                                            >
                                                                {statusLabel(
                                                                    payment.status,
                                                                )}
                                                            </span>
                                                        </td>
                                                        <td className="py-2.5 pr-3 align-top text-xs text-slate-600 tabular-nums">
                                                            {payment.paidAtFormatted ??
                                                                payment.createdAtFormatted ??
                                                                '—'}
                                                        </td>
                                                        <td
                                                            className={`py-2.5 text-right align-top font-semibold tabular-nums ${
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
                                            })}
                                        </tbody>
                                    </table>
                                </div>

                                <div className="mt-4 flex flex-col items-end gap-1 border-t border-slate-200 pt-3 text-sm">
                                    <p className="font-semibold text-slate-900 tabular-nums">
                                        Confirmed Total:{' '}
                                        {formatMinorAmount(
                                            confirmedTotalMinor,
                                            displayCurrency,
                                        )}
                                    </p>
                                    {pendingTotalMinor > 0 && (
                                        <p className="text-xs font-medium text-amber-800 tabular-nums">
                                            Pending Confirmation:{' '}
                                            {formatMinorAmount(
                                                pendingTotalMinor,
                                                displayCurrency,
                                            )}
                                        </p>
                                    )}
                                </div>
                            </>
                        )}
                    </section>

                    <footer className="mt-6 border-t border-slate-200 pt-3 text-center text-xs text-slate-500">
                        Service &amp; Payment Summary — Not an Official Receipt
                    </footer>
                </article>
            </div>
        </>
    );
}
