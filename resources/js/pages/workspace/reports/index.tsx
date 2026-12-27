import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import { Download, Printer } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
    exportMethod as exportReport,
    print as printReport,
    index as reportsIndex,
} from '@/actions/App/Http/Controllers/Workspace/ReportController';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';
import type { FinancialReportData } from '@/types';

type ReportPreset = FinancialReportData['filters']['preset'];

const PRESET_OPTIONS: Array<{
    key: Exclude<ReportPreset, 'custom'>;
    label: string;
}> = [
    { key: 'today', label: 'Today (End-of-Day)' },
    { key: 'this_week', label: 'This Week' },
    { key: 'this_month', label: 'This Month' },
    { key: 'last_month', label: 'Last Month' },
];

export default function ReportsIndex({
    report,
}: {
    report: FinancialReportData;
}) {
    const { labels } = useWorkspaceOrganization();
    const [dateFromInput, setDateFromInput] = useState(
        report.filters.date_from,
    );
    const [dateToInput, setDateToInput] = useState(report.filters.date_to);

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Reports',
                    href: reportsIndex(),
                },
            ],
        });
    }, []);

    useEffect(() => {
        setDateFromInput(report.filters.date_from);
        setDateToInput(report.filters.date_to);
    }, [report.filters.date_from, report.filters.date_to]);

    const activeQuery = useMemo(() => {
        if (report.filters.preset === 'custom') {
            return {
                preset: 'custom',
                date_from: report.filters.date_from,
                date_to: report.filters.date_to,
            };
        }

        return {
            preset: report.filters.preset,
        };
    }, [
        report.filters.preset,
        report.filters.date_from,
        report.filters.date_to,
    ]);

    const printUrl = printReport.url({ query: activeQuery });
    const exportUrl = exportReport.url({ query: activeQuery });

    const applyCustomRange = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        router.get(
            reportsIndex.url({
                query: {
                    preset: 'custom',
                    date_from: dateFromInput,
                    date_to: dateToInput,
                },
            }),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };

    return (
        <>
            <Head title="Financial & End-of-Day Reports" />

            <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
                {/* Header */}
                <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                    <div className="min-w-0">
                        <h1
                            data-tour="reports-page-header"
                            className="text-2xl font-semibold tracking-tight text-foreground"
                        >
                            Financial &amp; End-of-Day Reports
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">
                            {report.periodLabel} · {report.filters.date_from} to{' '}
                            {report.filters.date_to} ({report.timezone})
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
                        <Button asChild variant="outline">
                            <a href={exportUrl}>
                                <Download aria-hidden="true" />
                                <span>Export Summary CSV</span>
                            </a>
                        </Button>

                        <Button asChild data-tour="reports-print-button">
                            <Link href={printUrl}>
                                <Printer aria-hidden="true" />
                                <span>Print Close-Out Report</span>
                            </Link>
                        </Button>
                    </div>
                </div>

                {/* Preset Pills + Custom Date Range */}
                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                        {PRESET_OPTIONS.map((option) => {
                            const isActive =
                                report.filters.preset === option.key;

                            return (
                                <Link
                                    key={option.key}
                                    href={reportsIndex.url({
                                        query: { preset: option.key },
                                    })}
                                    preserveScroll
                                    className={cn(
                                        'inline-flex h-8 items-center rounded-lg border px-3 text-xs font-medium transition-colors sm:text-sm',
                                        isActive
                                            ? 'border-primary bg-primary text-primary-foreground'
                                            : 'border-border bg-card text-foreground hover:bg-accent',
                                    )}
                                >
                                    {option.label}
                                </Link>
                            );
                        })}
                    </div>

                    <form
                        onSubmit={applyCustomRange}
                        className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-end"
                    >
                        <div className="flex min-w-0 flex-col gap-1">
                            <Label htmlFor="report-date-from">From</Label>
                            <Input
                                id="report-date-from"
                                type="date"
                                required
                                value={dateFromInput}
                                onChange={(event) =>
                                    setDateFromInput(event.target.value)
                                }
                                className="w-full min-w-0 sm:w-40"
                            />
                        </div>
                        <div className="flex min-w-0 flex-col gap-1">
                            <Label htmlFor="report-date-to">To</Label>
                            <Input
                                id="report-date-to"
                                type="date"
                                required
                                value={dateToInput}
                                onChange={(event) =>
                                    setDateToInput(event.target.value)
                                }
                                className="w-full min-w-0 sm:w-40"
                            />
                        </div>
                        <Button
                            type="submit"
                            variant="outline"
                            className="w-full sm:w-auto"
                        >
                            Apply
                        </Button>
                    </form>
                </div>

                {/* 1. Collection Summary KPIs */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <Card className="gap-1.5 py-4">
                        <CardHeader className="px-5 pb-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Confirmed Collections
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="px-5">
                            <div className="text-2xl font-semibold tracking-tight tabular-nums">
                                {formatMinorAmount(
                                    report.summary.confirmedTotalMinor,
                                    report.currency,
                                )}
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                                {report.summary.confirmedCount}{' '}
                                {report.summary.confirmedCount === 1
                                    ? 'confirmed entry'
                                    : 'confirmed entries'}
                            </p>
                            {report.retail?.showSection && (
                                <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                                    Service:{' '}
                                    {formatMinorAmount(
                                        report.summary.serviceRevenueCentavos ??
                                            0,
                                        report.currency,
                                    )}{' '}
                                    · Retail:{' '}
                                    {formatMinorAmount(
                                        report.summary.retailRevenueCentavos ??
                                            0,
                                        report.currency,
                                    )}
                                </p>
                            )}
                        </CardContent>
                    </Card>

                    <Card className="gap-1.5 py-4">
                        <CardHeader className="px-5 pb-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Pending Receivables
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="px-5">
                            <div className="text-2xl font-semibold tracking-tight tabular-nums">
                                {formatMinorAmount(
                                    report.summary.pendingTotalMinor,
                                    report.currency,
                                )}
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                                {report.summary.pendingCount}{' '}
                                {report.summary.pendingCount === 1
                                    ? 'pending payment'
                                    : 'pending payments'}
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="gap-1.5 py-4">
                        <CardHeader className="px-5 pb-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Voided Transactions
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="px-5">
                            <div className="text-2xl font-semibold tracking-tight tabular-nums">
                                {report.summary.voidedCount}
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                                {formatMinorAmount(
                                    report.summary.voidedTotalMinor,
                                    report.currency,
                                )}{' '}
                                excluded from revenue
                            </p>
                        </CardContent>
                    </Card>

                    <Card className="gap-1.5 py-4">
                        <CardHeader className="px-5 pb-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Completed {labels.serviceRecords} &amp; Intake
                                Forms
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="px-5">
                            <div className="text-2xl font-semibold tracking-tight tabular-nums">
                                {report.summary.serviceRecordsCount}
                            </div>
                            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                                {report.summary.submissionsCount}{' '}
                                {report.summary.submissionsCount === 1
                                    ? 'intake form submitted'
                                    : 'intake forms submitted'}
                            </p>
                        </CardContent>
                    </Card>
                </div>

                {/* 2. Breakdown by Payment Method + 3. Third-Party Payers */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <Card className="overflow-hidden py-0">
                        <CardHeader className="border-b px-5 py-4">
                            <CardTitle className="text-base">
                                Breakdown by Payment Method
                            </CardTitle>
                            <CardDescription>
                                Confirmed and pending amounts per method
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="p-0">
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                                        <tr>
                                            <th className="px-4 py-3">
                                                Method
                                            </th>
                                            <th className="px-4 py-3 text-right">
                                                Confirmed
                                            </th>
                                            <th className="px-4 py-3 text-right">
                                                Pending
                                            </th>
                                            <th className="px-4 py-3 text-right">
                                                Share
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
                                        {report.methodBreakdown.map((row) => (
                                            <tr key={row.key}>
                                                <td className="px-4 py-3 font-medium text-foreground">
                                                    {row.label}
                                                </td>
                                                <td className="px-4 py-3 text-right tabular-nums">
                                                    <span className="font-semibold text-foreground">
                                                        {formatMinorAmount(
                                                            row.confirmedTotalMinor,
                                                            report.currency,
                                                        )}
                                                    </span>
                                                    <span className="ml-1.5 text-xs text-muted-foreground">
                                                        ({row.confirmedCount})
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-right text-muted-foreground tabular-nums">
                                                    {formatMinorAmount(
                                                        row.pendingTotalMinor,
                                                        report.currency,
                                                    )}
                                                    <span className="ml-1.5 text-xs">
                                                        ({row.pendingCount})
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-right text-xs text-muted-foreground tabular-nums">
                                                    {row.sharePercent.toFixed(
                                                        1,
                                                    )}
                                                    %
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="overflow-hidden py-0">
                        <CardHeader className="border-b px-5 py-4">
                            <CardTitle className="text-base">
                                Third-Party Payers / HMO Summary
                            </CardTitle>
                            <CardDescription>
                                Receivables and collections grouped by payer
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="p-0">
                            {report.payerBreakdown.length === 0 ? (
                                <p className="p-8 text-center text-sm text-muted-foreground">
                                    No third-party or named payer transactions
                                    in this period.
                                </p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-left text-sm">
                                        <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                                            <tr>
                                                <th className="px-4 py-3">
                                                    Payer
                                                </th>
                                                <th className="px-4 py-3 text-right">
                                                    Confirmed
                                                </th>
                                                <th className="px-4 py-3 text-right">
                                                    Pending
                                                </th>
                                                <th className="px-4 py-3 text-right">
                                                    Total
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-dashed divide-border/80">
                                            {report.payerBreakdown.map(
                                                (row) => (
                                                    <tr key={row.payerName}>
                                                        <td className="px-4 py-3 font-medium text-foreground">
                                                            {row.payerName}
                                                        </td>
                                                        <td className="px-4 py-3 text-right tabular-nums">
                                                            {formatMinorAmount(
                                                                row.confirmedTotalMinor,
                                                                report.currency,
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3 text-right text-muted-foreground tabular-nums">
                                                            {formatMinorAmount(
                                                                row.pendingTotalMinor,
                                                                report.currency,
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3 text-right font-semibold text-foreground tabular-nums">
                                                            {formatMinorAmount(
                                                                row.totalMinor,
                                                                report.currency,
                                                            )}
                                                        </td>
                                                    </tr>
                                                ),
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>

                {/* 4. Daily Breakdown Table */}
                <Card className="overflow-hidden py-0">
                    <CardHeader className="border-b px-5 py-4">
                        <CardTitle className="text-base">
                            Daily Breakdown
                        </CardTitle>
                        <CardDescription>
                            Day-by-day rollup in {report.timezone}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                                    <tr>
                                        <th className="px-4 py-3">Date</th>
                                        <th className="px-4 py-3 text-right">
                                            {labels.serviceRecords}
                                        </th>
                                        <th className="px-4 py-3 text-right">
                                            Confirmed Count
                                        </th>
                                        <th className="px-4 py-3 text-right">
                                            Confirmed Total
                                        </th>
                                        <th className="px-4 py-3 text-right">
                                            Pending Total
                                        </th>
                                        <th className="px-4 py-3 text-right">
                                            Voided
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-dashed divide-border/80">
                                    {report.dailyBreakdown.map((day) => (
                                        <tr key={day.date}>
                                            <td className="px-4 py-2.5 font-medium text-foreground tabular-nums">
                                                {day.label}
                                            </td>
                                            <td className="px-4 py-2.5 text-right text-muted-foreground tabular-nums">
                                                {day.visitsCount}
                                            </td>
                                            <td className="px-4 py-2.5 text-right text-muted-foreground tabular-nums">
                                                {day.confirmedCount}
                                            </td>
                                            <td className="px-4 py-2.5 text-right font-semibold text-foreground tabular-nums">
                                                {formatMinorAmount(
                                                    day.confirmedTotalMinor,
                                                    report.currency,
                                                )}
                                            </td>
                                            <td className="px-4 py-2.5 text-right text-muted-foreground tabular-nums">
                                                {formatMinorAmount(
                                                    day.pendingTotalMinor,
                                                    report.currency,
                                                )}
                                            </td>
                                            <td className="px-4 py-2.5 text-right tabular-nums">
                                                {day.voidedCount > 0 ? (
                                                    <Badge variant="danger">
                                                        {day.voidedCount}
                                                    </Badge>
                                                ) : (
                                                    <span className="text-muted-foreground">
                                                        0
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot className="border-t bg-muted/40 font-semibold text-foreground">
                                    <tr>
                                        <td className="px-4 py-3">Total</td>
                                        <td className="px-4 py-3 text-right tabular-nums">
                                            {report.summary.serviceRecordsCount}
                                        </td>
                                        <td className="px-4 py-3 text-right tabular-nums">
                                            {report.summary.confirmedCount}
                                        </td>
                                        <td className="px-4 py-3 text-right tabular-nums">
                                            {formatMinorAmount(
                                                report.summary
                                                    .confirmedTotalMinor,
                                                report.currency,
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-right tabular-nums">
                                            {formatMinorAmount(
                                                report.summary
                                                    .pendingTotalMinor,
                                                report.currency,
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-right tabular-nums">
                                            {report.summary.voidedCount}
                                        </td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    </CardContent>
                </Card>

                {/* Retail & Margin Summary (shown only when retail/checkout active or slips exist) */}
                {report.retail?.showSection && (
                    <Card className="overflow-hidden border-border/80">
                        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <CardTitle>
                                    Retail &amp; Margin Summary
                                </CardTitle>
                                <CardDescription className="tabular-nums">
                                    {report.retail.completedSlipsCount}{' '}
                                    completed · {report.retail.voidedSlipsCount}{' '}
                                    voided slips
                                    {report.retail.inventoryAlerts
                                        ? ` · ${report.retail.inventoryAlerts.lowStockCount} low stock · ${report.retail.inventoryAlerts.outOfStockCount} out of stock`
                                        : ''}
                                </CardDescription>
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                                <div className="rounded-lg border border-border/80 bg-muted/25 p-3">
                                    <p className="text-xs text-muted-foreground">
                                        Retail Revenue (Net)
                                    </p>
                                    <p className="mt-1 text-lg font-semibold tabular-nums">
                                        {formatMinorAmount(
                                            report.retail.retailRevenueCentavos,
                                            report.currency,
                                        )}
                                    </p>
                                    {(report.retail.retailDiscountsCentavos >
                                        0 ||
                                        report.retail.retailVatExemptCentavos >
                                            0) && (
                                        <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                                            Disc:{' '}
                                            {formatMinorAmount(
                                                report.retail
                                                    .retailDiscountsCentavos,
                                                report.currency,
                                            )}
                                            {report.retail
                                                .retailVatExemptCentavos > 0
                                                ? ` · VAT-Ex: ${formatMinorAmount(report.retail.retailVatExemptCentavos, report.currency)}`
                                                : ''}
                                        </p>
                                    )}
                                </div>

                                {report.retail.retailCogsCentavos !== null && (
                                    <>
                                        <div className="rounded-lg border border-border/80 bg-muted/25 p-3">
                                            <p className="text-xs text-muted-foreground">
                                                Retail COGS
                                            </p>
                                            <p className="mt-1 text-lg font-semibold tabular-nums">
                                                {formatMinorAmount(
                                                    report.retail
                                                        .retailCogsCentavos,
                                                    report.currency,
                                                )}
                                            </p>
                                        </div>
                                        <div className="rounded-lg border border-border/80 bg-muted/25 p-3">
                                            <p className="text-xs text-muted-foreground">
                                                Gross Profit
                                            </p>
                                            <p className="mt-1 text-lg font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                                                {formatMinorAmount(
                                                    report.retail
                                                        .retailGrossProfitCentavos ??
                                                        0,
                                                    report.currency,
                                                )}
                                            </p>
                                        </div>
                                        <div className="rounded-lg border border-border/80 bg-muted/25 p-3">
                                            <p className="text-xs text-muted-foreground">
                                                Gross Margin
                                            </p>
                                            <p className="mt-1 text-lg font-semibold tabular-nums">
                                                {report.retail
                                                    .retailMarginPercent !==
                                                null
                                                    ? `${report.retail.retailMarginPercent.toFixed(1)}%`
                                                    : '—'}
                                            </p>
                                        </div>
                                    </>
                                )}
                            </div>

                            {report.retail.topProducts.length > 0 && (
                                <div className="overflow-x-auto rounded-lg border border-border/80">
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="border-b border-border/70 bg-muted/30 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                                                <th className="px-4 py-2.5">
                                                    Top Product
                                                </th>
                                                <th className="px-4 py-2.5 text-right">
                                                    Units
                                                </th>
                                                <th className="px-4 py-2.5 text-right">
                                                    Net Revenue
                                                </th>
                                                {report.retail.canViewCost && (
                                                    <>
                                                        <th className="px-4 py-2.5 text-right">
                                                            COGS
                                                        </th>
                                                        <th className="px-4 py-2.5 text-right">
                                                            Profit
                                                        </th>
                                                        <th className="px-4 py-2.5 text-right">
                                                            Margin
                                                        </th>
                                                    </>
                                                )}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-dashed divide-border/80">
                                            {report.retail.topProducts.map(
                                                (prod) => (
                                                    <tr
                                                        key={prod.productId}
                                                        className="hover:bg-muted/25"
                                                    >
                                                        <td className="px-4 py-2.5">
                                                            <p className="font-medium text-foreground">
                                                                {prod.name}
                                                            </p>
                                                            {prod.sku && (
                                                                <p className="font-mono text-[11px] text-muted-foreground">
                                                                    {prod.sku}
                                                                </p>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-2.5 text-right tabular-nums">
                                                            {prod.unitsSold}
                                                        </td>
                                                        <td className="px-4 py-2.5 text-right font-medium tabular-nums">
                                                            {formatMinorAmount(
                                                                prod.revenueCentavos,
                                                                report.currency,
                                                            )}
                                                        </td>
                                                        {report.retail
                                                            ?.canViewCost && (
                                                            <>
                                                                <td className="px-4 py-2.5 text-right text-muted-foreground tabular-nums">
                                                                    {formatMinorAmount(
                                                                        prod.cogsCentavos ??
                                                                            0,
                                                                        report.currency,
                                                                    )}
                                                                </td>
                                                                <td className="px-4 py-2.5 text-right font-medium text-emerald-600 tabular-nums dark:text-emerald-400">
                                                                    {formatMinorAmount(
                                                                        prod.grossProfitCentavos ??
                                                                            0,
                                                                        report.currency,
                                                                    )}
                                                                </td>
                                                                <td className="px-4 py-2.5 text-right tabular-nums">
                                                                    {prod.marginPercent !==
                                                                    null
                                                                        ? `${prod.marginPercent.toFixed(1)}%`
                                                                        : '—'}
                                                                </td>
                                                            </>
                                                        )}
                                                    </tr>
                                                ),
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                )}
            </div>
        </>
    );
}
