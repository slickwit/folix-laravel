import type {
    CounterSaleData,
    OrderSlipFormat,
} from '@/components/workspace/counter-checkout-types';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { cn } from '@/lib/utils';

type OrderSlipDocumentProps = {
    sale: CounterSaleData;
    format: OrderSlipFormat;
};

export function OrderSlipDocument({ sale, format }: OrderSlipDocumentProps) {
    const isThermal = format === '80mm' || format === '58mm';
    const isNarrow = format === '58mm';
    const org = sale.organization;
    const showSlogan =
        Boolean(org.slogan) &&
        org.displaySettings?.show_slogan_on_prints !== false;
    const isVoided = sale.status === 'voided';
    const hasRetailDiscount =
        sale.retailDiscountCentavos > 0 || sale.retailVatExemptCentavos > 0;

    return (
        <div
            className={cn(
                'mx-auto bg-white text-slate-900 shadow-sm print:mx-0 print:max-w-none print:border-0 print:shadow-none',
                format === '58mm'
                    ? 'w-full max-w-[230px] rounded-md border border-slate-200 px-3 py-3.5 font-mono text-[11px] leading-snug'
                    : format === '80mm'
                      ? 'w-full max-w-[310px] rounded-md border border-slate-200 px-4 py-4 font-mono text-xs leading-snug'
                      : 'w-full max-w-[560px] rounded-lg border border-slate-200 px-7 py-6 font-sans text-xs leading-relaxed',
            )}
        >
            {/* Header */}
            <div className="space-y-1 text-center">
                {org.logoUrl && (
                    <img
                        src={org.logoUrl}
                        alt={org.name}
                        className={cn(
                            'mx-auto mb-1.5 object-contain',
                            isThermal
                                ? 'max-h-10 max-w-[120px]'
                                : 'max-h-12 max-w-[180px]',
                        )}
                    />
                )}
                <p
                    className={cn(
                        'font-bold tracking-tight text-slate-900',
                        isNarrow
                            ? 'text-xs'
                            : isThermal
                              ? 'text-sm'
                              : 'text-lg',
                    )}
                >
                    {org.name}
                </p>
                {showSlogan && (
                    <p className="text-[10px] text-slate-600">{org.slogan}</p>
                )}
                {org.address && (
                    <p className="text-[10px] text-slate-600">{org.address}</p>
                )}
                {(org.phone || org.contactEmail) && (
                    <p className="text-[10px] text-slate-600">
                        {[
                            org.phone ? formatPhPhoneDisplay(org.phone) : null,
                            org.contactEmail,
                        ]
                            .filter(Boolean)
                            .join(' · ')}
                    </p>
                )}
                <p className="text-[10px] font-medium text-slate-500 uppercase">
                    {sale.taxStatusSnapshot === 'vat'
                        ? 'VAT-Registered'
                        : 'Non-VAT'}
                </p>
            </div>

            {/* Title Banner */}
            <div className="my-3 border-y border-dashed border-slate-400 py-2 text-center">
                <p
                    className={cn(
                        'font-bold tracking-wide text-slate-900 uppercase',
                        isNarrow ? 'text-[11px]' : 'text-xs',
                    )}
                >
                    {sale.slipTitle || 'ORDER / ACKNOWLEDGMENT SLIP'}
                </p>
                {isVoided && (
                    <div className="mt-1.5 rounded border border-rose-600 bg-rose-50 px-2 py-1 text-[10px] font-bold tracking-wider text-rose-700 uppercase">
                        VOIDED SLIP
                        {sale.voidedAtFormatted && (
                            <span className="block font-normal tracking-normal text-rose-700/90 normal-case">
                                {sale.voidedAtFormatted}
                                {sale.voidedByName
                                    ? ` · ${sale.voidedByName}`
                                    : ''}
                            </span>
                        )}
                        {sale.voidReason && (
                            <span className="block font-normal tracking-normal text-rose-700/90 normal-case">
                                Reason: {sale.voidReason}
                            </span>
                        )}
                    </div>
                )}
            </div>

            {/* Metadata */}
            <div className="space-y-0.5 text-[11px]">
                <div className="flex items-start justify-between gap-2">
                    <span className="text-slate-500">Slip #:</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                        {sale.slipNumber}
                    </span>
                </div>
                <div className="flex items-start justify-between gap-2">
                    <span className="text-slate-500">Date:</span>
                    <span className="text-right text-slate-800">
                        {sale.completedAtFormatted}
                    </span>
                </div>
                <div className="flex items-start justify-between gap-2">
                    <span className="text-slate-500">Cashier:</span>
                    <span className="text-right text-slate-800">
                        {sale.cashierName}
                    </span>
                </div>
                <div className="flex items-start justify-between gap-2">
                    <span className="text-slate-500">Customer:</span>
                    <span className="text-right font-medium text-slate-900">
                        {sale.client?.displayName ?? 'Walk-In Customer'}
                    </span>
                </div>
            </div>

            {/* Line Items */}
            <div className="my-3 border-t border-dashed border-slate-400 pt-2">
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                    <span>Item</span>
                    <span>Amount</span>
                </div>
                <div className="space-y-2">
                    {sale.items.map((item) => (
                        <div key={item.id} className="space-y-0.5">
                            <div className="flex items-start justify-between gap-2">
                                <span className="font-medium text-slate-900">
                                    {item.description}
                                    {item.itemType === 'service_record' && (
                                        <span className="ml-1 text-[10px] font-normal text-slate-500">
                                            (Visit)
                                        </span>
                                    )}
                                </span>
                                <span className="shrink-0 font-medium text-slate-900 tabular-nums">
                                    {formatMinorAmount(
                                        item.lineTotalCentavos,
                                        sale.currency,
                                    )}
                                </span>
                            </div>
                            <p className="text-[10px] text-slate-500 tabular-nums">
                                {item.itemType === 'service_record'
                                    ? 'Pre-discounted balance settlement'
                                    : `${item.quantity} × ${formatMinorAmount(item.unitPriceCentavos, sale.currency)}${item.skuSnapshot ? ` · ${item.skuSnapshot}` : ''}`}
                            </p>
                        </div>
                    ))}
                </div>
            </div>

            {/* Totals Breakdown */}
            <div className="space-y-1 border-t border-dashed border-slate-400 pt-2 text-[11px] tabular-nums">
                {sale.retailGrossCentavos > 0 && (
                    <div className="flex items-center justify-between">
                        <span className="text-slate-600">Retail Subtotal</span>
                        <span>
                            {formatMinorAmount(
                                sale.retailGrossCentavos,
                                sale.currency,
                            )}
                        </span>
                    </div>
                )}
                {sale.retailVatExemptCentavos > 0 && (
                    <div className="flex items-center justify-between">
                        <span className="text-slate-600">Less: 12% VAT</span>
                        <span>
                            -
                            {formatMinorAmount(
                                sale.retailVatExemptCentavos,
                                sale.currency,
                            )}
                        </span>
                    </div>
                )}
                {sale.retailDiscountCentavos > 0 && (
                    <div className="flex items-center justify-between">
                        <span className="text-slate-600">
                            Less: {sale.discountLabel ?? 'Discount'}
                        </span>
                        <span>
                            -
                            {formatMinorAmount(
                                sale.retailDiscountCentavos,
                                sale.currency,
                            )}
                        </span>
                    </div>
                )}
                {hasRetailDiscount && sale.oscaPwdId && (
                    <div className="flex items-center justify-between text-[10px] text-slate-600">
                        <span>OSCA / PWD ID</span>
                        <span className="font-semibold text-slate-800">
                            {sale.oscaPwdId}
                        </span>
                    </div>
                )}
                {sale.serviceSettlementCentavos > 0 && (
                    <div className="flex items-center justify-between">
                        <span className="text-slate-600">
                            Service Visits Settled
                        </span>
                        <span>
                            {formatMinorAmount(
                                sale.serviceSettlementCentavos,
                                sale.currency,
                            )}
                        </span>
                    </div>
                )}
                <div className="flex items-center justify-between border-t border-slate-900 pt-1.5 text-sm font-bold text-slate-900">
                    <span>GRAND TOTAL</span>
                    <span>
                        {formatMinorAmount(
                            sale.grandTotalCentavos,
                            sale.currency,
                        )}
                    </span>
                </div>
            </div>

            {/* Payments Breakdown */}
            <div className="mt-3 space-y-1 border-t border-dashed border-slate-400 pt-2 text-[11px] tabular-nums">
                <p className="text-[10px] font-semibold tracking-wider text-slate-500 uppercase">
                    Payments
                </p>
                {sale.payments.map((payment) => (
                    <div key={payment.id} className="space-y-0.5">
                        <div className="flex items-center justify-between">
                            <span className="text-slate-700">
                                {payment.methodLabel}
                                {payment.referenceNo
                                    ? ` (${payment.referenceNo})`
                                    : ''}
                            </span>
                            <span className="font-medium text-slate-900">
                                {formatMinorAmount(
                                    payment.amountCentavos,
                                    sale.currency,
                                )}
                            </span>
                        </div>
                        {payment.method === 'cash' &&
                            payment.tenderedCentavos !== null &&
                            payment.tenderedCentavos >
                                payment.amountCentavos && (
                                <p className="flex items-center justify-between text-[10px] text-slate-500">
                                    <span>
                                        Tendered:{' '}
                                        {formatMinorAmount(
                                            payment.tenderedCentavos,
                                            sale.currency,
                                        )}
                                    </span>
                                    <span>
                                        Change:{' '}
                                        {formatMinorAmount(
                                            payment.changeCentavos,
                                            sale.currency,
                                        )}
                                    </span>
                                </p>
                            )}
                    </div>
                ))}
                {sale.changeCentavos > 0 && (
                    <div className="flex items-center justify-between pt-1 font-semibold text-slate-900">
                        <span>Total Change</span>
                        <span>
                            {formatMinorAmount(
                                sale.changeCentavos,
                                sale.currency,
                            )}
                        </span>
                    </div>
                )}
            </div>

            {sale.notes && (
                <div className="mt-3 border-t border-dashed border-slate-300 pt-2 text-[10px] text-slate-600">
                    <span className="font-semibold text-slate-700">Notes:</span>{' '}
                    {sale.notes}
                </div>
            )}

            {/* Mandatory BIR EOPT Notice */}
            <div className="mt-4 border-t border-slate-900 pt-2.5 text-center">
                <p
                    className={cn(
                        'font-bold tracking-wide text-slate-900 uppercase',
                        isNarrow ? 'text-[9px]' : 'text-[10px]',
                    )}
                >
                    {sale.eoptNotice ||
                        'THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.'}
                </p>
                <p className="mt-1 text-[9px] leading-snug text-slate-600">
                    {sale.eoptSubNotice ||
                        'Supplementary order / acknowledgment slip only. Not an official BIR Sales or Service Invoice.'}
                </p>
            </div>
        </div>
    );
}
