import { Head, router } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatMinorAmount } from '@/components/workspace/format-money';
import type { FinancialReportData, WorkspaceLabels } from '@/types';

type PrintFinancialReportProps = {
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
    preparedByName: string;
    report: FinancialReportData;
    backUrl: string;
};

export default function PrintFinancialReport({
    organization,
    preparedByName,
    report,
    backUrl,
}: PrintFinancialReportProps) {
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
                title={`Close-Out Report — ${organization.name} (${report.periodLabel})`}
            />

            <style>{`
                @page {
                    size: auto;
                    margin: 14mm;
                }
            `}</style>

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
                        <span>Print / Save as PDF</span>
                    </Button>
                </div>

                <article className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
                    {/* Header */}
                    <header className="border-b border-slate-200 pb-4">
                        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                            <div className="flex items-center gap-3">
                                {organization.logoUrl && (
                                    <img
                                        src={organization.logoUrl}
                                        alt={`${organization.name} logo`}
                                        className="h-12 max-w-36 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
                                    />
                                )}
                                <div>
                                    <h1 className="text-xl font-bold tracking-tight text-slate-900">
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
                                        <p className="mt-0.5 text-xs text-slate-600">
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
                                <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                    Financial &amp; End-of-Day Summary
                                </p>
                                <p className="mt-0.5 text-sm font-semibold text-slate-900 tabular-nums">
                                    {report.periodLabel} (
                                    {report.filters.date_from} to{' '}
                                    {report.filters.date_to})
                                </p>
                            </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                            <span>Prepared by: {preparedByName}</span>
                            <span className="tabular-nums">
                                Generated: {report.generatedAtFormatted} (
                                {report.timezone})
                            </span>
                        </div>
                    </header>

                    {/* Collection Summary */}
                    <section className="mt-5 break-inside-avoid">
                        <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                            Collection Summary
                        </h2>

                        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                                <p className="text-xs text-slate-600">
                                    Confirmed Collections
                                </p>
                                <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                                    {formatMinorAmount(
                                        report.summary.confirmedTotalMinor,
                                        report.currency,
                                    )}
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                    {report.summary.confirmedCount} payments
                                </p>
                            </div>

                            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                                <p className="text-xs text-slate-600">
                                    Pending Receivables
                                </p>
                                <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                                    {formatMinorAmount(
                                        report.summary.pendingTotalMinor,
                                        report.currency,
                                    )}
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                    {report.summary.pendingCount} pending
                                </p>
                            </div>

                            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                                <p className="text-xs text-slate-600">
                                    Voided (Excluded)
                                </p>
                                <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                                    {report.summary.voidedCount}
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                    {formatMinorAmount(
                                        report.summary.voidedTotalMinor,
                                        report.currency,
                                    )}
                                </p>
                            </div>

                            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
                                <p className="text-xs text-slate-600">
                                    {organization.labels.serviceRecords} /
                                    Intake Forms
                                </p>
                                <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">
                                    {report.summary.serviceRecordsCount}
                                </p>
                                <p className="text-[11px] text-slate-500 tabular-nums">
                                    {report.summary.submissionsCount} intake
                                    forms
                                </p>
                            </div>
                        </div>
                    </section>

                    {/* Method Breakdown */}
                    <section className="mt-6 break-inside-avoid">
                        <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                            Breakdown by Payment Method
                        </h2>

                        <table className="mt-2 w-full border-collapse text-left text-xs">
                            <thead>
                                <tr className="border-b border-slate-300 text-slate-600">
                                    <th className="py-2 pr-3 font-semibold">
                                        Method
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        Confirmed
                                    </th>
                                    <th className="px-3 py-2 text-right font-semibold">
                                        Pending
                                    </th>
                                    <th className="py-2 pl-3 text-right font-semibold">
                                        Share
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {report.methodBreakdown.map((row) => (
                                    <tr key={row.key}>
                                        <td className="py-2 pr-3 font-medium text-slate-900">
                                            {row.label}
                                        </td>
                                        <td className="px-3 py-2 text-right text-slate-900 tabular-nums">
                                            {formatMinorAmount(
                                                row.confirmedTotalMinor,
                                                report.currency,
                                            )}{' '}
                                            <span className="text-slate-500">
                                                ({row.confirmedCount})
                                            </span>
                                        </td>
                                        <td className="px-3 py-2 text-right text-slate-600 tabular-nums">
                                            {formatMinorAmount(
                                                row.pendingTotalMinor,
                                                report.currency,
                                            )}{' '}
                                            <span className="text-slate-500">
                                                ({row.pendingCount})
                                            </span>
                                        </td>
                                        <td className="py-2 pl-3 text-right text-slate-600 tabular-nums">
                                            {row.sharePercent.toFixed(1)}%
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </section>

                    {/* Third-Party Payers */}
                    {report.payerBreakdown.length > 0 && (
                        <section className="mt-6 break-inside-avoid">
                            <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                Third-Party Payers / HMO Summary
                            </h2>

                            <table className="mt-2 w-full border-collapse text-left text-xs">
                                <thead>
                                    <tr className="border-b border-slate-300 text-slate-600">
                                        <th className="py-2 pr-3 font-semibold">
                                            Payer
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                            Confirmed
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                            Pending
                                        </th>
                                        <th className="py-2 pl-3 text-right font-semibold">
                                            Total
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                    {report.payerBreakdown.map((row) => (
                                        <tr key={row.payerName}>
                                            <td className="py-2 pr-3 font-medium text-slate-900">
                                                {row.payerName}
                                            </td>
                                            <td className="px-3 py-2 text-right text-slate-900 tabular-nums">
                                                {formatMinorAmount(
                                                    row.confirmedTotalMinor,
                                                    report.currency,
                                                )}
                                            </td>
                                            <td className="px-3 py-2 text-right text-slate-600 tabular-nums">
                                                {formatMinorAmount(
                                                    row.pendingTotalMinor,
                                                    report.currency,
                                                )}
                                            </td>
                                            <td className="py-2 pl-3 text-right font-semibold text-slate-900 tabular-nums">
                                                {formatMinorAmount(
                                                    row.totalMinor,
                                                    report.currency,
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </section>
                    )}

                    {/* Retail & Margin Summary (light-mode print, shown only when active/historical slips exist) */}
                    {report.retail?.showSection && (
                        <section className="mt-6 break-inside-avoid">
                            <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                Retail &amp; Margin Summary
                            </h2>
                            <div className="mt-2 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-4">
                                <div>
                                    <p className="text-slate-500">
                                        Service Revenue
                                    </p>
                                    <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                                        {formatMinorAmount(
                                            report.summary
                                                .serviceRevenueCentavos ?? 0,
                                            report.currency,
                                        )}
                                    </p>
                                </div>
                                <div>
                                    <p className="text-slate-500">
                                        Retail Revenue (Net)
                                    </p>
                                    <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                                        {formatMinorAmount(
                                            report.retail.retailRevenueCentavos,
                                            report.currency,
                                        )}
                                    </p>
                                </div>
                                {report.retail.retailCogsCentavos !== null ? (
                                    <>
                                        <div>
                                            <p className="text-slate-500">
                                                Retail COGS
                                            </p>
                                            <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                                                {formatMinorAmount(
                                                    report.retail
                                                        .retailCogsCentavos,
                                                    report.currency,
                                                )}
                                            </p>
                                        </div>
                                        <div>
                                            <p className="text-slate-500">
                                                Gross Profit / Margin
                                            </p>
                                            <p className="mt-0.5 font-semibold text-emerald-700 tabular-nums">
                                                {formatMinorAmount(
                                                    report.retail
                                                        .retailGrossProfitCentavos ??
                                                        0,
                                                    report.currency,
                                                )}
                                                {report.retail
                                                    .retailMarginPercent !==
                                                null
                                                    ? ` (${report.retail.retailMarginPercent.toFixed(1)}%)`
                                                    : ''}
                                            </p>
                                        </div>
                                    </>
                                ) : (
                                    <div>
                                        <p className="text-slate-500">
                                            Slips (Comp. / Void)
                                        </p>
                                        <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                                            {report.retail.completedSlipsCount}{' '}
                                            / {report.retail.voidedSlipsCount}
                                        </p>
                                    </div>
                                )}
                            </div>

                            {report.retail.topProducts.length > 0 && (
                                <table className="mt-3 w-full border-collapse text-left text-xs">
                                    <thead>
                                        <tr className="border-b border-slate-300 text-slate-600">
                                            <th className="py-1.5 pr-3 font-semibold">
                                                Top Product
                                            </th>
                                            <th className="px-2 py-1.5 text-right font-semibold">
                                                Units
                                            </th>
                                            <th className="px-2 py-1.5 text-right font-semibold">
                                                Net Revenue
                                            </th>
                                            {report.retail.canViewCost && (
                                                <>
                                                    <th className="px-2 py-1.5 text-right font-semibold">
                                                        COGS
                                                    </th>
                                                    <th className="py-1.5 pl-2 text-right font-semibold">
                                                        Profit
                                                    </th>
                                                </>
                                            )}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200">
                                        {report.retail.topProducts.map(
                                            (prod) => (
                                                <tr key={prod.productId}>
                                                    <td className="py-1.5 pr-3 font-medium text-slate-900">
                                                        {prod.name}
                                                    </td>
                                                    <td className="px-2 py-1.5 text-right tabular-nums">
                                                        {prod.unitsSold}
                                                    </td>
                                                    <td className="px-2 py-1.5 text-right tabular-nums">
                                                        {formatMinorAmount(
                                                            prod.revenueCentavos,
                                                            report.currency,
                                                        )}
                                                    </td>
                                                    {report.retail
                                                        ?.canViewCost && (
                                                        <>
                                                            <td className="px-2 py-1.5 text-right text-slate-600 tabular-nums">
                                                                {formatMinorAmount(
                                                                    prod.cogsCentavos ??
                                                                        0,
                                                                    report.currency,
                                                                )}
                                                            </td>
                                                            <td className="py-1.5 pl-2 text-right font-semibold text-slate-900 tabular-nums">
                                                                {formatMinorAmount(
                                                                    prod.grossProfitCentavos ??
                                                                        0,
                                                                    report.currency,
                                                                )}
                                                            </td>
                                                        </>
                                                    )}
                                                </tr>
                                            ),
                                        )}
                                    </tbody>
                                </table>
                            )}
                        </section>
                    )}

                    {/* Subtle Footer */}
                    <footer className="mt-8 border-t border-slate-200 pt-3 text-center text-[11px] text-slate-500">
                        Internal Collection Summary — Not a BIR Accounting
                        Report
                    </footer>
                </article>
            </div>
        </>
    );
}
