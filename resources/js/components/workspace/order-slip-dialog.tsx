import { Printer } from 'lucide-react';
import { useState } from 'react';
import { slip as orderSlipPrint } from '@/actions/App/Http/Controllers/Workspace/CounterCheckoutController';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import type {
    CounterSaleData,
    OrderSlipFormat,
} from '@/components/workspace/counter-checkout-types';
import { OrderSlipDocument } from '@/components/workspace/order-slip-document';
import { cn } from '@/lib/utils';

type OrderSlipDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    sale: CounterSaleData | null;
    doneLabel?: string;
};

const FORMAT_OPTIONS: Array<{ id: OrderSlipFormat; label: string }> = [
    { id: '80mm', label: 'Thermal 80mm' },
    { id: '58mm', label: 'Thermal 58mm' },
    { id: 'a5', label: 'A5 Sheet' },
];

export function OrderSlipDialog({
    open,
    onOpenChange,
    sale,
    doneLabel = 'Done',
}: OrderSlipDialogProps) {
    const [format, setFormat] = useState<OrderSlipFormat>('80mm');

    if (!sale) {
        return null;
    }

    const handlePrint = () => {
        const url = orderSlipPrint.url(sale.id, {
            query: { format, autoprint: 1 },
        });
        window.open(url, '_blank', 'noopener,noreferrer');
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[92vh] w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
                <DialogHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-10">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <DialogTitle>
                                Order / Acknowledgment Slip
                            </DialogTitle>
                            <DialogDescription>
                                {sale.slipNumber} · Supplementary proof only
                                (not valid for claiming input tax).
                            </DialogDescription>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
                            {FORMAT_OPTIONS.map((opt) => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setFormat(opt.id)}
                                    className={cn(
                                        'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                                        format === opt.id
                                            ? 'bg-card text-foreground shadow-xs'
                                            : 'text-muted-foreground hover:text-foreground',
                                    )}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </DialogHeader>

                <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100 px-4 py-5 dark:bg-slate-900/50">
                    <OrderSlipDocument sale={sale} format={format} />
                </div>

                <DialogFooter className="shrink-0 flex-row justify-end gap-2 border-t border-border/70 px-5 py-3.5">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        className="cursor-pointer"
                    >
                        {doneLabel}
                    </Button>
                    <Button
                        type="button"
                        onClick={handlePrint}
                        className="cursor-pointer gap-1.5"
                    >
                        <Printer className="size-4" />
                        <span>Print Slip</span>
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
