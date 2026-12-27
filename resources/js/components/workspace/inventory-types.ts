export type InventoryStockStatus =
    'in_stock' | 'low_stock' | 'out_of_stock' | 'untracked';

export type InventoryStatusFilter =
    'all' | 'low_stock' | 'out_of_stock' | 'untracked' | 'inactive';

export type InventoryMovementType =
    | 'initial_stock'
    | 'stock_in'
    | 'sale'
    | 'void_restock'
    | 'adjustment'
    | 'damage_shrinkage'
    | 'return_in';

export type InventoryProductItem = {
    id: string;
    name: string;
    sku: string | null;
    barcode: string | null;
    category: string | null;
    unit: string;
    sellingPriceCentavos: number;
    costPriceCentavos: number | null;
    marginCentavos: number | null;
    marginPercent: number | null;
    trackInventory: boolean;
    stockOnHand: number;
    lowStockThreshold: number;
    stockStatus: InventoryStockStatus;
    isActive: boolean;
    notes: string | null;
    imageUrl?: string | null;
    imageThumbUrl?: string | null;
    updatedAt: string | null;
};

export type InventoryMovementItem = {
    id: string;
    type: InventoryMovementType;
    quantityDelta: number;
    balanceAfter: number;
    unitCostCentavos: number | null;
    notes: string | null;
    occurredAt: string;
    actorName: string | null;
};

export type InventoryProductPreview = {
    product: InventoryProductItem;
    movements: InventoryMovementItem[];
};

export type InventoryKpis = {
    counts: {
        all: number;
        low_stock: number;
        out_of_stock: number;
        untracked: number;
        inactive: number;
    };
    activeProducts: number;
    lowStock: number;
    outOfStock: number;
    costValueCentavos: number | null;
    retailValueCentavos: number;
};

export function getStockStatusMeta(status: InventoryStockStatus): {
    label: string;
    className: string;
} {
    switch (status) {
        case 'in_stock':
            return {
                label: 'In Stock',
                className:
                    'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
            };
        case 'low_stock':
            return {
                label: 'Low Stock',
                className:
                    'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300',
            };
        case 'out_of_stock':
            return {
                label: 'Out of Stock',
                className:
                    'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300',
            };
        case 'untracked':
            return {
                label: 'Untracked',
                className: 'border-border bg-muted/60 text-muted-foreground',
            };
    }
}

export function getMovementTypeMeta(type: InventoryMovementType): {
    label: string;
    className: string;
} {
    switch (type) {
        case 'initial_stock':
            return {
                label: 'Initial Stock',
                className:
                    'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
            };
        case 'stock_in':
            return {
                label: 'Stock In',
                className:
                    'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
            };
        case 'sale':
            return {
                label: 'Sale',
                className:
                    'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
            };
        case 'void_restock':
            return {
                label: 'Void Restock',
                className:
                    'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
            };
        case 'adjustment':
            return {
                label: 'Adjustment',
                className:
                    'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300',
            };
        case 'damage_shrinkage':
            return {
                label: 'Damage / Shrinkage',
                className:
                    'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300',
            };
        case 'return_in':
            return {
                label: 'Return In',
                className:
                    'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
            };
    }
}

export function formatCentavosInput(
    centavos: number | null | undefined,
): string {
    if (centavos === null || centavos === undefined) {
        return '';
    }

    return (centavos / 100).toFixed(2);
}

export function generateMovementIdempotencyKey(): string {
    if (
        typeof crypto !== 'undefined' &&
        typeof crypto.randomUUID === 'function'
    ) {
        return crypto.randomUUID();
    }

    return `mov-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
