import { Head, router, setLayoutProps } from '@inertiajs/react';
import {
    AlertTriangle,
    Archive,
    History,
    MoreHorizontal,
    Package,
    PackagePlus,
    PackageX,
    Pencil,
    Plus,
    Power,
    SlidersHorizontal,
    Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
    destroy as destroyProduct,
    index as inventoryIndex,
    update as updateProduct,
} from '@/actions/App/Http/Controllers/Workspace/InventoryController';
import {
    TableActiveFilters,
    type ActiveFilterChip,
} from '@/components/data-table/table-active-filters';
import { TableFilterBar } from '@/components/data-table/table-filter-bar';
import { TablePaginationBar } from '@/components/data-table/table-pagination-bar';
import { useTableDensity } from '@/components/data-table/use-table-density';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { EmptyState } from '@/components/workspace/empty-state';
import { formatMinorAmount } from '@/components/workspace/format-money';
import {
    getStockStatusMeta,
    type InventoryKpis,
    type InventoryProductItem,
    type InventoryStatusFilter,
} from '@/components/workspace/inventory-types';
import { ProductDetailSheet } from '@/components/workspace/product-detail-sheet';
import { ProductFormDialog } from '@/components/workspace/product-form-dialog';
import { StockMovementDialog } from '@/components/workspace/stock-movement-dialog';
import { deleteJson, patchJson } from '@/lib/csrf-fetch';
import { isInteractiveRowClick } from '@/lib/row-click';
import { cn } from '@/lib/utils';

type InventoryIndexProps = {
    filters: {
        search: string;
        category: string;
        status: InventoryStatusFilter;
        perPage: number;
    };
    kpis: InventoryKpis;
    categories: string[];
    currency: string;
    timezone: string;
    canManage: boolean;
    products: {
        data: InventoryProductItem[];
        currentPage: number;
        lastPage: number;
        perPage: number;
        total: number;
        from: number | null;
        to: number | null;
        prevPageUrl: string | null;
        nextPageUrl: string | null;
    };
};

const STATUS_TABS: Array<{ key: InventoryStatusFilter; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'low_stock', label: 'Low Stock' },
    { key: 'out_of_stock', label: 'Out of Stock' },
    { key: 'untracked', label: 'Untracked' },
    { key: 'inactive', label: 'Inactive' },
];

function computeStockBar(product: InventoryProductItem): {
    percent: number;
    trackClass: string;
    fillClass: string;
    caption: string;
} {
    if (product.stockStatus === 'out_of_stock') {
        return {
            percent: 0,
            trackClass: 'bg-rose-500/20',
            fillClass: 'bg-rose-500',
            caption:
                product.stockOnHand < 0
                    ? `${product.stockOnHand} ${product.unit} (negative)`
                    : 'Out of stock',
        };
    }

    if (product.stockStatus === 'low_stock') {
        const threshold = Math.max(product.lowStockThreshold, 1);
        const percent = Math.max(
            14,
            Math.min(
                45,
                Math.round((product.stockOnHand / (threshold * 2)) * 100),
            ),
        );
        return {
            percent,
            trackClass: 'bg-amber-500/20',
            fillClass: 'bg-amber-500',
            caption: `${product.stockOnHand} ${product.unit} low stock`,
        };
    }

    const base = Math.max(product.lowStockThreshold * 4, 10);
    const percent = Math.max(
        58,
        Math.min(100, Math.round((product.stockOnHand / base) * 100)),
    );
    return {
        percent,
        trackClass: 'bg-emerald-500/20',
        fillClass: 'bg-emerald-500',
        caption: `${product.stockOnHand} ${product.unit} in stock`,
    };
}

export default function InventoryIndex({
    filters,
    kpis,
    categories,
    currency,
    canManage,
    products,
}: InventoryIndexProps) {
    const { isDense } = useTableDensity();
    const [search, setSearch] = useState(filters.search);
    const [isFiltering, setIsFiltering] = useState(false);

    // Sibling drawers/modals
    const [selectedProductId, setSelectedProductId] = useState<string | null>(
        null,
    );
    const [sheetOpen, setSheetOpen] = useState(false);
    const [sheetRefreshKey, setSheetRefreshKey] = useState(0);
    const [reopenSheetAfterModal, setReopenSheetAfterModal] = useState(false);

    const [formOpen, setFormOpen] = useState(false);
    const [editingProduct, setEditingProduct] =
        useState<InventoryProductItem | null>(null);

    const [movementOpen, setMovementOpen] = useState(false);
    const [movementProduct, setMovementProduct] =
        useState<InventoryProductItem | null>(null);
    const [movementMode, setMovementMode] = useState<'stock_in' | 'adjust'>(
        'stock_in',
    );

    const [archivingProduct, setArchivingProduct] =
        useState<InventoryProductItem | null>(null);
    const [isArchiving, setIsArchiving] = useState(false);

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [{ title: 'Inventory', href: inventoryIndex().url }],
        });
    }, []);

    useEffect(() => {
        setSearch(filters.search);
    }, [filters.search]);

    const applyFilters = useCallback(
        (next: Partial<typeof filters>) => {
            const merged = {
                search: next.search ?? filters.search,
                category: next.category ?? filters.category,
                status: next.status ?? filters.status,
                per_page: next.perPage ?? filters.perPage,
            };

            const query: Record<string, string | number> = {};
            if (merged.search.trim() !== '') {
                query.search = merged.search.trim();
            }
            if (merged.category !== 'all') {
                query.category = merged.category;
            }
            if (merged.status !== 'all') {
                query.status = merged.status;
            }
            if (merged.per_page !== 25) {
                query.per_page = merged.per_page;
            }

            setIsFiltering(true);
            router.get(inventoryIndex().url, query, {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onFinish: () => setIsFiltering(false),
            });
        },
        [filters],
    );

    const handleDebouncedSearch = useCallback(
        (value: string) => {
            applyFilters({ search: value });
        },
        [applyFilters],
    );

    const handleOpenDetail = (productId: string) => {
        setSelectedProductId(productId);
        setSheetOpen(true);
    };

    const handleOpenCreate = () => {
        setEditingProduct(null);
        setReopenSheetAfterModal(false);
        setFormOpen(true);
    };

    const handleOpenEdit = (
        product: InventoryProductItem,
        fromSheet = false,
    ) => {
        if (fromSheet) {
            setSheetOpen(false);
            setReopenSheetAfterModal(true);
        } else {
            setReopenSheetAfterModal(false);
        }
        setEditingProduct(product);
        setFormOpen(true);
    };

    const handleOpenMovement = (
        product: InventoryProductItem,
        mode: 'stock_in' | 'adjust',
        fromSheet = false,
    ) => {
        if (fromSheet) {
            setSheetOpen(false);
            setReopenSheetAfterModal(true);
        } else {
            setReopenSheetAfterModal(false);
        }
        setMovementProduct(product);
        setMovementMode(mode);
        setMovementOpen(true);
    };

    const handleAfterMutation = (updatedProduct: InventoryProductItem) => {
        setSelectedProductId(updatedProduct.id);
        setSheetRefreshKey((k) => k + 1);
        router.reload({ preserveUrl: true });
        if (reopenSheetAfterModal) {
            setReopenSheetAfterModal(false);
            setSheetOpen(true);
        }
    };

    const handleToggleActive = async (product: InventoryProductItem) => {
        const result = await patchJson<{
            product: InventoryProductItem;
            message?: string;
        }>(updateProduct.url(product.id), { is_active: !product.isActive });

        if (!result.ok) {
            toast.error(result.message || 'Could not update product status.');
            return;
        }

        toast.success(
            product.isActive
                ? `${product.name} marked inactive.`
                : `${product.name} reactivated.`,
        );
        setSheetRefreshKey((k) => k + 1);
        router.reload({ preserveUrl: true });
    };

    const handleConfirmArchive = async () => {
        if (!archivingProduct) {
            return;
        }

        setIsArchiving(true);
        const result = await deleteJson<{ message?: string }>(
            destroyProduct.url(archivingProduct.id),
        );
        setIsArchiving(false);

        if (!result.ok) {
            toast.error(result.message || 'Could not archive product.');
            return;
        }

        toast.success(result.data?.message || 'Product archived.');
        if (selectedProductId === archivingProduct.id) {
            setSheetOpen(false);
            setSelectedProductId(null);
        }
        setArchivingProduct(null);
        router.reload({ preserveUrl: true });
    };

    const activeChips: ActiveFilterChip[] = [];
    if (filters.search) {
        activeChips.push({
            key: 'search',
            label: 'Search',
            value: filters.search,
            onRemove: () => {
                setSearch('');
                applyFilters({ search: '' });
            },
        });
    }
    if (filters.category !== 'all') {
        activeChips.push({
            key: 'category',
            label: 'Category',
            value: filters.category,
            onRemove: () => applyFilters({ category: 'all' }),
        });
    }
    if (filters.status !== 'all') {
        const tabLabel =
            STATUS_TABS.find((t) => t.key === filters.status)?.label ??
            filters.status;
        activeChips.push({
            key: 'status',
            label: 'Status',
            value: tabLabel,
            onRemove: () => applyFilters({ status: 'all' }),
        });
    }

    const hasActiveFilters = activeChips.length > 0;

    return (
        <>
            <Head title="Inventory" />

            <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 p-4 md:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                        <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                            Inventory
                        </h1>
                        <p className="text-sm text-muted-foreground">
                            Manage retail products, scan barcodes, and track
                            every stock change in an append-only ledger.
                        </p>
                    </div>
                    {canManage && (
                        <Button
                            type="button"
                            onClick={handleOpenCreate}
                            data-tour="inventory-add-product"
                            className="w-full cursor-pointer gap-1.5 sm:w-auto"
                        >
                            <Plus className="size-4" />
                            <span>Add Product</span>
                        </Button>
                    )}
                </div>

                <div
                    data-tour="inventory-kpis"
                    className="grid grid-cols-2 gap-3 lg:grid-cols-4"
                >
                    <Card className="border-border/80 py-0 shadow-xs">
                        <CardContent className="flex items-start justify-between gap-2 p-4">
                            <div className="min-w-0 space-y-1">
                                <p className="text-xs font-medium text-muted-foreground">
                                    Active Products
                                </p>
                                <p className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                                    {kpis.activeProducts}
                                </p>
                            </div>
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <Package className="size-4" />
                            </span>
                        </CardContent>
                    </Card>

                    <Card
                        onClick={() => applyFilters({ status: 'low_stock' })}
                        className="cursor-pointer border-border/80 py-0 shadow-xs transition-colors hover:border-amber-500/40"
                    >
                        <CardContent className="flex items-start justify-between gap-2 p-4">
                            <div className="min-w-0 space-y-1">
                                <p className="text-xs font-medium text-muted-foreground">
                                    Low Stock
                                </p>
                                <p
                                    className={cn(
                                        'text-2xl font-semibold tracking-tight tabular-nums',
                                        kpis.lowStock > 0
                                            ? 'text-amber-600 dark:text-amber-400'
                                            : 'text-foreground',
                                    )}
                                >
                                    {kpis.lowStock}
                                </p>
                            </div>
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/12 text-amber-600 dark:text-amber-400">
                                <AlertTriangle className="size-4" />
                            </span>
                        </CardContent>
                    </Card>

                    <Card
                        onClick={() => applyFilters({ status: 'out_of_stock' })}
                        className="cursor-pointer border-border/80 py-0 shadow-xs transition-colors hover:border-rose-500/40"
                    >
                        <CardContent className="flex items-start justify-between gap-2 p-4">
                            <div className="min-w-0 space-y-1">
                                <p className="text-xs font-medium text-muted-foreground">
                                    Out of Stock
                                </p>
                                <p
                                    className={cn(
                                        'text-2xl font-semibold tracking-tight tabular-nums',
                                        kpis.outOfStock > 0
                                            ? 'text-rose-600 dark:text-rose-400'
                                            : 'text-foreground',
                                    )}
                                >
                                    {kpis.outOfStock}
                                </p>
                            </div>
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-rose-500/12 text-rose-600 dark:text-rose-400">
                                <PackageX className="size-4" />
                            </span>
                        </CardContent>
                    </Card>

                    <Card className="border-border/80 py-0 shadow-xs">
                        <CardContent className="flex items-start justify-between gap-2 p-4">
                            <div className="min-w-0 space-y-1">
                                <p className="text-xs font-medium text-muted-foreground">
                                    Retail Stock Value
                                </p>
                                <p className="truncate text-lg font-semibold tracking-tight text-foreground tabular-nums sm:text-xl">
                                    {formatMinorAmount(
                                        kpis.retailValueCentavos,
                                        currency,
                                    )}
                                </p>
                                {canManage &&
                                    kpis.costValueCentavos !== null && (
                                        <p className="truncate text-[11px] text-muted-foreground tabular-nums">
                                            Cost:{' '}
                                            {formatMinorAmount(
                                                kpis.costValueCentavos,
                                                currency,
                                            )}
                                        </p>
                                    )}
                            </div>
                            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                                <Wallet className="size-4" />
                            </span>
                        </CardContent>
                    </Card>
                </div>

                <div
                    data-tour="inventory-status-tabs"
                    className="flex flex-wrap items-center gap-1.5"
                >
                    {STATUS_TABS.map((tab) => {
                        const isActive = filters.status === tab.key;
                        const count = kpis.counts[tab.key];
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() =>
                                    applyFilters({ status: tab.key })
                                }
                                className={cn(
                                    'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                                    isActive
                                        ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                                        : 'border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                                )}
                            >
                                <span>{tab.label}</span>
                                <span
                                    className={cn(
                                        'rounded-full px-1.5 py-0.5 text-[10px] leading-none font-semibold tabular-nums',
                                        isActive
                                            ? 'bg-primary-foreground/20 text-primary-foreground'
                                            : 'bg-muted text-muted-foreground',
                                    )}
                                >
                                    {count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                <Card
                    data-tour="inventory-catalog-card"
                    className="overflow-hidden border-border/80 py-0 shadow-xs"
                >
                    <div
                        data-tour="inventory-search-bar"
                        className="space-y-3 border-b border-border/70 px-4 py-3"
                    >
                        <TableFilterBar
                            searchValue={search}
                            onSearchChange={setSearch}
                            onDebouncedSearch={handleDebouncedSearch}
                            searchPlaceholder="Search name, SKU, or scan barcode…"
                            searchAriaLabel="Search products by name, SKU, or barcode"
                            isLoading={isFiltering}
                        >
                            <Select
                                value={filters.category}
                                onValueChange={(value) =>
                                    applyFilters({ category: value })
                                }
                            >
                                <SelectTrigger className="h-9 w-full sm:w-[190px]">
                                    <SelectValue placeholder="All categories" />
                                </SelectTrigger>
                                <SelectContent collisionPadding={8}>
                                    <SelectItem value="all">
                                        All categories
                                    </SelectItem>
                                    {categories.map((category) => (
                                        <SelectItem
                                            key={category}
                                            value={category}
                                        >
                                            {category}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </TableFilterBar>

                        <TableActiveFilters
                            filters={activeChips}
                            totalResults={products.total}
                            onClearAll={() => {
                                setSearch('');
                                applyFilters({
                                    search: '',
                                    category: 'all',
                                    status: 'all',
                                });
                            }}
                        />
                    </div>

                    {products.data.length === 0 ? (
                        <EmptyState
                            icon={Package}
                            title={
                                hasActiveFilters
                                    ? 'No matching products'
                                    : 'No products yet'
                            }
                            description={
                                hasActiveFilters
                                    ? 'Try clearing your search or changing the active filters.'
                                    : 'Add your first retail product to start tracking inventory balances and stock movements.'
                            }
                            action={
                                !hasActiveFilters && canManage ? (
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={handleOpenCreate}
                                        className="cursor-pointer gap-1.5"
                                    >
                                        <Plus className="size-4" />
                                        <span>Add Product</span>
                                    </Button>
                                ) : hasActiveFilters ? (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => {
                                            setSearch('');
                                            applyFilters({
                                                search: '',
                                                category: 'all',
                                                status: 'all',
                                            });
                                        }}
                                        className="cursor-pointer"
                                    >
                                        Clear filters
                                    </Button>
                                ) : undefined
                            }
                        />
                    ) : (
                        <>
                            {/* Desktop Table */}
                            <div className="hidden overflow-x-auto md:block">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="border-b border-border/70 bg-muted/30 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                                            <th className="px-4 py-2.5">
                                                Product
                                            </th>
                                            <th className="px-4 py-2.5">
                                                Stock
                                            </th>
                                            <th className="px-4 py-2.5 text-right">
                                                Price
                                            </th>
                                            <th className="px-4 py-2.5 text-right">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
                                        {products.data.map((product) => {
                                            const statusMeta =
                                                getStockStatusMeta(
                                                    product.stockStatus,
                                                );
                                            const cellPad = isDense
                                                ? 'px-4 py-2'
                                                : 'px-4 py-3';
                                            return (
                                                <tr
                                                    key={product.id}
                                                    onClick={(event) => {
                                                        if (
                                                            isInteractiveRowClick(
                                                                event,
                                                            )
                                                        ) {
                                                            return;
                                                        }
                                                        handleOpenDetail(
                                                            product.id,
                                                        );
                                                    }}
                                                    className="cursor-pointer transition-colors hover:bg-muted/35"
                                                >
                                                    <td
                                                        className={cn(
                                                            cellPad,
                                                            'min-w-[240px]',
                                                        )}
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-muted/40">
                                                                {product.imageThumbUrl ||
                                                                product.imageUrl ? (
                                                                    <img
                                                                        src={
                                                                            (product.imageThumbUrl ||
                                                                                product.imageUrl)!
                                                                        }
                                                                        alt={
                                                                            product.name
                                                                        }
                                                                        loading="lazy"
                                                                        className="size-full object-cover"
                                                                    />
                                                                ) : (
                                                                    <Package className="size-4 text-muted-foreground/70" />
                                                                )}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    <span className="font-medium text-foreground">
                                                                        {
                                                                            product.name
                                                                        }
                                                                    </span>
                                                                    {product.category && (
                                                                        <span className="rounded-md border border-border/70 bg-muted/50 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                                                            {
                                                                                product.category
                                                                            }
                                                                        </span>
                                                                    )}
                                                                    {!product.isActive && (
                                                                        <Badge
                                                                            variant="outline"
                                                                            className="rounded-full text-[10px]"
                                                                        >
                                                                            Inactive
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                                {(product.sku ||
                                                                    product.barcode) && (
                                                                    <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                                                                        {[
                                                                            product.sku
                                                                                ? `SKU: ${product.sku}`
                                                                                : null,
                                                                            product.barcode
                                                                                ? `Barcode: ${product.barcode}`
                                                                                : null,
                                                                        ]
                                                                            .filter(
                                                                                Boolean,
                                                                            )
                                                                            .join(
                                                                                ' · ',
                                                                            )}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={cn(
                                                            cellPad,
                                                            'whitespace-nowrap',
                                                        )}
                                                    >
                                                        {product.trackInventory ? (
                                                            (() => {
                                                                const bar =
                                                                    computeStockBar(
                                                                        product,
                                                                    );
                                                                return (
                                                                    <div className="space-y-1.5">
                                                                        <div
                                                                            className={cn(
                                                                                'h-1.5 w-20 overflow-hidden rounded-full',
                                                                                bar.trackClass,
                                                                            )}
                                                                        >
                                                                            <div
                                                                                className={cn(
                                                                                    'h-full rounded-full transition-all',
                                                                                    bar.fillClass,
                                                                                )}
                                                                                style={{
                                                                                    width: `${bar.percent}%`,
                                                                                }}
                                                                            />
                                                                        </div>
                                                                        <p className="text-xs font-medium text-foreground tabular-nums">
                                                                            {
                                                                                bar.caption
                                                                            }
                                                                        </p>
                                                                    </div>
                                                                );
                                                            })()
                                                        ) : (
                                                            <Badge
                                                                variant="outline"
                                                                className={cn(
                                                                    'rounded-full text-[11px] font-medium',
                                                                    statusMeta.className,
                                                                )}
                                                            >
                                                                {
                                                                    statusMeta.label
                                                                }
                                                            </Badge>
                                                        )}
                                                    </td>
                                                    <td
                                                        className={cn(
                                                            cellPad,
                                                            'text-right whitespace-nowrap tabular-nums',
                                                        )}
                                                    >
                                                        <p className="font-semibold text-foreground">
                                                            {formatMinorAmount(
                                                                product.sellingPriceCentavos,
                                                                currency,
                                                            )}
                                                        </p>
                                                        {canManage &&
                                                            product.costPriceCentavos !==
                                                                null && (
                                                                <p className="text-[11px] text-muted-foreground">
                                                                    Cost{' '}
                                                                    {formatMinorAmount(
                                                                        product.costPriceCentavos,
                                                                        currency,
                                                                    )}
                                                                    {product.marginPercent !==
                                                                        null &&
                                                                        ` · ${product.marginPercent.toFixed(0)}%`}
                                                                </p>
                                                            )}
                                                    </td>
                                                    <td
                                                        className={cn(
                                                            cellPad,
                                                            'text-right whitespace-nowrap',
                                                        )}
                                                    >
                                                        <div className="inline-flex items-center justify-end gap-1.5">
                                                            {product.trackInventory && (
                                                                <>
                                                                    <Button
                                                                        type="button"
                                                                        variant="outline"
                                                                        size="xs"
                                                                        onClick={() =>
                                                                            handleOpenMovement(
                                                                                product,
                                                                                'stock_in',
                                                                            )
                                                                        }
                                                                        className="cursor-pointer gap-1"
                                                                    >
                                                                        <PackagePlus className="size-3.5" />
                                                                        <span>
                                                                            Stock
                                                                            In
                                                                        </span>
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="xs"
                                                                        onClick={() =>
                                                                            handleOpenMovement(
                                                                                product,
                                                                                'adjust',
                                                                            )
                                                                        }
                                                                        className="cursor-pointer gap-1"
                                                                    >
                                                                        <SlidersHorizontal className="size-3.5" />
                                                                        <span>
                                                                            Adjust
                                                                        </span>
                                                                    </Button>
                                                                </>
                                                            )}
                                                            <DropdownMenu>
                                                                <DropdownMenuTrigger
                                                                    asChild
                                                                >
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="icon-sm"
                                                                        aria-label={`More actions for ${product.name}`}
                                                                        className="cursor-pointer"
                                                                    >
                                                                        <MoreHorizontal className="size-4" />
                                                                    </Button>
                                                                </DropdownMenuTrigger>
                                                                <DropdownMenuContent align="end">
                                                                    <DropdownMenuItem
                                                                        onClick={() =>
                                                                            handleOpenDetail(
                                                                                product.id,
                                                                            )
                                                                        }
                                                                        className="cursor-pointer gap-2"
                                                                    >
                                                                        <History className="size-3.5" />
                                                                        <span>
                                                                            View
                                                                            History
                                                                        </span>
                                                                    </DropdownMenuItem>
                                                                    {canManage && (
                                                                        <>
                                                                            <DropdownMenuItem
                                                                                onClick={() =>
                                                                                    handleOpenEdit(
                                                                                        product,
                                                                                    )
                                                                                }
                                                                                className="cursor-pointer gap-2"
                                                                            >
                                                                                <Pencil className="size-3.5" />
                                                                                <span>
                                                                                    Edit
                                                                                </span>
                                                                            </DropdownMenuItem>
                                                                            <DropdownMenuItem
                                                                                onClick={() =>
                                                                                    handleToggleActive(
                                                                                        product,
                                                                                    )
                                                                                }
                                                                                className="cursor-pointer gap-2"
                                                                            >
                                                                                <Power className="size-3.5" />
                                                                                <span>
                                                                                    {product.isActive
                                                                                        ? 'Deactivate'
                                                                                        : 'Activate'}
                                                                                </span>
                                                                            </DropdownMenuItem>
                                                                            <DropdownMenuSeparator />
                                                                            <DropdownMenuItem
                                                                                onClick={() =>
                                                                                    setArchivingProduct(
                                                                                        product,
                                                                                    )
                                                                                }
                                                                                className="cursor-pointer gap-2 text-destructive focus:text-destructive"
                                                                            >
                                                                                <Archive className="size-3.5" />
                                                                                <span>
                                                                                    Archive
                                                                                </span>
                                                                            </DropdownMenuItem>
                                                                        </>
                                                                    )}
                                                                </DropdownMenuContent>
                                                            </DropdownMenu>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>

                            {/* Mobile Cards (375px friendly) */}
                            <div className="divide-y divide-dashed divide-border/80 md:hidden">
                                {products.data.map((product) => {
                                    const statusMeta = getStockStatusMeta(
                                        product.stockStatus,
                                    );
                                    return (
                                        <div
                                            key={product.id}
                                            onClick={(event) => {
                                                if (
                                                    isInteractiveRowClick(event)
                                                ) {
                                                    return;
                                                }
                                                handleOpenDetail(product.id);
                                            }}
                                            className="cursor-pointer space-y-2.5 p-4 transition-colors hover:bg-muted/35"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="flex min-w-0 items-start gap-3">
                                                    <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-muted/40">
                                                        {product.imageThumbUrl ||
                                                        product.imageUrl ? (
                                                            <img
                                                                src={
                                                                    (product.imageThumbUrl ||
                                                                        product.imageUrl)!
                                                                }
                                                                alt={
                                                                    product.name
                                                                }
                                                                loading="lazy"
                                                                className="size-full object-cover"
                                                            />
                                                        ) : (
                                                            <Package className="size-4 text-muted-foreground/70" />
                                                        )}
                                                    </div>
                                                    <div className="min-w-0 space-y-1">
                                                        <p className="truncate font-medium text-foreground">
                                                            {product.name}
                                                        </p>
                                                        <div
                                                            data-tour="inventory-status-tabs"
                                                            className="flex flex-wrap items-center gap-1.5"
                                                        >
                                                            {product.category && (
                                                                <span className="rounded-md border border-border/70 bg-muted/50 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                                                    {
                                                                        product.category
                                                                    }
                                                                </span>
                                                            )}
                                                            <Badge
                                                                variant="outline"
                                                                className={cn(
                                                                    'rounded-full text-[10px] font-medium',
                                                                    statusMeta.className,
                                                                )}
                                                            >
                                                                {
                                                                    statusMeta.label
                                                                }
                                                            </Badge>
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="shrink-0 text-right tabular-nums">
                                                    <p className="font-semibold text-foreground">
                                                        {formatMinorAmount(
                                                            product.sellingPriceCentavos,
                                                            currency,
                                                        )}
                                                    </p>
                                                    {product.trackInventory && (
                                                        <p className="text-xs text-muted-foreground">
                                                            {
                                                                product.stockOnHand
                                                            }{' '}
                                                            {product.unit}
                                                        </p>
                                                    )}
                                                </div>
                                            </div>

                                            {(product.sku ||
                                                product.barcode) && (
                                                <p className="truncate font-mono text-[11px] text-muted-foreground">
                                                    {[
                                                        product.sku
                                                            ? `SKU: ${product.sku}`
                                                            : null,
                                                        product.barcode
                                                            ? `Barcode: ${product.barcode}`
                                                            : null,
                                                    ]
                                                        .filter(Boolean)
                                                        .join(' · ')}
                                                </p>
                                            )}

                                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                                {product.trackInventory && (
                                                    <>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="xs"
                                                            onClick={() =>
                                                                handleOpenMovement(
                                                                    product,
                                                                    'stock_in',
                                                                )
                                                            }
                                                            className="cursor-pointer gap-1"
                                                        >
                                                            <PackagePlus className="size-3.5" />
                                                            <span>
                                                                Stock In
                                                            </span>
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="xs"
                                                            onClick={() =>
                                                                handleOpenMovement(
                                                                    product,
                                                                    'adjust',
                                                                )
                                                            }
                                                            className="cursor-pointer gap-1"
                                                        >
                                                            <SlidersHorizontal className="size-3.5" />
                                                            <span>Adjust</span>
                                                        </Button>
                                                    </>
                                                )}
                                                {canManage && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="xs"
                                                        onClick={() =>
                                                            handleOpenEdit(
                                                                product,
                                                            )
                                                        }
                                                        className="ml-auto cursor-pointer gap-1"
                                                    >
                                                        <Pencil className="size-3.5" />
                                                        <span>Edit</span>
                                                    </Button>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}

                    <TablePaginationBar
                        currentPage={products.currentPage}
                        lastPage={products.lastPage}
                        total={products.total}
                        from={products.from}
                        to={products.to}
                        perPage={products.perPage}
                        onPerPageChange={(perPage) => applyFilters({ perPage })}
                        prevPageUrl={products.prevPageUrl}
                        nextPageUrl={products.nextPageUrl}
                        onPageChange={(url) => {
                            if (!url) {
                                return;
                            }
                            router.get(
                                url,
                                {},
                                { preserveState: true, preserveScroll: true },
                            );
                        }}
                        itemLabel="products"
                    />
                </Card>
            </div>

            <ProductDetailSheet
                productId={selectedProductId}
                open={sheetOpen}
                onOpenChange={setSheetOpen}
                currency={currency}
                canManage={canManage}
                refreshKey={sheetRefreshKey}
                onRequestStockMovement={(product, mode) =>
                    handleOpenMovement(product, mode, true)
                }
                onRequestEdit={(product) => handleOpenEdit(product, true)}
            />

            <ProductFormDialog
                open={formOpen}
                onOpenChange={(nextOpen) => {
                    setFormOpen(nextOpen);
                    if (!nextOpen && reopenSheetAfterModal) {
                        setReopenSheetAfterModal(false);
                        setSheetOpen(true);
                    }
                }}
                product={editingProduct}
                categories={categories}
                currency={currency}
                onSaved={handleAfterMutation}
            />

            <StockMovementDialog
                open={movementOpen}
                onOpenChange={(nextOpen) => {
                    setMovementOpen(nextOpen);
                    if (!nextOpen && reopenSheetAfterModal) {
                        setReopenSheetAfterModal(false);
                        setSheetOpen(true);
                    }
                }}
                product={movementProduct}
                initialMode={movementMode}
                currency={currency}
                canManage={canManage}
                onRecorded={handleAfterMutation}
            />

            <AlertDialog
                open={archivingProduct !== null}
                onOpenChange={(open) => {
                    if (!open && !isArchiving) {
                        setArchivingProduct(null);
                    }
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Archive product?</AlertDialogTitle>
                        <AlertDialogDescription>
                            <strong>{archivingProduct?.name}</strong> will be
                            archived and hidden from your active catalog. Its
                            stock movement history is preserved, and its SKU and
                            barcode become free to reuse.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel
                            disabled={isArchiving}
                            className="cursor-pointer"
                        >
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault();
                                handleConfirmArchive();
                            }}
                            disabled={isArchiving}
                            className="cursor-pointer bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {isArchiving ? 'Archiving…' : 'Archive'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
