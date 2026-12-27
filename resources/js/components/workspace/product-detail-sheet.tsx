import {
    AlertCircle,
    Check,
    Copy,
    ExternalLink,
    History,
    PackagePlus,
    Pencil,
    RefreshCw,
    SlidersHorizontal,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { preview as previewProduct } from '@/actions/App/Http/Controllers/Workspace/InventoryController';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import {
    getMovementTypeMeta,
    getStockStatusMeta,
    type InventoryProductItem,
    type InventoryProductPreview,
} from '@/components/workspace/inventory-types';
import { cn } from '@/lib/utils';

type ProductDetailSheetProps = {
    productId: string | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    currency: string;
    canManage: boolean;
    refreshKey: number;
    onRequestStockMovement: (
        product: InventoryProductItem,
        mode: 'stock_in' | 'adjust',
    ) => void;
    onRequestEdit: (product: InventoryProductItem) => void;
};

export function ProductDetailSheet({
    productId,
    open,
    onOpenChange,
    currency,
    canManage,
    refreshKey,
    onRequestStockMovement,
    onRequestEdit,
}: ProductDetailSheetProps) {
    const [data, setData] = useState<InventoryProductPreview | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [copiedField, setCopiedField] = useState<string | null>(null);

    const loadPreview = useCallback((id: string, signal?: AbortSignal) => {
        setLoading(true);
        setError(null);

        fetch(previewProduct.url(id), {
            headers: {
                Accept: 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
            },
            credentials: 'same-origin',
            signal,
        })
            .then(async (response) => {
                if (!response.ok) {
                    throw new Error('Could not load product details.');
                }
                return (await response.json()) as InventoryProductPreview;
            })
            .then((payload) => {
                setData(payload);
                setLoading(false);
            })
            .catch((err: unknown) => {
                if (err instanceof DOMException && err.name === 'AbortError') {
                    return;
                }
                setError(
                    err instanceof Error
                        ? err.message
                        : 'Could not load product details.',
                );
                setLoading(false);
            });
    }, []);

    useEffect(() => {
        if (!open || !productId) {
            return;
        }

        const controller = new AbortController();
        loadPreview(productId, controller.signal);

        return () => controller.abort();
    }, [open, productId, refreshKey, loadPreview]);

    const copyValue = async (label: string, value: string) => {
        try {
            await navigator.clipboard.writeText(value);
            setCopiedField(label);
            toast.success(`${label} copied.`);
            window.setTimeout(() => setCopiedField(null), 1500);
        } catch {
            toast.error(`Could not copy ${label}.`);
        }
    };

    const product = data?.product ?? null;
    const movements = data?.movements ?? [];
    const statusMeta = product ? getStockStatusMeta(product.stockStatus) : null;

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-lg"
            >
                <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                    <div className="flex flex-wrap items-center gap-2">
                        <SheetTitle className="text-base">
                            {loading && !product
                                ? 'Loading product…'
                                : (product?.name ?? 'Product Details')}
                        </SheetTitle>
                        {product && statusMeta && (
                            <Badge
                                variant="outline"
                                className={cn(
                                    'rounded-full text-[11px] font-medium',
                                    statusMeta.className,
                                )}
                            >
                                {statusMeta.label}
                            </Badge>
                        )}
                        {product && !product.isActive && (
                            <Badge
                                variant="outline"
                                className="rounded-full text-[11px]"
                            >
                                Inactive
                            </Badge>
                        )}
                    </div>
                    <SheetDescription>
                        {product?.category
                            ? `${product.category} · Stock balance and movement ledger`
                            : 'Stock balance and movement ledger'}
                    </SheetDescription>
                </SheetHeader>

                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                    {error && (
                        <Alert variant="destructive" className="mb-4">
                            <AlertCircle className="size-4" />
                            <AlertDescription className="flex items-center justify-between gap-2">
                                <span>{error}</span>
                                {productId && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="xs"
                                        onClick={() => loadPreview(productId)}
                                        className="cursor-pointer gap-1"
                                    >
                                        <RefreshCw className="size-3" />
                                        Retry
                                    </Button>
                                )}
                            </AlertDescription>
                        </Alert>
                    )}

                    {loading && !product && (
                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-3">
                                <Skeleton className="h-20 rounded-lg" />
                                <Skeleton className="h-20 rounded-lg" />
                            </div>
                            <Skeleton className="h-9 w-full rounded-lg" />
                            <Skeleton className="h-16 w-full rounded-lg" />
                            <Skeleton className="h-16 w-full rounded-lg" />
                            <Skeleton className="h-16 w-full rounded-lg" />
                        </div>
                    )}

                    {product && (
                        <div className="space-y-5">
                            {product.imageUrl && (
                                <div className="group relative overflow-hidden rounded-xl border border-border/80 bg-muted/30">
                                    <img
                                        src={product.imageUrl}
                                        alt={product.name}
                                        className="aspect-[16/10] w-full object-cover"
                                    />
                                    {statusMeta && (
                                        <Badge
                                            variant="outline"
                                            className={cn(
                                                'absolute top-2.5 left-2.5 rounded-full bg-card/90 text-[11px] font-medium shadow-xs backdrop-blur-sm',
                                                statusMeta.className,
                                            )}
                                        >
                                            {statusMeta.label}
                                        </Badge>
                                    )}
                                    <a
                                        href={product.imageUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label="Open full product image"
                                        className="absolute right-2.5 bottom-2.5 inline-flex size-8 items-center justify-center rounded-lg border border-border/70 bg-card/90 text-foreground shadow-xs backdrop-blur-sm transition-colors hover:bg-card"
                                    >
                                        <ExternalLink className="size-3.5" />
                                    </a>
                                </div>
                            )}

                            {(product.sku || product.barcode) && (
                                <div className="flex flex-wrap gap-2">
                                    {product.sku && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                copyValue('SKU', product.sku!)
                                            }
                                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1 font-mono text-xs text-foreground transition-colors hover:bg-muted"
                                        >
                                            <span className="font-sans text-muted-foreground">
                                                SKU:
                                            </span>
                                            <span>{product.sku}</span>
                                            {copiedField === 'SKU' ? (
                                                <Check className="size-3 text-emerald-600 dark:text-emerald-400" />
                                            ) : (
                                                <Copy className="size-3 text-muted-foreground" />
                                            )}
                                        </button>
                                    )}
                                    {product.barcode && (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                copyValue(
                                                    'Barcode',
                                                    product.barcode!,
                                                )
                                            }
                                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1 font-mono text-xs text-foreground transition-colors hover:bg-muted"
                                        >
                                            <span className="font-sans text-muted-foreground">
                                                Barcode:
                                            </span>
                                            <span>{product.barcode}</span>
                                            {copiedField === 'Barcode' ? (
                                                <Check className="size-3 text-emerald-600 dark:text-emerald-400" />
                                            ) : (
                                                <Copy className="size-3 text-muted-foreground" />
                                            )}
                                        </button>
                                    )}
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-3">
                                <div className="rounded-lg border border-border/80 bg-muted/25 p-3">
                                    <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                        Stock on Hand
                                    </p>
                                    <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                                        {product.trackInventory
                                            ? `${product.stockOnHand} ${product.unit}`
                                            : 'Untracked'}
                                    </p>
                                    {product.trackInventory && (
                                        <p className="text-[11px] text-muted-foreground tabular-nums">
                                            Low alert at{' '}
                                            {product.lowStockThreshold}{' '}
                                            {product.unit}
                                        </p>
                                    )}
                                </div>

                                <div className="rounded-lg border border-border/80 bg-muted/25 p-3">
                                    <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                        Selling Price
                                    </p>
                                    <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                                        {formatMinorAmount(
                                            product.sellingPriceCentavos,
                                            currency,
                                        )}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                        per {product.unit}
                                    </p>
                                </div>

                                {canManage &&
                                    product.costPriceCentavos !== null && (
                                        <>
                                            <div className="rounded-lg border border-border/80 bg-muted/25 p-3">
                                                <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                                    Cost Price
                                                </p>
                                                <p className="mt-1 text-base font-semibold text-foreground tabular-nums">
                                                    {formatMinorAmount(
                                                        product.costPriceCentavos,
                                                        currency,
                                                    )}
                                                </p>
                                            </div>
                                            <div className="rounded-lg border border-border/80 bg-muted/25 p-3">
                                                <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                                    Unit Margin
                                                </p>
                                                <p className="mt-1 text-base font-semibold text-foreground tabular-nums">
                                                    {formatMinorAmount(
                                                        product.marginCentavos ??
                                                            0,
                                                        currency,
                                                    )}
                                                </p>
                                                {product.marginPercent !==
                                                    null && (
                                                    <p className="text-[11px] text-muted-foreground tabular-nums">
                                                        {product.marginPercent.toFixed(
                                                            1,
                                                        )}
                                                        % margin
                                                    </p>
                                                )}
                                            </div>
                                        </>
                                    )}
                            </div>

                            <div className="flex flex-wrap gap-2">
                                {product.trackInventory && (
                                    <>
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={() =>
                                                onRequestStockMovement(
                                                    product,
                                                    'stock_in',
                                                )
                                            }
                                            className="cursor-pointer gap-1.5"
                                        >
                                            <PackagePlus className="size-3.5" />
                                            <span>Stock In</span>
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() =>
                                                onRequestStockMovement(
                                                    product,
                                                    'adjust',
                                                )
                                            }
                                            className="cursor-pointer gap-1.5"
                                        >
                                            <SlidersHorizontal className="size-3.5" />
                                            <span>Adjust</span>
                                        </Button>
                                    </>
                                )}
                                {canManage && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => onRequestEdit(product)}
                                        className="cursor-pointer gap-1.5"
                                    >
                                        <Pencil className="size-3.5" />
                                        <span>Edit</span>
                                    </Button>
                                )}
                            </div>

                            {product.notes && (
                                <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
                                    <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                                        Notes
                                    </p>
                                    <p className="mt-1 text-xs leading-relaxed whitespace-pre-wrap break-words text-foreground">
                                        {product.notes}
                                    </p>
                                </div>
                            )}

                            <Separator />

                            <div className="space-y-3">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                                        <History className="size-4 text-muted-foreground" />
                                        <span>Stock Movement History</span>
                                    </div>
                                    <span className="text-xs text-muted-foreground tabular-nums">
                                        {movements.length}{' '}
                                        {movements.length === 1
                                            ? 'entry'
                                            : 'entries'}
                                    </span>
                                </div>

                                {movements.length === 0 ? (
                                    <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
                                        No stock movements recorded yet.
                                    </p>
                                ) : (
                                    <div className="divide-y divide-dashed divide-border/80 rounded-lg border border-border/80">
                                        {movements.map((movement) => {
                                            const typeMeta =
                                                getMovementTypeMeta(
                                                    movement.type,
                                                );
                                            const isPositive =
                                                movement.quantityDelta > 0;
                                            return (
                                                <div
                                                    key={movement.id}
                                                    className="flex flex-col gap-1.5 px-3.5 py-3 text-xs"
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <Badge
                                                                variant="outline"
                                                                className={cn(
                                                                    'rounded-full text-[10px] font-medium',
                                                                    typeMeta.className,
                                                                )}
                                                            >
                                                                {typeMeta.label}
                                                            </Badge>
                                                            <span className="text-muted-foreground tabular-nums">
                                                                Bal:{' '}
                                                                <strong className="text-foreground">
                                                                    {
                                                                        movement.balanceAfter
                                                                    }{' '}
                                                                    {
                                                                        product.unit
                                                                    }
                                                                </strong>
                                                            </span>
                                                        </div>
                                                        <span
                                                            className={cn(
                                                                'shrink-0 font-mono text-xs font-semibold tabular-nums',
                                                                isPositive
                                                                    ? 'text-emerald-600 dark:text-emerald-400'
                                                                    : 'text-rose-600 dark:text-rose-400',
                                                            )}
                                                        >
                                                            {isPositive
                                                                ? `+${movement.quantityDelta}`
                                                                : movement.quantityDelta}
                                                        </span>
                                                    </div>

                                                    {movement.notes && (
                                                        <p className="leading-snug text-foreground/90">
                                                            {movement.notes}
                                                        </p>
                                                    )}

                                                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                                                        <span>
                                                            {movement.actorName ??
                                                                'System'}
                                                            {canManage &&
                                                                movement.unitCostCentavos !==
                                                                    null &&
                                                                ` · ${formatMinorAmount(movement.unitCostCentavos, currency)}/${product.unit}`}
                                                        </span>
                                                        <FormattedTimestamp
                                                            iso={
                                                                movement.occurredAt
                                                            }
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </SheetContent>
        </Sheet>
    );
}
