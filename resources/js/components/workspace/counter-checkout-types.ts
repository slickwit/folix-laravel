import type { InventoryStockStatus } from '@/components/workspace/inventory-types';

export type OrderSlipFormat = '80mm' | '58mm' | 'a5';

export type CheckoutPaymentMethod =
    'cash' | 'gcash' | 'card' | 'bank_transfer' | 'hmo';

export type CheckoutProductOption = {
    id: string;
    name: string;
    sku: string | null;
    barcode: string | null;
    category: string | null;
    unit: string;
    sellingPriceCentavos: number;
    trackInventory: boolean;
    stockOnHand: number;
    lowStockThreshold: number;
    stockStatus: InventoryStockStatus;
    imageUrl?: string | null;
    imageThumbUrl?: string | null;
};

export type CheckoutUnpaidServiceRecord = {
    id: string;
    title: string;
    occurredAt: string;
    billedAmountCentavos: number;
    confirmedPaidCentavos: number;
    balanceDueCentavos: number;
};

export type CheckoutClientOption = {
    id: string;
    displayName: string;
    phone: string | null;
    unpaidServiceRecords: CheckoutUnpaidServiceRecord[];
};

export type CounterSaleItemData = {
    id: string;
    itemType: 'product' | 'service_record' | 'custom';
    productId: string | null;
    serviceRecordId: string | null;
    description: string;
    skuSnapshot: string | null;
    unitSnapshot: string | null;
    quantity: number;
    unitPriceCentavos: number;
    lineTotalCentavos: number;
};

export type CounterSalePaymentData = {
    id: string;
    method: CheckoutPaymentMethod;
    methodLabel: string;
    amountCentavos: number;
    tenderedCentavos: number | null;
    changeCentavos: number;
    referenceNo: string | null;
};

export type CounterSaleOrganizationBranding = {
    name: string;
    slogan: string | null;
    contactEmail: string | null;
    address: string | null;
    phone: string | null;
    logoUrl: string | null;
    displaySettings?: {
        show_slogan_on_prints?: boolean;
    };
    isVatRegistered: boolean;
    labels?: {
        client?: string;
        clients?: string;
        serviceRecord?: string;
        serviceRecords?: string;
    };
};

export type CounterSaleData = {
    id: string;
    slipNumber: string;
    status: 'completed' | 'voided';
    slipTitle: string;
    eoptNotice: string;
    eoptSubNotice: string;
    currency: string;
    timezone: string;
    completedAt: string;
    completedAtFormatted: string;
    voidedAt: string | null;
    voidedAtFormatted: string | null;
    voidedByName: string | null;
    voidReason: string | null;
    cashierName: string;
    client: {
        id: string;
        displayName: string;
        phone: string | null;
    } | null;
    retailGrossCentavos: number;
    retailVatExemptCentavos: number;
    retailDiscountCentavos: number;
    retailNetCentavos: number;
    serviceSettlementCentavos: number;
    grandTotalCentavos: number;
    totalPaidCentavos: number;
    changeCentavos: number;
    discountType: string;
    discountValue: number | null;
    discountLabel: string | null;
    oscaPwdId: string | null;
    taxStatusSnapshot: 'vat' | 'non_vat';
    notes: string | null;
    items: CounterSaleItemData[];
    payments: CounterSalePaymentData[];
    organization: CounterSaleOrganizationBranding;
};

export const CHECKOUT_PAYMENT_METHODS: Array<{
    value: CheckoutPaymentMethod;
    label: string;
}> = [
    { value: 'cash', label: 'Cash' },
    { value: 'gcash', label: 'GCash' },
    { value: 'card', label: 'Card' },
    { value: 'bank_transfer', label: 'Bank Transfer' },
    { value: 'hmo', label: 'HMO / Payer' },
];
