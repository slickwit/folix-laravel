import { Head, router } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type TableReportColumn = {
    key: string;
    label: string;
    align?: 'left' | 'right';
};

type TableReportFilter = {
    label: string;
    value: string;
};

type TableReportProps = {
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
    };
    title: string;
    generatedAt: string;
    columns: TableReportColumn[];
    rows: Record<string, string | null>[];
    activeFilters: TableReportFilter[];
    totalCount: number;
    truncated: boolean;
    printCap: number;
    backUrl: string;
};

export default function PrintTableReport({
    organization,
    title,
    generatedAt,
    columns,
    rows,
    activeFilters,
    totalCount,
    truncated,
    printCap,
    backUrl,
}: TableReportProps) {
    const handleBack = () => {
        if (window.history.length > 1) {
            window.history.back();

            return;
        }

        router.visit(backUrl);
    };

    return (
        <>
            <Head title={`${title} — ${organization.name}`} />

            <style>{`
                @page {
                    size: auto;
                    margin: 12mm;
                }
            `}</style>

            <div className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 print:min-h-0 print:bg-white print:p-0">
                <div className="mx-auto mb-4 flex max-w-5xl items-center justify-between gap-3 print:hidden">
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

                <article className="mx-auto max-w-5xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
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

                            <div className="sm:text-right">
                                <p className="text-sm font-semibold text-slate-900">
                                    {title}
                                </p>
                                <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                                    Generated: {generatedAt}
                                </p>
                                <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                                    {totalCount}{' '}
                                    {totalCount === 1 ? 'row' : 'rows'}
                                    {truncated
                                        ? ` (capped at ${printCap})`
                                        : ''}
                                </p>
                            </div>
                        </div>

                        {activeFilters.length > 0 && (
                            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-700">
                                <span className="font-medium text-slate-500">
                                    Active filters:
                                </span>
                                {activeFilters.map((filter, index) => (
                                    <span
                                        key={`${filter.label}-${index}`}
                                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5"
                                    >
                                        <span className="font-medium">
                                            {filter.label}:
                                        </span>{' '}
                                        {filter.value}
                                    </span>
                                ))}
                            </div>
                        )}
                    </header>

                    <div className="mt-5 overflow-x-auto">
                        <table className="w-full border-collapse text-left text-xs">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wider text-slate-600 uppercase">
                                    {columns.map((column) => (
                                        <th
                                            key={column.key}
                                            className={cn(
                                                'px-3 py-2',
                                                column.align === 'right' &&
                                                    'text-right',
                                            )}
                                        >
                                            {column.label}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {rows.length === 0 ? (
                                    <tr>
                                        <td
                                            colSpan={columns.length}
                                            className="px-3 py-8 text-center text-sm text-slate-500"
                                        >
                                            No matching rows to print.
                                        </td>
                                    </tr>
                                ) : (
                                    rows.map((row, rowIndex) => (
                                        <tr
                                            key={rowIndex}
                                            className="break-inside-avoid align-top"
                                        >
                                            {columns.map((column) => (
                                                <td
                                                    key={column.key}
                                                    className={cn(
                                                        'px-3 py-2 text-slate-800',
                                                        column.align ===
                                                            'right' &&
                                                            'text-right font-medium tabular-nums',
                                                    )}
                                                >
                                                    {row[column.key] || '—'}
                                                </td>
                                            ))}
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </article>
            </div>
        </>
    );
}
