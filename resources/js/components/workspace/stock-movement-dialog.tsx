import {
    AlertTriangle,
    ArrowRight,
    Loader2,
    Minus,
    PackagePlus,
    Plus,
    SlidersHorizontal,
} from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { recordMovement } from '@/actions/App/Http/Controllers/Workspace/InventoryController';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
    formatCentavosInput,
    generateMovementIdempotencyKey,
    type InventoryProductItem,
} from '@/components/workspace/inventory-types';
import { postJson } from '@/lib/csrf-fetch';
import { cn } from '@/lib/utils';

type MovementMode = 'stock_in' | 'adjust';
type AdjustType = 'adjustment' | 'damage_shrinkage' | 'return_in';

type StockMovementDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    product: InventoryProductItem | null;
    initialMode: MovementMode;
    currency: string;
    canManage: boolean;
    onRecorded: (product: InventoryProductItem) => void;
};

export function StockMovementDialog({
    open,
    onOpenChange,
    product,
    initialMode,
    currency,
    canManage,
    onRecorded,
}: StockMovementDialogProps) {
    const [mode, setMode] = useState<MovementMode>(initialMode);
    const [adjustType, setAdjustType] = useState<AdjustType>('adjustment');
    const [direction, setDirection] = useState<'add' | 'deduct'>('deduct');
    const [quantity, setQuantity] = useState('1');
    const [unitCost, setUnitCost] = useState('');
    const [notes, setNotes] = useState('');
    const [idempotencyKey, setIdempotencyKey] = useState('');
    const [errors, setErrors] = useState<Record<string, string[]>>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (open && product) {
            setMode(initialMode);
            setAdjustType('adjustment');
            setDirection('deduct');
            setQuantity('1');
            setUnitCost(
                canManage &&
                    product.costPriceCentavos !== null &&
                    product.costPriceCentavos > 0
                    ? formatCentavosInput(product.costPriceCentavos)
                    : '',
            );
            setNotes('');
            setIdempotencyKey(generateMovementIdempotencyKey());
            setErrors({});
            setFormError(null);
        }
    }, [open, product, initialMode, canManage]);

    if (!product) {
        return null;
    }

    const parsedQty = Number.parseInt(quantity, 10);
    const validQty =
        Number.isFinite(parsedQty) && parsedQty >= 1 ? parsedQty : 0;

    const effectiveType = mode === 'stock_in' ? 'stock_in' : adjustType;
    const delta =
        mode === 'stock_in'
            ? validQty
            : adjustType === 'return_in'
              ? validQty
              : adjustType === 'damage_shrinkage'
                ? -validQty
                : direction === 'deduct'
                  ? -validQty
                  : validQty;

    const projected = product.stockOnHand + delta;
    const wouldGoNegative = validQty > 0 && projected < 0;
    const notesRequired =
        effectiveType === 'adjustment' || effectiveType === 'damage_shrinkage';

    const firstError = (key: string): string | null => errors[key]?.[0] ?? null;

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (validQty < 1 || wouldGoNegative) {
            return;
        }

        setSubmitting(true);
        setErrors({});
        setFormError(null);

        const payload: Record<string, unknown> = {
            type: effectiveType,
            quantity: validQty,
            idempotency_key: idempotencyKey,
            notes: notes.trim() || null,
        };

        if (effectiveType === 'adjustment') {
            payload.direction = direction;
        }

        if (mode === 'stock_in' && canManage && unitCost.trim() !== '') {
            payload.unit_cost = unitCost.trim();
        }

        const result = await postJson<{
            product: InventoryProductItem;
            message?: string;
        }>(recordMovement.url(product.id), payload);

        setSubmitting(false);

        if (!result.ok || !result.data?.product) {
            setErrors(result.errors);
            if (Object.keys(result.errors).length === 0) {
                setFormError(
                    result.message ||
                        'Could not record stock movement. Please try again.',
                );
            }
            return;
        }

        toast.success(result.data.message || 'Stock updated.');
        onRecorded(result.data.product);
        onOpenChange(false);
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-lg"
            >
                <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                    <SheetTitle className="truncate">
                        {mode === 'stock_in' ? 'Stock In' : 'Adjust Stock'}
                    </SheetTitle>
                    <SheetDescription className="truncate">
                        {product.name}
                    </SheetDescription>
                </SheetHeader>

                <form
                    onSubmit={handleSubmit}
                    className="flex min-h-0 flex-1 flex-col overflow-hidden"
                    noValidate
                >
                    <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4">
                        <div
                            role="tablist"
                            aria-label="Movement mode"
                            className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted/40 p-1"
                        >
                            <button
                                type="button"
                                role="tab"
                                aria-selected={mode === 'stock_in'}
                                onClick={() => {
                                    setMode('stock_in');
                                    setErrors({});
                                    setFormError(null);
                                }}
                                className={cn(
                                    'flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                                    mode === 'stock_in'
                                        ? 'bg-card text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <PackagePlus className="size-3.5" />
                                <span>Stock In</span>
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={mode === 'adjust'}
                                onClick={() => {
                                    setMode('adjust');
                                    setErrors({});
                                    setFormError(null);
                                }}
                                className={cn(
                                    'flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                                    mode === 'adjust'
                                        ? 'bg-card text-foreground shadow-xs'
                                        : 'text-muted-foreground hover:text-foreground',
                                )}
                            >
                                <SlidersHorizontal className="size-3.5" />
                                <span>Adjust / Damage</span>
                            </button>
                        </div>

                        {formError && (
                            <Alert variant="destructive">
                                <AlertDescription>{formError}</AlertDescription>
                            </Alert>
                        )}

                        {mode === 'adjust' && (
                            <div className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="movement-type">
                                        Movement Type
                                    </Label>
                                    <Select
                                        value={adjustType}
                                        onValueChange={(value) =>
                                            setAdjustType(value as AdjustType)
                                        }
                                    >
                                        <SelectTrigger id="movement-type">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent collisionPadding={8}>
                                            <SelectItem value="adjustment">
                                                Manual Adjustment
                                            </SelectItem>
                                            <SelectItem value="damage_shrinkage">
                                                Damage / Shrinkage
                                            </SelectItem>
                                            <SelectItem value="return_in">
                                                Customer Return
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                {adjustType === 'adjustment' && (
                                    <div className="space-y-1.5">
                                        <Label>Direction</Label>
                                        <div className="grid grid-cols-2 gap-2">
                                            <Button
                                                type="button"
                                                variant={
                                                    direction === 'add'
                                                        ? 'default'
                                                        : 'outline'
                                                }
                                                size="sm"
                                                onClick={() =>
                                                    setDirection('add')
                                                }
                                                className="cursor-pointer gap-1.5"
                                            >
                                                <Plus className="size-3.5" />
                                                <span>Add Stock</span>
                                            </Button>
                                            <Button
                                                type="button"
                                                variant={
                                                    direction === 'deduct'
                                                        ? 'destructive'
                                                        : 'outline'
                                                }
                                                size="sm"
                                                onClick={() =>
                                                    setDirection('deduct')
                                                }
                                                className="cursor-pointer gap-1.5"
                                            >
                                                <Minus className="size-3.5" />
                                                <span>Deduct Stock</span>
                                            </Button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div
                                className={cn(
                                    'min-w-0 space-y-1.5',
                                    !(mode === 'stock_in' && canManage) &&
                                        'sm:col-span-2',
                                )}
                            >
                                <Label htmlFor="movement-quantity">
                                    Quantity ({product.unit}){' '}
                                    <span className="text-destructive">*</span>
                                </Label>
                                <Input
                                    id="movement-quantity"
                                    type="number"
                                    min="1"
                                    max="1000000"
                                    step="1"
                                    inputMode="numeric"
                                    value={quantity}
                                    onChange={(e) =>
                                        setQuantity(e.target.value)
                                    }
                                    className="tabular-nums"
                                    autoFocus
                                    required
                                />
                                {firstError('quantity') && (
                                    <p className="text-xs text-destructive">
                                        {firstError('quantity')}
                                    </p>
                                )}
                            </div>

                            {mode === 'stock_in' && canManage && (
                                <div className="min-w-0 space-y-1.5">
                                    <Label htmlFor="movement-unit-cost">
                                        Unit Cost ({currency})
                                    </Label>
                                    <Input
                                        id="movement-unit-cost"
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        max="9999999.99"
                                        inputMode="decimal"
                                        value={unitCost}
                                        onChange={(e) =>
                                            setUnitCost(e.target.value)
                                        }
                                        placeholder="Optional"
                                        className="tabular-nums"
                                    />
                                    {firstError('unit_cost') && (
                                        <p className="text-xs text-destructive">
                                            {firstError('unit_cost')}
                                        </p>
                                    )}
                                </div>
                            )}
                        </div>

                        <div
                            className={cn(
                                'flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-sm',
                                wouldGoNegative
                                    ? 'border-destructive/50 bg-destructive/10 text-destructive'
                                    : 'border-border/80 bg-muted/35 text-foreground',
                            )}
                        >
                            <div className="flex flex-wrap items-center gap-2 tabular-nums">
                                <span className="text-muted-foreground">
                                    Current:{' '}
                                    <strong className="text-foreground">
                                        {product.stockOnHand} {product.unit}
                                    </strong>
                                </span>
                                <ArrowRight
                                    aria-hidden="true"
                                    className="size-3.5 text-muted-foreground"
                                />
                                <span>
                                    New Stock:{' '}
                                    <strong
                                        className={cn(
                                            wouldGoNegative
                                                ? 'text-destructive'
                                                : delta > 0
                                                  ? 'text-emerald-600 dark:text-emerald-400'
                                                  : 'text-amber-600 dark:text-amber-400',
                                        )}
                                    >
                                        {projected} {product.unit}
                                    </strong>
                                </span>
                            </div>
                            {validQty > 0 && (
                                <span
                                    className={cn(
                                        'text-xs font-semibold tabular-nums',
                                        delta > 0
                                            ? 'text-emerald-600 dark:text-emerald-400'
                                            : 'text-rose-600 dark:text-rose-400',
                                    )}
                                >
                                    {delta > 0 ? `+${delta}` : delta}
                                </span>
                            )}
                        </div>

                        {wouldGoNegative && (
                            <p className="flex items-start gap-1.5 text-xs text-destructive">
                                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                                <span>
                                    Cannot reduce stock below 0. Only{' '}
                                    {product.stockOnHand} {product.unit} on
                                    hand.
                                </span>
                            </p>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="movement-notes">
                                {notesRequired ? (
                                    <>
                                        Reason / Notes{' '}
                                        <span className="text-destructive">
                                            *
                                        </span>
                                    </>
                                ) : (
                                    'Notes (optional)'
                                )}
                            </Label>
                            <Textarea
                                id="movement-notes"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                rows={2}
                                maxLength={500}
                                required={notesRequired}
                                placeholder={
                                    mode === 'stock_in'
                                        ? 'e.g. Supplier delivery, DR #1042'
                                        : 'e.g. Physical count correction or damaged packaging'
                                }
                            />
                            {firstError('notes') && (
                                <p className="text-xs text-destructive">
                                    {firstError('notes')}
                                </p>
                            )}
                        </div>
                    </div>

                    <SheetFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/70 px-5 py-3.5 sm:flex-row sm:justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            disabled={submitting}
                            className="cursor-pointer"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={
                                submitting || validQty < 1 || wouldGoNegative
                            }
                            className="cursor-pointer gap-1.5"
                        >
                            {submitting && (
                                <Loader2 className="size-4 animate-spin" />
                            )}
                            <span>
                                {mode === 'stock_in'
                                    ? 'Record Stock In'
                                    : 'Save Adjustment'}
                            </span>
                        </Button>
                    </SheetFooter>
                </form>
            </SheetContent>
        </Sheet>
    );
}
