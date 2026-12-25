import { Head, router } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { cn } from '@/lib/utils';

type ReceiptFormat = 'a5' | '80mm' | '58mm';

type ReceiptServiceRecord = {
    id: string;
    title: string;
    summary: string | null;
    grossAmountMinor: number;
    netAmountMinor: number;
    vatExemptAmountMinor: number;
    discountAmountMinor: number;
    isVatExemptApplied: boolean;
    discountType: string;
    discountValue: number | null;
    discountLabel: string | null;
    discountIdNumber: string | null;
    totalConfirmedPaidMinor: number;
    remainingBalanceMinor: number;
};

type PaymentReceiptProps = {
    receipt: {
        receiptNumber: string;
        paidAtFormatted: string;
        recordedByName: string | null;
        timezone: string;
        currency: string;
        notice: string;
        organization: {
            name: string;
            logoUrl: string | null;
            slogan: string | null;
            address: string | null;
            phone: string | null;
            contactEmail: string | null;
            isVatRegistered: boolean;
            labels: {
                client: string;
                serviceRecord: string;
                provider?: string;
            };
        };
        client: {
            id: string;
            displayName: string;
            phone: string | null;
            email: string | null;
        };
        payment: {
            id: string;
            amountMinor: number;
            method: string;
            methodLabel: string;
            providerReference: string | null;
            payerType: string | null;
            payerName: string | null;
            lastReceiptSentAt: string | null;
        };
        serviceRecord: ReceiptServiceRecord | null;
    };
    initialFormat: ReceiptFormat;
    backUrl: string;
};

export default function PaymentReceipt({
    receipt,
    initialFormat,
    backUrl,
}: PaymentReceiptProps) {
    const [format, setFormat] = useState<ReceiptFormat>(initialFormat);
    const { organization, client, payment, serviceRecord, currency } = receipt;
    const isThermal = format === '80mm' || format === '58mm';

    const pageSizeCss =
        format === '58mm'
            ? '@page { size: 58mm auto; margin: 2mm; }'
            : format === '80mm'
              ? '@page { size: 80mm auto; margin: 3mm; }'
              : '@page { size: A5 portrait; margin: 10mm; }';

    const hasDiscount =
        serviceRecord !== null &&
        (serviceRecord.discountAmountMinor > 0 ||
            serviceRecord.vatExemptAmountMinor > 0);

    return (
        <div className="min-h-screen bg-slate-100 px-3 py-6 text-slate-900 print:bg-white print:p-0">
            <Head title={`Receipt ${receipt.receiptNumber}`} />
            <style>{`
                ${pageSizeCss}
                @media print {
                    html, body {
                        background: #ffffff !important;
                        color: #0f172a !important;
                        -webkit-print-color-adjust: exact;
                        print-color-adjust: exact;
                    }
                }
            `}</style>

            <div className="mx-auto mb-4 flex max-w-xl flex-wrap items-center justify-between gap-2 print:hidden">
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="border-slate-300 bg-white text-slate-900 hover:bg-slate-50"
                    onClick={() => router.visit(backUrl)}
                >
                    <ArrowLeft aria-hidden="true" />
                    <span>Back</span>
                </Button>

                <div className="flex flex-wrap items-center gap-1.5">
                    {(
                        [
                            { id: 'a5', label: 'A5 / Standard' },
                            { id: '80mm', label: 'Thermal 80mm' },
                            { id: '58mm', label: 'Thermal 58mm' },
                        ] as const
                    ).map((option) => (
                        <Button
                            key={option.id}
                            type="button"
                            size="sm"
                            variant={
                                format === option.id ? 'default' : 'outline'
                            }
                            className={
                                format === option.id
                                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }
                            onClick={() => setFormat(option.id)}
                        >
                            {option.label}
                        </Button>
                    ))}

                    <Button
                        type="button"
                        size="sm"
                        className="bg-emerald-600 text-white hover:bg-emerald-700"
                        onClick={() => window.print()}
                    >
                        <Printer aria-hidden="true" />
                        <span>Print Receipt</span>
                    </Button>
                </div>
            </div>

            {isThermal ? (
                <article
                    className={cn(
                        'mx-auto bg-white text-slate-900 shadow-sm print:shadow-none',
                        format === '58mm'
                            ? 'max-w-[58mm] px-2 py-3 text-[10px] leading-snug'
                            : 'max-w-[80mm] px-3 py-4 text-[11px] leading-snug',
                    )}
                >
                    <header className="space-y-1 border-b border-dashed border-slate-400 pb-2 text-center">
                        {organization.logoUrl && (
                            <img
                                src={organization.logoUrl}
                                alt={organization.name}
                                className="mx-auto mb-1 h-8 w-auto max-w-[140px] object-contain"
                            />
                        )}
                        <h1 className="text-xs font-bold uppercase tracking-wide">
                            {organization.name}
                        </h1>
                        {organization.slogan && (
                            <p className="text-[10px] text-slate-600">
                                {organization.slogan}
                            </p>
                        )}
                        {organization.address && (
                            <p className="text-slate-600">
                                {organization.address}
                            </p>
                        )}
                        {(organization.phone || organization.contactEmail) && (
                            <p className="text-slate-600">
                                {[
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
                        <p className="pt-1 font-bold uppercase">
                            Acknowledgment Receipt
                        </p>
                    </header>

                    <section className="space-y-0.5 border-b border-dashed border-slate-400 py-2 tabular-nums">
                        <div className="flex justify-between gap-2">
                            <span className="text-slate-600">Receipt #:</span>
                            <span className="font-semibold">
                                {receipt.receiptNumber}
                            </span>
                        </div>
                        <div className="flex justify-between gap-2">
                            <span className="text-slate-600">Paid:</span>
                            <span>{receipt.paidAtFormatted}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                            <span className="text-slate-600">
                                {organization.labels.client}:
                            </span>
                            <span className="text-right font-medium">
                                {client.displayName}
                            </span>
                        </div>
                        {receipt.recordedByName && (
                            <div className="flex justify-between gap-2">
                                <span className="text-slate-600">
                                    Received by:
                                </span>
                                <span>{receipt.recordedByName}</span>
                            </div>
                        )}
                    </section>

                    {serviceRecord && (
                        <section className="space-y-0.5 border-b border-dashed border-slate-400 py-2 tabular-nums">
                            <p className="font-semibold">
                                {serviceRecord.title}
                            </p>
                            {hasDiscount ? (
                                <>
                                    <div className="flex justify-between gap-2">
                                        <span className="text-slate-600">
                                            Gross Fee:
                                        </span>
                                        <span>
                                            {formatMinorAmount(
                                                serviceRecord.grossAmountMinor,
                                                currency,
                                            )}
                                        </span>
                                    </div>
                                    {serviceRecord.isVatExemptApplied &&
                                        serviceRecord.vatExemptAmountMinor >
                                            0 && (
                                            <div className="flex justify-between gap-2">
                                                <span className="text-slate-600">
                                                    Less 12% VAT:
                                                </span>
                                                <span>
                                                    -
                                                    {formatMinorAmount(
                                                        serviceRecord.vatExemptAmountMinor,
                                                        currency,
                                                    )}
                                                </span>
                                            </div>
                                        )}
                                    <div className="flex justify-between gap-2">
                                        <span className="text-slate-600">
                                            {serviceRecord.discountLabel ??
                                                'Discount'}
                                            {serviceRecord.discountIdNumber
                                                ? ` (${serviceRecord.discountIdNumber})`
                                                : ''}
                                            :
                                        </span>
                                        <span>
                                            -
                                            {formatMinorAmount(
                                                serviceRecord.discountAmountMinor,
                                                currency,
                                            )}
                                        </span>
                                    </div>
                                    <div className="flex justify-between gap-2 font-semibold">
                                        <span>Net Payable:</span>
                                        <span>
                                            {formatMinorAmount(
                                                serviceRecord.netAmountMinor,
                                                currency,
                                            )}
                                        </span>
                                    </div>
                                </>
                            ) : (
                                serviceRecord.netAmountMinor > 0 && (
                                    <div className="flex justify-between gap-2">
                                        <span className="text-slate-600">
                                            Total Billed:
                                        </span>
                                        <span>
                                            {formatMinorAmount(
                                                serviceRecord.netAmountMinor,
                                                currency,
                                            )}
                                        </span>
                                    </div>
                                )
                            )}
                        </section>
                    )}

                    <section className="space-y-0.5 border-b border-dashed border-slate-400 py-2 tabular-nums">
                        <div className="flex justify-between gap-2 text-xs font-bold">
                            <span>AMOUNT PAID:</span>
                            <span>
                                {formatMinorAmount(
                                    payment.amountMinor,
                                    currency,
                                )}
                            </span>
                        </div>
                        <div className="flex justify-between gap-2">
                            <span className="text-slate-600">Method:</span>
                            <span>{payment.methodLabel}</span>
                        </div>
                        {payment.providerReference && (
                            <div className="flex justify-between gap-2">
                                <span className="text-slate-600">Ref #:</span>
                                <span>{payment.providerReference}</span>
                            </div>
                        )}
                        {payment.payerType === 'third_party' &&
                            payment.payerName && (
                                <div className="flex justify-between gap-2">
                                    <span className="text-slate-600">
                                        Payer:
                                    </span>
                                    <span>{payment.payerName}</span>
                                </div>
                            )}
                        {serviceRecord && serviceRecord.netAmountMinor > 0 && (
                            <div className="flex justify-between gap-2 font-semibold">
                                <span>Balance Due:</span>
                                <span>
                                    {formatMinorAmount(
                                        serviceRecord.remainingBalanceMinor,
                                        currency,
                                    )}
                                </span>
                            </div>
                        )}
                    </section>

                    <footer className="pt-2 text-center text-[9px] leading-tight text-slate-600">
                        <p>{receipt.notice}</p>
                        <p className="mt-1 font-medium text-slate-800">
                            Thank you!
                        </p>
                    </footer>
                </article>
            ) : (
                <article className="mx-auto max-w-[148mm] rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
                    <header className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                        <div className="flex items-start gap-3">
                            {organization.logoUrl && (
                                <img
                                    src={organization.logoUrl}
                                    alt={organization.name}
                                    className="h-12 w-12 rounded-md border border-slate-200 bg-white object-contain p-1"
                                />
                            )}
                            <div>
                                <h1 className="text-lg font-bold tracking-tight text-slate-900">
                                    {organization.name}
                                </h1>
                                {organization.slogan && (
                                    <p className="text-xs text-slate-600">
                                        {organization.slogan}
                                    </p>
                                )}
                                {organization.address && (
                                    <p className="mt-1 text-xs text-slate-600">
                                        {organization.address}
                                    </p>
                                )}
                                {(organization.phone ||
                                    organization.contactEmail) && (
                                    <p className="text-xs text-slate-600">
                                        {[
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

                        <div className="text-right">
                            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                                Acknowledgment Receipt
                            </p>
                            <p className="mt-1 font-mono text-sm font-bold text-slate-900">
                                {receipt.receiptNumber}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                                {organization.isVatRegistered
                                    ? 'VAT-Registered'
                                    : 'Non-VAT'}
                            </p>
                        </div>
                    </header>

                    <section className="mt-4 grid grid-cols-2 gap-4 text-xs">
                        <div className="space-y-1">
                            <p className="font-semibold uppercase tracking-wide text-slate-500">
                                Received From
                            </p>
                            <p className="text-sm font-semibold text-slate-900">
                                {client.displayName}
                            </p>
                            {client.phone && (
                                <p className="text-slate-600">
                                    {formatPhPhoneDisplay(client.phone)}
                                </p>
                            )}
                            {client.email && (
                                <p className="text-slate-600">{client.email}</p>
                            )}
                        </div>

                        <div className="space-y-1 text-right tabular-nums">
                            <p className="font-semibold uppercase tracking-wide text-slate-500">
                                Payment Info
                            </p>
                            <p className="text-slate-700">
                                <span className="text-slate-500">Date: </span>
                                {receipt.paidAtFormatted}
                            </p>
                            <p className="text-slate-700">
                                <span className="text-slate-500">Method: </span>
                                <span className="font-medium text-slate-900">
                                    {payment.methodLabel}
                                </span>
                            </p>
                            {payment.providerReference && (
                                <p className="text-slate-700">
                                    <span className="text-slate-500">
                                        Ref #:{' '}
                                    </span>
                                    {payment.providerReference}
                                </p>
                            )}
                            {payment.payerType === 'third_party' &&
                                payment.payerName && (
                                    <p className="text-slate-700">
                                        <span className="text-slate-500">
                                            Payer:{' '}
                                        </span>
                                        {payment.payerName}
                                    </p>
                                )}
                            {receipt.recordedByName && (
                                <p className="text-slate-700">
                                    <span className="text-slate-500">
                                        Recorded by:{' '}
                                    </span>
                                    {receipt.recordedByName}
                                </p>
                            )}
                        </div>
                    </section>

                    {serviceRecord && (
                        <section className="mt-5 overflow-hidden rounded-lg border border-slate-200">
                            <table className="w-full text-xs">
                                <thead className="bg-slate-50 text-left text-slate-600">
                                    <tr>
                                        <th className="px-3 py-2 font-semibold">
                                            {organization.labels.serviceRecord}
                                        </th>
                                        <th className="px-3 py-2 text-right font-semibold">
                                            Amount
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200 tabular-nums">
                                    <tr>
                                        <td className="px-3 py-2.5">
                                            <p className="font-semibold text-slate-900">
                                                {serviceRecord.title}
                                            </p>
                                            {serviceRecord.summary && (
                                                <p className="mt-0.5 text-slate-600">
                                                    {serviceRecord.summary}
                                                </p>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-medium text-slate-900">
                                            {formatMinorAmount(
                                                hasDiscount
                                                    ? serviceRecord.grossAmountMinor
                                                    : serviceRecord.netAmountMinor,
                                                currency,
                                            )}
                                        </td>
                                    </tr>
                                    {hasDiscount &&
                                        serviceRecord.isVatExemptApplied &&
                                        serviceRecord.vatExemptAmountMinor >
                                            0 && (
                                            <tr className="text-slate-600">
                                                <td className="px-3 py-1.5">
                                                    Less 12% VAT Exempt
                                                </td>
                                                <td className="px-3 py-1.5 text-right">
                                                    -
                                                    {formatMinorAmount(
                                                        serviceRecord.vatExemptAmountMinor,
                                                        currency,
                                                    )}
                                                </td>
                                            </tr>
                                        )}
                                    {hasDiscount &&
                                        serviceRecord.discountAmountMinor >
                                            0 && (
                                            <tr className="text-emerald-700">
                                                <td className="px-3 py-1.5">
                                                    Less Discount (
                                                    {serviceRecord.discountLabel ??
                                                        'Discount'}
                                                    {serviceRecord.discountIdNumber
                                                        ? ` · ID: ${serviceRecord.discountIdNumber}`
                                                        : ''}
                                                    )
                                                </td>
                                                <td className="px-3 py-1.5 text-right">
                                                    -
                                                    {formatMinorAmount(
                                                        serviceRecord.discountAmountMinor,
                                                        currency,
                                                    )}
                                                </td>
                                            </tr>
                                        )}
                                    {hasDiscount && (
                                        <tr className="bg-slate-50 font-semibold text-slate-900">
                                            <td className="px-3 py-2">
                                                Net Payable
                                            </td>
                                            <td className="px-3 py-2 text-right">
                                                {formatMinorAmount(
                                                    serviceRecord.netAmountMinor,
                                                    currency,
                                                )}
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </section>
                    )}

                    <section className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 tabular-nums">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-800">
                                Amount Paid
                            </span>
                            <span className="text-xl font-bold text-emerald-700">
                                {formatMinorAmount(
                                    payment.amountMinor,
                                    currency,
                                )}
                            </span>
                        </div>
                        {serviceRecord && serviceRecord.netAmountMinor > 0 && (
                            <div className="mt-2 flex items-center justify-between gap-2 border-t border-emerald-200/80 pt-2 text-xs text-slate-700">
                                <span>
                                    Total Confirmed Paid on Record:{' '}
                                    <strong>
                                        {formatMinorAmount(
                                            serviceRecord.totalConfirmedPaidMinor,
                                            currency,
                                        )}
                                    </strong>
                                </span>
                                <span>
                                    Remaining Balance:{' '}
                                    <strong className="text-slate-900">
                                        {formatMinorAmount(
                                            serviceRecord.remainingBalanceMinor,
                                            currency,
                                        )}
                                    </strong>
                                </span>
                            </div>
                        )}
                    </section>

                    <footer className="mt-6 border-t border-slate-200 pt-3 text-[11px] leading-relaxed text-slate-500">
                        <p>{receipt.notice}</p>
                        <p className="mt-1">
                            Timezone: {receipt.timezone} · Thank you for your
                            trust.
                        </p>
                    </footer>
                </article>
            )}
        </div>
    );
}
