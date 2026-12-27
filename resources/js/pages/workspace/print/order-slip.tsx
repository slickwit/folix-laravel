import { Head, router } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type {
    CounterSaleData,
    OrderSlipFormat,
} from '@/components/workspace/counter-checkout-types';
import { OrderSlipDocument } from '@/components/workspace/order-slip-document';

type OrderSlipPrintProps = {
    sale: CounterSaleData;
    initialFormat: OrderSlipFormat;
    autoPrint: boolean;
    backUrl: string;
};

export default function OrderSlipPrint({
    sale,
    initialFormat,
    autoPrint,
    backUrl,
}: OrderSlipPrintProps) {
    const [format, setFormat] = useState<OrderSlipFormat>(initialFormat);

    useEffect(() => {
        if (!autoPrint) {
            return;
        }
        const timer = window.setTimeout(() => {
            window.print();
        }, 250);
        return () => window.clearTimeout(timer);
    }, [autoPrint]);

    const pageSizeCss =
        format === '58mm'
            ? '@page { size: 58mm auto; margin: 2mm; }'
            : format === '80mm'
              ? '@page { size: 80mm auto; margin: 3mm; }'
              : '@page { size: A5 portrait; margin: 10mm; }';

    return (
        <div className="min-h-screen bg-slate-100 px-3 py-6 text-slate-900 print:bg-white print:p-0">
            <Head title={`Slip ${sale.slipNumber}`} />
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
                    className="cursor-pointer border-slate-300 bg-white text-slate-900 hover:bg-slate-50"
                    onClick={() => router.visit(backUrl)}
                >
                    <ArrowLeft aria-hidden="true" />
                    <span>Back</span>
                </Button>

                <div className="flex flex-wrap items-center gap-1.5">
                    {(
                        [
                            { id: '80mm', label: 'Thermal 80mm' },
                            { id: '58mm', label: 'Thermal 58mm' },
                            { id: 'a5', label: 'A5 Sheet' },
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
                                    ? 'cursor-pointer bg-slate-900 text-white hover:bg-slate-800'
                                    : 'cursor-pointer border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }
                            onClick={() => setFormat(option.id)}
                        >
                            {option.label}
                        </Button>
                    ))}

                    <Button
                        type="button"
                        size="sm"
                        className="cursor-pointer bg-emerald-600 text-white hover:bg-emerald-700"
                        onClick={() => window.print()}
                    >
                        <Printer aria-hidden="true" />
                        <span>Print</span>
                    </Button>
                </div>
            </div>

            <OrderSlipDocument sale={sale} format={format} />
        </div>
    );
}
