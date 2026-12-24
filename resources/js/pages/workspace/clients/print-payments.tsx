import { Head, router } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import type { PaymentItem, WorkspaceLabels } from '@/types';

type PrintPaymentRow = PaymentItem & {
    paidAtFormatted: string | null;
    createdAtFormatted: string | null;
    serviceRecordTitle: string | null;
};

type PrintClientPaymentsProps = {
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
        isArchived: boolean;
        createdAtFormatted: string;
    };
    totals: {
        total_billed_minor: number;
        confirmed_paid_minor: number;
        pending_amount_minor: number;
        balance_due_minor: number;
    };
    currency: string;
    payments: PrintPaymentRow[];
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

export default function PrintClientPayments({
    organization,
    client,
    totals,
    currency,
    payments,
    timezone,
    generatedAtFormatted,
    backUrl,
}: PrintClientPaymentsProps) {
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
            <Head title={`Payment Statement — ${client.displayName}`} />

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
                                {organization.labels.client} Payment Statement
                            </p>
                            <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                                Printed {generatedAtFormatted} ({timezone})
                            </p>
                        </div>
                    </header>

                    <section className="mt-5 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-4">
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
                    </section>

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

                    <section className="mt-6">
                        <h2 className="mb-3 text-xs font-semibold tracking-wider text-slate-500 uppercase">
                            Payment History ({payments.length})
                        </h2>
                        <div className="overflow-hidden rounded-lg border border-slate-200">
                            <table className="w-full text-left text-xs">
                                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                                    <tr>
                                        <th className="px-3 py-2.5 font-semibold">
                                            Date
                                        </th>
                                        <th className="px-3 py-2.5 font-semibold">
                                            {organization.labels.serviceRecord}
                                        </th>
                                        <th className="px-3 py-2.5 font-semibold">
                                            Method
                                        </th>
                                        <th className="px-3 py-2.5 font-semibold">
                                            Payer &amp; Reference
                                        </th>
                                        <th className="px-3 py-2.5 font-semibold">
                                            Status
                                        </th>
                                        <th className="px-3 py-2.5 text-right font-semibold">
                                            Amount
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                    {payments.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={6}
                                                className="px-3 py-6 text-center text-slate-500"
                                            >
                                                No payments recorded for this{' '}
                                                {organization.labels.client.toLowerCase()}{' '}
                                                yet.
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
                                                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-700 tabular-nums">
                                                        {payment.paidAtFormatted ??
                                                            payment.createdAtFormatted ??
                                                            '—'}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-slate-900">
                                                        {payment.serviceRecordTitle ??
                                                            '—'}
                                                    </td>
                                                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">
                                                        {payment.methodLabel}
                                                    </td>
                                                    <td className="px-3 py-2.5 text-slate-700">
                                                        <div className="flex flex-col gap-0.5">
                                                            <span>
                                                                {payment.payerName ||
                                                                    organization
                                                                        .labels
                                                                        .client}
                                                            </span>
                                                            {payment.providerReference && (
                                                                <span className="font-mono text-[11px] text-slate-500">
                                                                    Ref:{' '}
                                                                    {
                                                                        payment.providerReference
                                                                    }
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-3 py-2.5 whitespace-nowrap">
                                                        <span
                                                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusChipClasses(payment.status)}`}
                                                        >
                                                            {statusLabel(
                                                                payment.status,
                                                            )}
                                                        </span>
                                                    </td>
                                                    <td
                                                        className={`px-3 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums ${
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
                                Voided payments are shown for reconciliation and
                                are excluded from Confirmed Paid totals.
                            </p>
                        )}
                    </section>

                    <footer className="mt-8 border-t border-slate-200 pt-4 text-center text-xs text-slate-500">
                        Account Payment Statement — Not an Official Receipt
                    </footer>
                </article>
            </div>
        </>
    );
}
