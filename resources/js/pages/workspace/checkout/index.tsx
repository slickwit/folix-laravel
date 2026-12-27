import { Head, router, setLayoutProps } from '@inertiajs/react';
import {
    AlertTriangle,
    Ban,
    CheckCircle2,
    Loader2,
    Minus,
    Package,
    Plus,
    Printer,
    Receipt,
    ScanBarcode,
    Search,
    ShoppingBag,
    Trash2,
    UserRound,
    X,
} from 'lucide-react';
import {
    type FormEvent,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { toast } from 'sonner';
import {
    clients as searchCheckoutClients,
    index as checkoutIndex,
    store as storeCounterSale,
    voidMethod as voidCounterSale,
} from '@/actions/App/Http/Controllers/Workspace/CounterCheckoutController';
import { TableFilterBar } from '@/components/data-table/table-filter-bar';
import { TablePaginationBar } from '@/components/data-table/table-pagination-bar';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
    CHECKOUT_PAYMENT_METHODS,
    type CheckoutClientOption,
    type CheckoutPaymentMethod,
    type CheckoutProductOption,
    type CheckoutUnpaidServiceRecord,
    type CounterSaleData,
} from '@/components/workspace/counter-checkout-types';
import { EmptyState } from '@/components/workspace/empty-state';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { generateMovementIdempotencyKey } from '@/components/workspace/inventory-types';
import { OrderSlipDialog } from '@/components/workspace/order-slip-dialog';
import { postJson } from '@/lib/csrf-fetch';
import {
    calculateDiscount,
    DISCOUNT_OPTIONS,
    type DiscountType,
    getDiscountValidationError,
    parseMajorToMinorHalfUp,
} from '@/lib/discount-calculator';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { cn } from '@/lib/utils';

type CheckoutIndexProps = {
    activeTab: 'register' | 'slips';
    filters: {
        search: string;
        status: 'all' | 'completed' | 'voided';
        perPage: number;
    };
    products: CheckoutProductOption[];
    categories: string[];
    slips: {
        data: CounterSaleData[];
        currentPage: number;
        lastPage: number;
        perPage: number;
        total: number;
        from: number | null;
        to: number | null;
        prevPageUrl: string | null;
        nextPageUrl: string | null;
    };
    currency: string;
    timezone: string;
    isVatRegistered: boolean;
    acceptsHmo: boolean;
    canVoid: boolean;
    labels: {
        client?: string;
        clients?: string;
        serviceRecord?: string;
        serviceRecords?: string;
    };
};

type CartItem =
    | {
          key: string;
          itemType: 'product';
          productId: string;
          description: string;
          sku: string | null;
          unit: string;
          quantity: number;
          unitPriceCentavos: number;
          trackInventory: boolean;
          maxStock: number;
      }
    | {
          key: string;
          itemType: 'custom';
          description: string;
          quantity: number;
          unitPriceCentavos: number;
      }
    | {
          key: string;
          itemType: 'service_record';
          serviceRecordId: string;
          description: string;
          unitPriceCentavos: number;
          maxBalanceCentavos: number;
          amountInput: string;
      };

type PaymentRow = {
    id: string;
    method: CheckoutPaymentMethod;
    amountInput: string;
    tenderedInput: string;
    referenceNo: string;
};

function minorToMajorInput(centavos: number): string {
    return (Math.max(0, centavos) / 100).toFixed(2);
}

function makePaymentRow(
    method: CheckoutPaymentMethod,
    amountCentavos: number,
): PaymentRow {
    const formatted = minorToMajorInput(amountCentavos);
    return {
        id: generateMovementIdempotencyKey(),
        method,
        amountInput: formatted,
        tenderedInput: method === 'cash' ? formatted : '',
        referenceNo: '',
    };
}

export default function CounterCheckoutIndex({
    activeTab: initialTab,
    filters,
    products,
    categories,
    slips,
    currency,
    isVatRegistered,
    acceptsHmo,
    canVoid,
    labels,
}: CheckoutIndexProps) {
    const clientLabel = labels.client ?? 'Client';
    const serviceRecordsLabel = labels.serviceRecords ?? 'Visits';
    const serviceRecordLabel = labels.serviceRecord ?? 'Visit';

    const [mode, setMode] = useState<'register' | 'slips'>(initialTab);
    const [scanQuery, setScanQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('all');
    const [flashProductId, setFlashProductId] = useState<string | null>(null);
    const scanInputRef = useRef<HTMLInputElement | null>(null);

    // Custom item popover
    const [customOpen, setCustomOpen] = useState(false);
    const [customDesc, setCustomDesc] = useState('');
    const [customPrice, setCustomPrice] = useState('');
    const [customQty, setCustomQty] = useState('1');

    // Client picker
    const [clientPopoverOpen, setClientPopoverOpen] = useState(false);
    const [clientSearch, setClientSearch] = useState('');
    const [clientOptions, setClientOptions] = useState<CheckoutClientOption[]>(
        [],
    );
    const [clientLoading, setClientLoading] = useState(false);
    const [selectedClient, setSelectedClient] =
        useState<CheckoutClientOption | null>(null);

    // Cart, discount, payments
    const [cart, setCart] = useState<CartItem[]>([]);
    const [discountType, setDiscountType] = useState<DiscountType>('none');
    const [discountValueInput, setDiscountValueInput] = useState('');
    const [oscaPwdId, setOscaPwdId] = useState('');
    const [saleNotes, setSaleNotes] = useState('');
    const [payments, setPayments] = useState<PaymentRow[]>(() => [
        makePaymentRow('cash', 0),
    ]);
    const [paymentsCustomized, setPaymentsCustomized] = useState(false);
    const [idempotencyKey, setIdempotencyKey] = useState(() =>
        generateMovementIdempotencyKey(),
    );
    const [submitting, setSubmitting] = useState(false);
    const [checkoutError, setCheckoutError] = useState<string | null>(null);

    // Completed / reprinted slip dialog
    const [slipDialogOpen, setSlipDialogOpen] = useState(false);
    const [activeSlip, setActiveSlip] = useState<CounterSaleData | null>(null);

    // Recent slips search/filter & void dialog
    const [slipSearch, setSlipSearch] = useState(filters.search);
    const [isFilteringSlips, setIsFilteringSlips] = useState(false);
    const [voidTarget, setVoidTarget] = useState<CounterSaleData | null>(null);
    const [voidReason, setVoidReason] = useState('');
    const [voidError, setVoidError] = useState<string | null>(null);
    const [isVoiding, setIsVoiding] = useState(false);

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                { title: 'Counter Checkout', href: checkoutIndex().url },
            ],
        });
    }, []);

    useEffect(() => {
        setMode(initialTab);
    }, [initialTab]);

    useEffect(() => {
        setSlipSearch(filters.search);
    }, [filters.search]);

    useEffect(() => {
        if (mode === 'register') {
            scanInputRef.current?.focus();
        }
    }, [mode]);

    // Fetch clients when popover opens or search changes
    useEffect(() => {
        if (!clientPopoverOpen) {
            return;
        }
        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            setClientLoading(true);
            fetch(
                searchCheckoutClients.url({
                    query: { q: clientSearch.trim() },
                }),
                {
                    headers: {
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    credentials: 'same-origin',
                    signal: controller.signal,
                },
            )
                .then((res) => (res.ok ? res.json() : { clients: [] }))
                .then((data: { clients?: CheckoutClientOption[] }) => {
                    setClientOptions(data.clients ?? []);
                    setClientLoading(false);
                })
                .catch((err: unknown) => {
                    if (
                        err instanceof DOMException &&
                        err.name === 'AbortError'
                    ) {
                        return;
                    }
                    setClientLoading(false);
                });
        }, 180);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [clientPopoverOpen, clientSearch]);

    const allowedPaymentMethods = useMemo(
        () =>
            CHECKOUT_PAYMENT_METHODS.filter(
                (m) => m.value !== 'hmo' || acceptsHmo,
            ),
        [acceptsHmo],
    );

    const productQtyInCart = useMemo(() => {
        const map = new Map<string, number>();
        for (const item of cart) {
            if (item.itemType === 'product') {
                map.set(
                    item.productId,
                    (map.get(item.productId) ?? 0) + item.quantity,
                );
            }
        }
        return map;
    }, [cart]);

    const serviceIdsInCart = useMemo(() => {
        const set = new Set<string>();
        for (const item of cart) {
            if (item.itemType === 'service_record') {
                set.add(item.serviceRecordId);
            }
        }
        return set;
    }, [cart]);

    const filteredProducts = useMemo(() => {
        const q = scanQuery.trim().toLowerCase();
        return products.filter((p) => {
            if (selectedCategory !== 'all' && p.category !== selectedCategory) {
                return false;
            }
            if (!q) {
                return true;
            }
            return (
                p.name.toLowerCase().includes(q) ||
                (p.sku?.toLowerCase().includes(q) ?? false) ||
                (p.barcode?.toLowerCase().includes(q) ?? false)
            );
        });
    }, [products, selectedCategory, scanQuery]);

    // Cart math with exact PH SC/PWD + VAT parity on retail/custom ONLY.
    const retailGrossCentavos = useMemo(() => {
        let sum = 0;
        for (const item of cart) {
            if (item.itemType === 'product' || item.itemType === 'custom') {
                sum += item.unitPriceCentavos * item.quantity;
            }
        }
        return sum;
    }, [cart]);

    const serviceSettlementCentavos = useMemo(() => {
        let sum = 0;
        for (const item of cart) {
            if (item.itemType === 'service_record') {
                sum += Math.min(
                    item.maxBalanceCentavos,
                    parseMajorToMinorHalfUp(item.amountInput),
                );
            }
        }
        return sum;
    }, [cart]);

    const discountValidationError = useMemo(
        () =>
            getDiscountValidationError({
                grossAmountMinor: retailGrossCentavos,
                discountType,
                rawDiscountValue: discountValueInput,
            }),
        [retailGrossCentavos, discountType, discountValueInput],
    );

    const discountCalc = useMemo(
        () =>
            calculateDiscount({
                grossAmountMinor: retailGrossCentavos,
                discountType,
                discountValue:
                    discountType === 'fixed' || discountType === 'percentage'
                        ? Number.parseFloat(discountValueInput) || 0
                        : null,
                isVatRegistered,
            }),
        [
            retailGrossCentavos,
            discountType,
            discountValueInput,
            isVatRegistered,
        ],
    );

    const grandTotalCentavos =
        discountCalc.netAmountMinor + serviceSettlementCentavos;

    // Auto-keep single default payment synced to grandTotal until cashier edits/splits
    useEffect(() => {
        if (!paymentsCustomized && payments.length === 1) {
            const first = payments[0];
            const formatted = minorToMajorInput(grandTotalCentavos);
            if (first.amountInput !== formatted) {
                setPayments([
                    {
                        ...first,
                        amountInput: formatted,
                        tenderedInput:
                            first.method === 'cash'
                                ? formatted
                                : first.tenderedInput,
                    },
                ]);
            }
        }
    }, [grandTotalCentavos, paymentsCustomized, payments]);

    const paymentSummary = useMemo(() => {
        let totalApplied = 0;
        let totalChange = 0;
        let invalidCashTender = false;

        for (const row of payments) {
            const applied = parseMajorToMinorHalfUp(row.amountInput);
            totalApplied += applied;
            if (row.method === 'cash') {
                const tendered =
                    row.tenderedInput.trim() === ''
                        ? applied
                        : parseMajorToMinorHalfUp(row.tenderedInput);
                if (tendered < applied) {
                    invalidCashTender = true;
                } else {
                    totalChange += tendered - applied;
                }
            }
        }

        const remaining = grandTotalCentavos - totalApplied;
        return {
            totalApplied,
            totalChange,
            remaining,
            invalidCashTender,
            isExact: remaining === 0 && !invalidCashTender,
        };
    }, [payments, grandTotalCentavos]);

    const addProductToCart = useCallback(
        (product: CheckoutProductOption) => {
            const already = productQtyInCart.get(product.id) ?? 0;
            if (product.trackInventory && already >= product.stockOnHand) {
                toast.error(
                    `Only ${product.stockOnHand} ${product.unit} of ${product.name} left in stock.`,
                );
                return;
            }

            setCheckoutError(null);
            setCart((prev) => {
                const idx = prev.findIndex(
                    (i) =>
                        i.itemType === 'product' && i.productId === product.id,
                );
                if (idx >= 0) {
                    const updated = [...prev];
                    const existing = updated[idx];
                    if (existing.itemType === 'product') {
                        updated[idx] = {
                            ...existing,
                            quantity: existing.quantity + 1,
                        };
                    }
                    return updated;
                }

                return [
                    ...prev,
                    {
                        key: `prod-${product.id}`,
                        itemType: 'product',
                        productId: product.id,
                        description: product.name,
                        sku: product.sku,
                        unit: product.unit,
                        quantity: 1,
                        unitPriceCentavos: product.sellingPriceCentavos,
                        trackInventory: product.trackInventory,
                        maxStock: product.stockOnHand,
                    },
                ];
            });

            setFlashProductId(product.id);
            window.setTimeout(() => setFlashProductId(null), 500);
        },
        [productQtyInCart],
    );

    const handleScanSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const code = scanQuery.trim().toLowerCase();
        if (!code) {
            return;
        }

        const exact = products.find(
            (p) =>
                (p.barcode?.toLowerCase() ?? '') === code ||
                (p.sku?.toLowerCase() ?? '') === code,
        );

        if (exact) {
            addProductToCart(exact);
            toast.success(`Added ${exact.name}`);
            setScanQuery('');
            scanInputRef.current?.focus();
            return;
        }

        if (filteredProducts.length === 1) {
            addProductToCart(filteredProducts[0]);
            toast.success(`Added ${filteredProducts[0].name}`);
            setScanQuery('');
            scanInputRef.current?.focus();
        }
    };

    const handleAddCustomItem = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const desc = customDesc.trim();
        const priceMinor = parseMajorToMinorHalfUp(customPrice);
        const qty = Math.max(1, Number.parseInt(customQty, 10) || 1);

        if (!desc) {
            return;
        }

        setCart((prev) => [
            ...prev,
            {
                key: `custom-${generateMovementIdempotencyKey()}`,
                itemType: 'custom',
                description: desc,
                quantity: qty,
                unitPriceCentavos: priceMinor,
            },
        ]);
        setCustomDesc('');
        setCustomPrice('');
        setCustomQty('1');
        setCustomOpen(false);
    };

    const handleAddServiceRecord = (record: CheckoutUnpaidServiceRecord) => {
        if (serviceIdsInCart.has(record.id)) {
            return;
        }
        setCart((prev) => [
            ...prev,
            {
                key: `svc-${record.id}`,
                itemType: 'service_record',
                serviceRecordId: record.id,
                description: record.title,
                unitPriceCentavos: record.balanceDueCentavos,
                maxBalanceCentavos: record.balanceDueCentavos,
                amountInput: minorToMajorInput(record.balanceDueCentavos),
            },
        ]);
        setCheckoutError(null);
    };

    const handleSelectClient = (client: CheckoutClientOption) => {
        // If changing clients and cart had service records from another client, clear those service records.
        if (selectedClient && selectedClient.id !== client.id) {
            setCart((prev) =>
                prev.filter((i) => i.itemType !== 'service_record'),
            );
        }
        setSelectedClient(client);
        setClientPopoverOpen(false);
        setClientSearch('');
    };

    const handleClearClient = () => {
        setSelectedClient(null);
        setCart((prev) => prev.filter((i) => i.itemType !== 'service_record'));
    };

    const handleUpdateProductQty = (key: string, delta: number) => {
        setCart((prev) =>
            prev
                .map((item) => {
                    if (item.key !== key) {
                        return item;
                    }
                    if (item.itemType === 'product') {
                        const nextQty = item.quantity + delta;
                        if (nextQty <= 0) {
                            return null;
                        }
                        if (item.trackInventory && nextQty > item.maxStock) {
                            toast.error(
                                `Max available stock is ${item.maxStock} ${item.unit}.`,
                            );
                            return item;
                        }
                        return { ...item, quantity: nextQty };
                    }
                    if (item.itemType === 'custom') {
                        const nextQty = item.quantity + delta;
                        return nextQty <= 0
                            ? null
                            : { ...item, quantity: nextQty };
                    }
                    return item;
                })
                .filter((i): i is CartItem => i !== null),
        );
    };

    const handleAddSplitPayment = () => {
        setPaymentsCustomized(true);
        const remaining = Math.max(0, paymentSummary.remaining);
        const usedMethods = new Set(payments.map((p) => p.method));
        const nextMethod =
            allowedPaymentMethods.find((m) => !usedMethods.has(m.value))
                ?.value ?? 'gcash';
        setPayments((prev) => [...prev, makePaymentRow(nextMethod, remaining)]);
    };

    const handleResetRegister = () => {
        setCart([]);
        setSelectedClient(null);
        setDiscountType('none');
        setDiscountValueInput('');
        setOscaPwdId('');
        setSaleNotes('');
        setPayments([makePaymentRow('cash', 0)]);
        setPaymentsCustomized(false);
        setIdempotencyKey(generateMovementIdempotencyKey());
        setCheckoutError(null);
        window.setTimeout(() => scanInputRef.current?.focus(), 50);
    };

    const handleCompleteCheckout = async () => {
        if (cart.length === 0 || discountValidationError) {
            return;
        }
        if (!paymentSummary.isExact) {
            setCheckoutError(
                paymentSummary.invalidCashTender
                    ? 'Cash tendered cannot be less than the applied cash amount.'
                    : 'Total payments must match the grand total exactly.',
            );
            return;
        }

        setSubmitting(true);
        setCheckoutError(null);

        const payload = {
            client_id: selectedClient?.id ?? null,
            idempotency_key: idempotencyKey,
            discount_type: discountType,
            discount_value:
                discountType === 'fixed' || discountType === 'percentage'
                    ? Number.parseFloat(discountValueInput) || 0
                    : null,
            osca_pwd_id:
                discountType === 'senior_citizen' || discountType === 'pwd'
                    ? oscaPwdId.trim() || null
                    : null,
            notes: saleNotes.trim() || null,
            items: cart.map((item) => {
                if (item.itemType === 'product') {
                    return {
                        item_type: 'product',
                        product_id: item.productId,
                        quantity: item.quantity,
                    };
                }
                if (item.itemType === 'custom') {
                    return {
                        item_type: 'custom',
                        description: item.description,
                        quantity: item.quantity,
                        unit_price_centavos: item.unitPriceCentavos,
                    };
                }
                return {
                    item_type: 'service_record',
                    service_record_id: item.serviceRecordId,
                    settlement_centavos: parseMajorToMinorHalfUp(
                        item.amountInput,
                    ),
                };
            }),
            payments: payments.map((row) => {
                const amountCentavos = parseMajorToMinorHalfUp(row.amountInput);
                const tenderedCentavos =
                    row.method === 'cash'
                        ? row.tenderedInput.trim() === ''
                            ? amountCentavos
                            : parseMajorToMinorHalfUp(row.tenderedInput)
                        : amountCentavos;
                return {
                    method: row.method,
                    amount_centavos: amountCentavos,
                    tendered_centavos: tenderedCentavos,
                    reference_no: row.referenceNo.trim() || null,
                };
            }),
        };

        const result = await postJson<{
            sale: CounterSaleData;
            message?: string;
        }>(storeCounterSale.url(), payload);

        setSubmitting(false);

        if (!result.ok || !result.data?.sale) {
            const firstFieldError = Object.values(result.errors)[0]?.[0];
            setCheckoutError(
                firstFieldError ||
                    result.message ||
                    'Could not complete checkout. Please review the cart and try again.',
            );
            return;
        }

        const completedSale = result.data.sale;
        toast.success(
            result.data.message || `Slip ${completedSale.slipNumber} saved.`,
        );
        handleResetRegister();
        setActiveSlip(completedSale);
        setSlipDialogOpen(true);
        router.reload({ preserveUrl: true });
    };

    const applySlipFilters = useCallback(
        (next: Partial<typeof filters> & { tab?: 'register' | 'slips' }) => {
            const query: Record<string, string | number> = {
                tab: next.tab ?? 'slips',
            };
            const s = next.search ?? filters.search;
            const st = next.status ?? filters.status;
            const pp = next.perPage ?? filters.perPage;

            if (s.trim() !== '') {
                query.search = s.trim();
            }
            if (st !== 'all') {
                query.status = st;
            }
            if (pp !== 15) {
                query.per_page = pp;
            }

            setIsFilteringSlips(true);
            router.get(checkoutIndex().url, query, {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onFinish: () => setIsFilteringSlips(false),
            });
        },
        [filters],
    );

    const handleSwitchTab = (next: 'register' | 'slips') => {
        setMode(next);
        if (next === 'slips') {
            applySlipFilters({ tab: 'slips' });
        } else {
            router.get(
                checkoutIndex().url,
                {},
                { preserveState: true, preserveScroll: true, replace: true },
            );
        }
    };

    const handleConfirmVoid = async () => {
        if (!voidTarget) {
            return;
        }
        const trimmed = voidReason.trim();
        if (!trimmed) {
            setVoidError('Please enter a reason for voiding this slip.');
            return;
        }

        setIsVoiding(true);
        setVoidError(null);
        const result = await postJson<{
            sale: CounterSaleData;
            message?: string;
        }>(voidCounterSale.url(voidTarget.id), { reason: trimmed });
        setIsVoiding(false);

        if (!result.ok) {
            setVoidError(
                result.errors.reason?.[0] ||
                    result.message ||
                    'Could not void this slip.',
            );
            return;
        }

        toast.success(result.data?.message || 'Slip voided.');
        setVoidTarget(null);
        setVoidReason('');
        router.reload({ preserveUrl: true });
    };

    const totalCartUnits = cart.reduce(
        (acc, item) =>
            acc + (item.itemType === 'service_record' ? 1 : item.quantity),
        0,
    );

    return (
        <>
            <Head title="Counter Checkout" />

            <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 p-4 md:p-6">
                {/* Header & Mode Toggle */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-0.5">
                        <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
                            Counter Checkout
                        </h1>
                        <p className="text-xs text-muted-foreground sm:text-sm">
                            Ring up retail products and unpaid{' '}
                            {serviceRecordsLabel.toLowerCase()} with split
                            payments and supplementary order slips.
                        </p>
                    </div>

                    <div
                        role="tablist"
                        aria-label="Checkout mode"
                        data-tour="checkout-mode-tabs"
                        className="inline-flex w-full shrink-0 rounded-lg border border-border bg-muted/40 p-1 sm:w-auto"
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={mode === 'register'}
                            onClick={() => handleSwitchTab('register')}
                            className={cn(
                                'flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors sm:flex-none',
                                mode === 'register'
                                    ? 'bg-card text-foreground shadow-xs'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <ShoppingBag className="size-3.5" />
                            <span>Register</span>
                            {totalCartUnits > 0 && (
                                <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary-foreground tabular-nums">
                                    {totalCartUnits}
                                </span>
                            )}
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={mode === 'slips'}
                            onClick={() => handleSwitchTab('slips')}
                            className={cn(
                                'flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors sm:flex-none',
                                mode === 'slips'
                                    ? 'bg-card text-foreground shadow-xs'
                                    : 'text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <Receipt className="size-3.5" />
                            <span>Recent Slips</span>
                            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] leading-none font-semibold text-muted-foreground tabular-nums">
                                {slips.total}
                            </span>
                        </button>
                    </div>
                </div>

                {mode === 'register' ? (
                    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                        {/* Left: Fast Catalog & Barcode Scanner */}
                        <div className="min-w-0 space-y-3 lg:col-span-7">
                            <Card
                                data-tour="checkout-scan-bar"
                                className="border-border/80 py-0 shadow-xs"
                            >
                                <CardContent className="space-y-3 p-3.5">
                                    <form
                                        onSubmit={handleScanSubmit}
                                        className="flex flex-col gap-2 sm:flex-row"
                                    >
                                        <div className="relative min-w-0 flex-1">
                                            <ScanBarcode
                                                aria-hidden="true"
                                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                            />
                                            <Input
                                                ref={scanInputRef}
                                                type="search"
                                                value={scanQuery}
                                                onChange={(e) =>
                                                    setScanQuery(e.target.value)
                                                }
                                                placeholder="Search name, SKU, or scan barcode + Enter…"
                                                aria-label="Search or scan barcode"
                                                className="h-10 pr-8 pl-9 font-mono text-sm"
                                            />
                                            {scanQuery && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setScanQuery('');
                                                        scanInputRef.current?.focus();
                                                    }}
                                                    aria-label="Clear search"
                                                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                                                >
                                                    <X className="size-3.5" />
                                                </button>
                                            )}
                                        </div>

                                        <Popover
                                            open={customOpen}
                                            onOpenChange={setCustomOpen}
                                        >
                                            <PopoverTrigger asChild>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    className="h-10 shrink-0 cursor-pointer gap-1.5"
                                                >
                                                    <Plus className="size-4" />
                                                    <span>Custom Item</span>
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent
                                                align="end"
                                                className="w-72"
                                            >
                                                <form
                                                    onSubmit={
                                                        handleAddCustomItem
                                                    }
                                                    className="space-y-3"
                                                >
                                                    <p className="text-sm font-semibold text-foreground">
                                                        Add Custom Item
                                                    </p>
                                                    <div className="space-y-1">
                                                        <Label htmlFor="custom-desc">
                                                            Description
                                                        </Label>
                                                        <Input
                                                            id="custom-desc"
                                                            value={customDesc}
                                                            onChange={(e) =>
                                                                setCustomDesc(
                                                                    e.target
                                                                        .value,
                                                                )
                                                            }
                                                            placeholder="e.g. Gift Bag / Fee"
                                                            required
                                                        />
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <div className="space-y-1">
                                                            <Label htmlFor="custom-price">
                                                                Price (
                                                                {currency})
                                                            </Label>
                                                            <Input
                                                                id="custom-price"
                                                                type="number"
                                                                step="0.01"
                                                                min="0"
                                                                inputMode="decimal"
                                                                value={
                                                                    customPrice
                                                                }
                                                                onChange={(e) =>
                                                                    setCustomPrice(
                                                                        e.target
                                                                            .value,
                                                                    )
                                                                }
                                                                placeholder="0.00"
                                                                required
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <Label htmlFor="custom-qty">
                                                                Qty
                                                            </Label>
                                                            <Input
                                                                id="custom-qty"
                                                                type="number"
                                                                min="1"
                                                                step="1"
                                                                inputMode="numeric"
                                                                value={
                                                                    customQty
                                                                }
                                                                onChange={(e) =>
                                                                    setCustomQty(
                                                                        e.target
                                                                            .value,
                                                                    )
                                                                }
                                                                required
                                                            />
                                                        </div>
                                                    </div>
                                                    <Button
                                                        type="submit"
                                                        size="sm"
                                                        className="w-full cursor-pointer"
                                                    >
                                                        Add to Cart
                                                    </Button>
                                                </form>
                                            </PopoverContent>
                                        </Popover>
                                    </form>

                                    {categories.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setSelectedCategory('all')
                                                }
                                                className={cn(
                                                    'cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                                                    selectedCategory === 'all'
                                                        ? 'border-primary bg-primary text-primary-foreground'
                                                        : 'border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                                                )}
                                            >
                                                All
                                            </button>
                                            {categories.map((cat) => (
                                                <button
                                                    key={cat}
                                                    type="button"
                                                    onClick={() =>
                                                        setSelectedCategory(cat)
                                                    }
                                                    className={cn(
                                                        'cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                                                        selectedCategory === cat
                                                            ? 'border-primary bg-primary text-primary-foreground'
                                                            : 'border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                                                    )}
                                                >
                                                    {cat}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </CardContent>
                            </Card>

                            {filteredProducts.length === 0 ? (
                                <Card className="border-border/80 py-0 shadow-xs">
                                    <EmptyState
                                        icon={Package}
                                        title="No matching products"
                                        description="Try another search term, clear the category filter, or add a custom item."
                                    />
                                </Card>
                            ) : (
                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                    {filteredProducts.map((product) => {
                                        const inCart =
                                            productQtyInCart.get(product.id) ??
                                            0;
                                        const available = product.trackInventory
                                            ? Math.max(
                                                  0,
                                                  product.stockOnHand - inCart,
                                              )
                                            : null;
                                        const outOfStock =
                                            product.trackInventory &&
                                            available === 0;
                                        const isFlashing =
                                            flashProductId === product.id;

                                        return (
                                            <button
                                                key={product.id}
                                                type="button"
                                                disabled={outOfStock}
                                                onClick={() =>
                                                    addProductToCart(product)
                                                }
                                                className={cn(
                                                    'flex min-w-0 cursor-pointer flex-col justify-between gap-2 rounded-xl border bg-card p-3.5 text-left shadow-xs transition-all',
                                                    outOfStock
                                                        ? 'cursor-not-allowed border-border/60 opacity-55'
                                                        : isFlashing
                                                          ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                                                          : 'border-border/80 hover:border-primary/50 hover:bg-muted/25',
                                                )}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="flex min-w-0 items-center gap-2.5">
                                                        <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-muted/40">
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
                                                        <div className="min-w-0 space-y-0.5">
                                                            <p className="truncate text-sm font-medium text-foreground">
                                                                {product.name}
                                                            </p>
                                                            {product.sku && (
                                                                <p className="truncate font-mono text-[11px] text-muted-foreground">
                                                                    {
                                                                        product.sku
                                                                    }
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                    {inCart > 0 && (
                                                        <span className="shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-[10px] leading-none font-semibold text-primary-foreground tabular-nums">
                                                            {inCart}
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-sm font-semibold text-foreground tabular-nums">
                                                        {formatMinorAmount(
                                                            product.sellingPriceCentavos,
                                                            currency,
                                                        )}
                                                    </span>
                                                    {product.trackInventory ? (
                                                        <Badge
                                                            variant="outline"
                                                            className={cn(
                                                                'rounded-full text-[10px] font-medium tabular-nums',
                                                                outOfStock
                                                                    ? 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                                                                    : available !==
                                                                            null &&
                                                                        available <=
                                                                            product.lowStockThreshold
                                                                      ? 'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                                                      : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                                                            )}
                                                        >
                                                            {outOfStock
                                                                ? 'Out of Stock'
                                                                : `${available} left`}
                                                        </Badge>
                                                    ) : (
                                                        <Badge
                                                            variant="outline"
                                                            className="rounded-full text-[10px] text-muted-foreground"
                                                        >
                                                            Untracked
                                                        </Badge>
                                                    )}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* Right: Unified Cart, Discount & Split Payments */}
                        <div className="min-w-0 space-y-3 lg:sticky lg:top-4 lg:col-span-5">
                            <Card className="overflow-hidden border-border/80 py-0 shadow-xs">
                                <CardContent className="space-y-4 p-4">
                                    {/* Client Attachment */}
                                    <div
                                        data-tour="checkout-client-picker"
                                        className="space-y-2"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <Label className="text-xs font-medium text-muted-foreground">
                                                {clientLabel}
                                            </Label>
                                            {selectedClient && (
                                                <button
                                                    type="button"
                                                    onClick={handleClearClient}
                                                    className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground"
                                                >
                                                    Clear
                                                </button>
                                            )}
                                        </div>

                                        <Popover
                                            open={clientPopoverOpen}
                                            onOpenChange={setClientPopoverOpen}
                                        >
                                            <PopoverTrigger asChild>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    className="w-full cursor-pointer justify-start gap-2 font-normal"
                                                >
                                                    <UserRound className="size-4 shrink-0 text-muted-foreground" />
                                                    <span className="truncate">
                                                        {selectedClient
                                                            ? selectedClient.displayName
                                                            : 'Walk-In Customer'}
                                                    </span>
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent
                                                align="start"
                                                className="w-[var(--radix-popover-trigger-width)] p-2"
                                            >
                                                <div className="relative mb-2">
                                                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                                                    <Input
                                                        value={clientSearch}
                                                        onChange={(e) =>
                                                            setClientSearch(
                                                                e.target.value,
                                                            )
                                                        }
                                                        placeholder={`Search ${clientLabel.toLowerCase()}…`}
                                                        className="h-8 pl-8 text-xs"
                                                        autoFocus
                                                    />
                                                </div>
                                                <div className="max-h-56 space-y-1 overflow-y-auto">
                                                    {clientLoading ? (
                                                        <p className="py-4 text-center text-xs text-muted-foreground">
                                                            Searching…
                                                        </p>
                                                    ) : clientOptions.length ===
                                                      0 ? (
                                                        <p className="py-4 text-center text-xs text-muted-foreground">
                                                            No matches found.
                                                        </p>
                                                    ) : (
                                                        clientOptions.map(
                                                            (client) => (
                                                                <button
                                                                    key={
                                                                        client.id
                                                                    }
                                                                    type="button"
                                                                    onClick={() =>
                                                                        handleSelectClient(
                                                                            client,
                                                                        )
                                                                    }
                                                                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors hover:bg-muted"
                                                                >
                                                                    <div className="min-w-0">
                                                                        <p className="truncate font-medium text-foreground">
                                                                            {
                                                                                client.displayName
                                                                            }
                                                                        </p>
                                                                        {client.phone && (
                                                                            <p className="truncate text-[11px] text-muted-foreground">
                                                                                {formatPhPhoneDisplay(
                                                                                    client.phone,
                                                                                )}
                                                                            </p>
                                                                        )}
                                                                    </div>
                                                                    {client
                                                                        .unpaidServiceRecords
                                                                        .length >
                                                                        0 && (
                                                                        <Badge
                                                                            variant="outline"
                                                                            className="shrink-0 rounded-full border-amber-500/35 bg-amber-500/12 text-[10px] text-amber-700 dark:text-amber-300"
                                                                        >
                                                                            {
                                                                                client
                                                                                    .unpaidServiceRecords
                                                                                    .length
                                                                            }{' '}
                                                                            unpaid
                                                                        </Badge>
                                                                    )}
                                                                </button>
                                                            ),
                                                        )
                                                    )}
                                                </div>
                                            </PopoverContent>
                                        </Popover>

                                        {/* Inline unpaid visits strip */}
                                        {selectedClient &&
                                            selectedClient.unpaidServiceRecords
                                                .length > 0 && (
                                                <div className="space-y-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5">
                                                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                                                        {
                                                            selectedClient
                                                                .unpaidServiceRecords
                                                                .length
                                                        }{' '}
                                                        unpaid{' '}
                                                        {selectedClient
                                                            .unpaidServiceRecords
                                                            .length === 1
                                                            ? serviceRecordLabel.toLowerCase()
                                                            : serviceRecordsLabel.toLowerCase()}{' '}
                                                        available
                                                    </p>
                                                    <div className="space-y-1.5">
                                                        {selectedClient.unpaidServiceRecords.map(
                                                            (rec) => {
                                                                const added =
                                                                    serviceIdsInCart.has(
                                                                        rec.id,
                                                                    );
                                                                return (
                                                                    <div
                                                                        key={
                                                                            rec.id
                                                                        }
                                                                        className="flex items-center justify-between gap-2 rounded-md border border-border/70 bg-card px-2.5 py-1.5 text-xs"
                                                                    >
                                                                        <div className="min-w-0">
                                                                            <p className="truncate font-medium text-foreground">
                                                                                {
                                                                                    rec.title
                                                                                }
                                                                            </p>
                                                                            <p className="text-[11px] text-muted-foreground tabular-nums">
                                                                                Due:{' '}
                                                                                {formatMinorAmount(
                                                                                    rec.balanceDueCentavos,
                                                                                    currency,
                                                                                )}
                                                                            </p>
                                                                        </div>
                                                                        <Button
                                                                            type="button"
                                                                            size="xs"
                                                                            variant={
                                                                                added
                                                                                    ? 'outline'
                                                                                    : 'default'
                                                                            }
                                                                            disabled={
                                                                                added
                                                                            }
                                                                            onClick={() =>
                                                                                handleAddServiceRecord(
                                                                                    rec,
                                                                                )
                                                                            }
                                                                            className="shrink-0 cursor-pointer"
                                                                        >
                                                                            {added
                                                                                ? 'In Cart'
                                                                                : '+ Add'}
                                                                        </Button>
                                                                    </div>
                                                                );
                                                            },
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                    </div>

                                    {/* Cart Items */}
                                    <div className="space-y-2 border-t border-border/70 pt-3">
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-semibold text-foreground">
                                                Cart ({totalCartUnits})
                                            </span>
                                            {cart.length > 0 && (
                                                <button
                                                    type="button"
                                                    onClick={
                                                        handleResetRegister
                                                    }
                                                    className="cursor-pointer text-[11px] text-muted-foreground hover:text-destructive"
                                                >
                                                    Clear cart
                                                </button>
                                            )}
                                        </div>

                                        {cart.length === 0 ? (
                                            <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                                                Scan a barcode or tap a product
                                                to begin.
                                            </p>
                                        ) : (
                                            <div className="max-h-60 divide-y divide-dashed divide-border/80 overflow-y-auto rounded-lg border border-border/80">
                                                {cart.map((item) => (
                                                    <div
                                                        key={item.key}
                                                        className="space-y-1.5 p-2.5 text-xs"
                                                    >
                                                        <div className="flex items-start justify-between gap-2">
                                                            <div className="min-w-0">
                                                                <p className="truncate font-medium text-foreground">
                                                                    {
                                                                        item.description
                                                                    }
                                                                </p>
                                                                <span
                                                                    className={cn(
                                                                        'mt-0.5 inline-block rounded border px-1.5 py-0.5 text-[9px] font-semibold tracking-wide uppercase',
                                                                        item.itemType ===
                                                                            'service_record'
                                                                            ? 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                                                                            : item.itemType ===
                                                                                'custom'
                                                                              ? 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300'
                                                                              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                                                                    )}
                                                                >
                                                                    {item.itemType ===
                                                                    'service_record'
                                                                        ? `${serviceRecordLabel} · Pre-discounted`
                                                                        : item.itemType ===
                                                                            'custom'
                                                                          ? 'Custom'
                                                                          : 'Product'}
                                                                </span>
                                                            </div>
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setCart(
                                                                        (
                                                                            prev,
                                                                        ) =>
                                                                            prev.filter(
                                                                                (
                                                                                    c,
                                                                                ) =>
                                                                                    c.key !==
                                                                                    item.key,
                                                                            ),
                                                                    )
                                                                }
                                                                aria-label={`Remove ${item.description}`}
                                                                className="cursor-pointer p-0.5 text-muted-foreground hover:text-destructive"
                                                            >
                                                                <Trash2 className="size-3.5" />
                                                            </button>
                                                        </div>

                                                        <div className="flex items-center justify-between gap-2">
                                                            {item.itemType ===
                                                            'service_record' ? (
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="text-[11px] text-muted-foreground">
                                                                        Settle:
                                                                    </span>
                                                                    <Input
                                                                        type="number"
                                                                        step="0.01"
                                                                        min="0.01"
                                                                        max={minorToMajorInput(
                                                                            item.maxBalanceCentavos,
                                                                        )}
                                                                        value={
                                                                            item.amountInput
                                                                        }
                                                                        onChange={(
                                                                            e,
                                                                        ) => {
                                                                            const val =
                                                                                e
                                                                                    .target
                                                                                    .value;
                                                                            setCart(
                                                                                (
                                                                                    prev,
                                                                                ) =>
                                                                                    prev.map(
                                                                                        (
                                                                                            c,
                                                                                        ) =>
                                                                                            c.key ===
                                                                                                item.key &&
                                                                                            c.itemType ===
                                                                                                'service_record'
                                                                                                ? {
                                                                                                      ...c,
                                                                                                      amountInput:
                                                                                                          val,
                                                                                                  }
                                                                                                : c,
                                                                                    ),
                                                                            );
                                                                        }}
                                                                        className="h-7 w-24 text-xs tabular-nums"
                                                                    />
                                                                </div>
                                                            ) : (
                                                                <div className="inline-flex items-center gap-1">
                                                                    <Button
                                                                        type="button"
                                                                        variant="outline"
                                                                        size="icon-sm"
                                                                        className="size-6 cursor-pointer"
                                                                        onClick={() =>
                                                                            handleUpdateProductQty(
                                                                                item.key,
                                                                                -1,
                                                                            )
                                                                        }
                                                                    >
                                                                        <Minus className="size-3" />
                                                                    </Button>
                                                                    <span className="min-w-6 text-center font-semibold tabular-nums">
                                                                        {
                                                                            item.quantity
                                                                        }
                                                                    </span>
                                                                    <Button
                                                                        type="button"
                                                                        variant="outline"
                                                                        size="icon-sm"
                                                                        className="size-6 cursor-pointer"
                                                                        onClick={() =>
                                                                            handleUpdateProductQty(
                                                                                item.key,
                                                                                1,
                                                                            )
                                                                        }
                                                                    >
                                                                        <Plus className="size-3" />
                                                                    </Button>
                                                                </div>
                                                            )}

                                                            <span className="font-semibold text-foreground tabular-nums">
                                                                {formatMinorAmount(
                                                                    item.itemType ===
                                                                        'service_record'
                                                                        ? Math.min(
                                                                              item.maxBalanceCentavos,
                                                                              parseMajorToMinorHalfUp(
                                                                                  item.amountInput,
                                                                              ),
                                                                          )
                                                                        : item.unitPriceCentavos *
                                                                              item.quantity,
                                                                    currency,
                                                                )}
                                                            </span>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* Retail Discount */}
                                    {retailGrossCentavos > 0 && (
                                        <div className="space-y-2 border-t border-border/70 pt-3">
                                            <div className="flex items-center justify-between gap-2">
                                                <Label
                                                    htmlFor="checkout-discount"
                                                    className="text-xs font-medium text-muted-foreground"
                                                >
                                                    Retail Discount
                                                </Label>
                                                <span className="text-[10px] text-muted-foreground">
                                                    {isVatRegistered
                                                        ? 'VAT-Registered (12%)'
                                                        : 'Non-VAT'}
                                                </span>
                                            </div>
                                            <Select
                                                value={discountType}
                                                onValueChange={(value) => {
                                                    setDiscountType(
                                                        value as DiscountType,
                                                    );
                                                    setDiscountValueInput('');
                                                }}
                                            >
                                                <SelectTrigger
                                                    id="checkout-discount"
                                                    className="h-8 text-xs"
                                                >
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent
                                                    collisionPadding={8}
                                                >
                                                    {DISCOUNT_OPTIONS.map(
                                                        (opt) => (
                                                            <SelectItem
                                                                key={opt.value}
                                                                value={
                                                                    opt.value
                                                                }
                                                            >
                                                                {opt.label}
                                                            </SelectItem>
                                                        ),
                                                    )}
                                                </SelectContent>
                                            </Select>

                                            {(discountType === 'fixed' ||
                                                discountType ===
                                                    'percentage') && (
                                                <div className="space-y-1">
                                                    <Input
                                                        type="number"
                                                        step="0.01"
                                                        min="0"
                                                        value={
                                                            discountValueInput
                                                        }
                                                        onChange={(e) =>
                                                            setDiscountValueInput(
                                                                e.target.value,
                                                            )
                                                        }
                                                        placeholder={
                                                            discountType ===
                                                            'fixed'
                                                                ? `Amount (${currency})`
                                                                : 'Percent (0–100)'
                                                        }
                                                        className="h-8 text-xs tabular-nums"
                                                    />
                                                    {discountValidationError && (
                                                        <p className="text-[11px] text-destructive">
                                                            {
                                                                discountValidationError
                                                            }
                                                        </p>
                                                    )}
                                                </div>
                                            )}

                                            {(discountType ===
                                                'senior_citizen' ||
                                                discountType === 'pwd') && (
                                                <Input
                                                    value={oscaPwdId}
                                                    onChange={(e) =>
                                                        setOscaPwdId(
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder="OSCA / PWD ID # (optional)"
                                                    maxLength={64}
                                                    className="h-8 text-xs"
                                                />
                                            )}
                                        </div>
                                    )}

                                    {/* Live Totals */}
                                    <div
                                        data-tour="checkout-cart-totals"
                                        className="space-y-1 rounded-lg border border-border/80 bg-muted/30 p-3 text-xs tabular-nums"
                                    >
                                        {retailGrossCentavos > 0 && (
                                            <div className="flex justify-between text-muted-foreground">
                                                <span>Retail Subtotal</span>
                                                <span>
                                                    {formatMinorAmount(
                                                        retailGrossCentavos,
                                                        currency,
                                                    )}
                                                </span>
                                            </div>
                                        )}
                                        {discountCalc.vatExemptAmountMinor >
                                            0 && (
                                            <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                                                <span>VAT Exempt (12%)</span>
                                                <span>
                                                    -
                                                    {formatMinorAmount(
                                                        discountCalc.vatExemptAmountMinor,
                                                        currency,
                                                    )}
                                                </span>
                                            </div>
                                        )}
                                        {discountCalc.discountAmountMinor >
                                            0 && (
                                            <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                                                <span>Discount</span>
                                                <span>
                                                    -
                                                    {formatMinorAmount(
                                                        discountCalc.discountAmountMinor,
                                                        currency,
                                                    )}
                                                </span>
                                            </div>
                                        )}
                                        {serviceSettlementCentavos > 0 && (
                                            <div className="flex justify-between text-muted-foreground">
                                                <span>
                                                    {serviceRecordsLabel}{' '}
                                                    Settled
                                                </span>
                                                <span>
                                                    {formatMinorAmount(
                                                        serviceSettlementCentavos,
                                                        currency,
                                                    )}
                                                </span>
                                            </div>
                                        )}
                                        <div className="flex items-center justify-between border-t border-border/70 pt-1.5 text-base font-bold">
                                            <span>Grand Total</span>
                                            <span className="text-emerald-600 dark:text-emerald-400">
                                                {formatMinorAmount(
                                                    grandTotalCentavos,
                                                    currency,
                                                )}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Split Payments */}
                                    <div
                                        data-tour="checkout-split-payments"
                                        className="space-y-2 border-t border-border/70 pt-3"
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-semibold text-foreground">
                                                Payments
                                            </span>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="xs"
                                                onClick={handleAddSplitPayment}
                                                disabled={payments.length >= 10}
                                                className="cursor-pointer gap-1 text-primary"
                                            >
                                                <Plus className="size-3" />
                                                <span>Split Payment</span>
                                            </Button>
                                        </div>

                                        <div className="space-y-2">
                                            {payments.map((row, index) => {
                                                const applied =
                                                    parseMajorToMinorHalfUp(
                                                        row.amountInput,
                                                    );
                                                const tendered =
                                                    row.tenderedInput.trim() ===
                                                    ''
                                                        ? applied
                                                        : parseMajorToMinorHalfUp(
                                                              row.tenderedInput,
                                                          );
                                                const rowChange =
                                                    row.method === 'cash'
                                                        ? Math.max(
                                                              0,
                                                              tendered -
                                                                  applied,
                                                          )
                                                        : 0;

                                                return (
                                                    <div
                                                        key={row.id}
                                                        className="space-y-2 rounded-lg border border-border/80 bg-muted/20 p-2.5"
                                                    >
                                                        <div className="flex items-center gap-2">
                                                            <Select
                                                                value={
                                                                    row.method
                                                                }
                                                                onValueChange={(
                                                                    val,
                                                                ) => {
                                                                    setPaymentsCustomized(
                                                                        true,
                                                                    );
                                                                    setPayments(
                                                                        (
                                                                            prev,
                                                                        ) =>
                                                                            prev.map(
                                                                                (
                                                                                    r,
                                                                                ) =>
                                                                                    r.id ===
                                                                                    row.id
                                                                                        ? {
                                                                                              ...r,
                                                                                              method: val as CheckoutPaymentMethod,
                                                                                              tenderedInput:
                                                                                                  val ===
                                                                                                  'cash'
                                                                                                      ? r.amountInput
                                                                                                      : '',
                                                                                          }
                                                                                        : r,
                                                                            ),
                                                                    );
                                                                }}
                                                            >
                                                                <SelectTrigger className="h-8 w-[132px] text-xs">
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                                <SelectContent
                                                                    collisionPadding={
                                                                        8
                                                                    }
                                                                >
                                                                    {allowedPaymentMethods.map(
                                                                        (m) => (
                                                                            <SelectItem
                                                                                key={
                                                                                    m.value
                                                                                }
                                                                                value={
                                                                                    m.value
                                                                                }
                                                                            >
                                                                                {
                                                                                    m.label
                                                                                }
                                                                            </SelectItem>
                                                                        ),
                                                                    )}
                                                                </SelectContent>
                                                            </Select>

                                                            <Input
                                                                type="number"
                                                                step="0.01"
                                                                min="0"
                                                                inputMode="decimal"
                                                                aria-label={`Payment ${index + 1} amount`}
                                                                value={
                                                                    row.amountInput
                                                                }
                                                                onChange={(
                                                                    e,
                                                                ) => {
                                                                    setPaymentsCustomized(
                                                                        true,
                                                                    );
                                                                    const val =
                                                                        e.target
                                                                            .value;
                                                                    setPayments(
                                                                        (
                                                                            prev,
                                                                        ) =>
                                                                            prev.map(
                                                                                (
                                                                                    r,
                                                                                ) =>
                                                                                    r.id ===
                                                                                    row.id
                                                                                        ? {
                                                                                              ...r,
                                                                                              amountInput:
                                                                                                  val,
                                                                                          }
                                                                                        : r,
                                                                            ),
                                                                    );
                                                                }}
                                                                className="h-8 flex-1 text-xs tabular-nums"
                                                            />

                                                            {payments.length >
                                                                1 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setPaymentsCustomized(
                                                                            true,
                                                                        );
                                                                        setPayments(
                                                                            (
                                                                                prev,
                                                                            ) =>
                                                                                prev.filter(
                                                                                    (
                                                                                        r,
                                                                                    ) =>
                                                                                        r.id !==
                                                                                        row.id,
                                                                                ),
                                                                        );
                                                                    }}
                                                                    aria-label="Remove payment row"
                                                                    className="cursor-pointer p-1 text-muted-foreground hover:text-destructive"
                                                                >
                                                                    <Trash2 className="size-3.5" />
                                                                </button>
                                                            )}
                                                        </div>

                                                        {row.method ===
                                                        'cash' ? (
                                                            <div className="space-y-1.5">
                                                                <div className="flex flex-wrap items-center gap-1.5">
                                                                    <span className="text-[11px] text-muted-foreground">
                                                                        Tendered:
                                                                    </span>
                                                                    <Input
                                                                        type="number"
                                                                        step="0.01"
                                                                        min="0"
                                                                        inputMode="decimal"
                                                                        value={
                                                                            row.tenderedInput
                                                                        }
                                                                        onChange={(
                                                                            e,
                                                                        ) => {
                                                                            setPaymentsCustomized(
                                                                                true,
                                                                            );
                                                                            const val =
                                                                                e
                                                                                    .target
                                                                                    .value;
                                                                            setPayments(
                                                                                (
                                                                                    prev,
                                                                                ) =>
                                                                                    prev.map(
                                                                                        (
                                                                                            r,
                                                                                        ) =>
                                                                                            r.id ===
                                                                                            row.id
                                                                                                ? {
                                                                                                      ...r,
                                                                                                      tenderedInput:
                                                                                                          val,
                                                                                                  }
                                                                                                : r,
                                                                                    ),
                                                                            );
                                                                        }}
                                                                        className="h-7 w-24 text-xs tabular-nums"
                                                                    />
                                                                    {[
                                                                        {
                                                                            label: 'Exact',
                                                                            val: applied,
                                                                        },
                                                                        {
                                                                            label: '₱500',
                                                                            val: 50000,
                                                                        },
                                                                        {
                                                                            label: '₱1,000',
                                                                            val: 100000,
                                                                        },
                                                                    ].map(
                                                                        (
                                                                            preset,
                                                                        ) => (
                                                                            <button
                                                                                key={
                                                                                    preset.label
                                                                                }
                                                                                type="button"
                                                                                onClick={() => {
                                                                                    setPaymentsCustomized(
                                                                                        true,
                                                                                    );
                                                                                    setPayments(
                                                                                        (
                                                                                            prev,
                                                                                        ) =>
                                                                                            prev.map(
                                                                                                (
                                                                                                    r,
                                                                                                ) =>
                                                                                                    r.id ===
                                                                                                    row.id
                                                                                                        ? {
                                                                                                              ...r,
                                                                                                              tenderedInput:
                                                                                                                  minorToMajorInput(
                                                                                                                      preset.val,
                                                                                                                  ),
                                                                                                          }
                                                                                                        : r,
                                                                                            ),
                                                                                    );
                                                                                }}
                                                                                className="cursor-pointer rounded border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                                                                            >
                                                                                {
                                                                                    preset.label
                                                                                }
                                                                            </button>
                                                                        ),
                                                                    )}
                                                                </div>
                                                                {rowChange >
                                                                    0 && (
                                                                    <p className="text-[11px] font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                                                                        Change:{' '}
                                                                        {formatMinorAmount(
                                                                            rowChange,
                                                                            currency,
                                                                        )}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <Input
                                                                value={
                                                                    row.referenceNo
                                                                }
                                                                onChange={(e) =>
                                                                    setPayments(
                                                                        (
                                                                            prev,
                                                                        ) =>
                                                                            prev.map(
                                                                                (
                                                                                    r,
                                                                                ) =>
                                                                                    r.id ===
                                                                                    row.id
                                                                                        ? {
                                                                                              ...r,
                                                                                              referenceNo:
                                                                                                  e
                                                                                                      .target
                                                                                                      .value,
                                                                                          }
                                                                                        : r,
                                                                            ),
                                                                    )
                                                                }
                                                                placeholder="Reference / Approval # (optional)"
                                                                maxLength={120}
                                                                className="h-7 text-xs"
                                                            />
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        {cart.length > 0 && (
                                            <div
                                                className={cn(
                                                    'flex items-center justify-between rounded-md px-2.5 py-1.5 text-[11px] font-medium tabular-nums',
                                                    paymentSummary.isExact
                                                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                                        : 'bg-amber-500/12 text-amber-700 dark:text-amber-300',
                                                )}
                                            >
                                                <span className="flex items-center gap-1">
                                                    {paymentSummary.isExact ? (
                                                        <CheckCircle2 className="size-3.5" />
                                                    ) : (
                                                        <AlertTriangle className="size-3.5" />
                                                    )}
                                                    {paymentSummary.invalidCashTender
                                                        ? 'Cash tendered is short'
                                                        : paymentSummary.remaining ===
                                                            0
                                                          ? 'Exact amount matched'
                                                          : paymentSummary.remaining >
                                                              0
                                                            ? `Remaining: ${formatMinorAmount(paymentSummary.remaining, currency)}`
                                                            : `Over-allocated: ${formatMinorAmount(Math.abs(paymentSummary.remaining), currency)}`}
                                                </span>
                                                {paymentSummary.totalChange >
                                                    0 && (
                                                    <span>
                                                        Change:{' '}
                                                        {formatMinorAmount(
                                                            paymentSummary.totalChange,
                                                            currency,
                                                        )}
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    <Input
                                        value={saleNotes}
                                        onChange={(e) =>
                                            setSaleNotes(e.target.value)
                                        }
                                        placeholder="Slip note (optional)"
                                        maxLength={500}
                                        className="h-8 text-xs"
                                    />

                                    {checkoutError && (
                                        <Alert variant="destructive">
                                            <AlertDescription className="text-xs">
                                                {checkoutError}
                                            </AlertDescription>
                                        </Alert>
                                    )}

                                    <Button
                                        type="button"
                                        size="lg"
                                        disabled={
                                            submitting ||
                                            cart.length === 0 ||
                                            Boolean(discountValidationError) ||
                                            !paymentSummary.isExact
                                        }
                                        onClick={handleCompleteCheckout}
                                        className="w-full cursor-pointer gap-2 bg-emerald-600 text-white hover:bg-emerald-700"
                                    >
                                        {submitting && (
                                            <Loader2 className="size-4 animate-spin" />
                                        )}
                                        <span>
                                            Complete Checkout
                                            {grandTotalCentavos > 0
                                                ? ` · ${formatMinorAmount(grandTotalCentavos, currency)}`
                                                : ''}
                                        </span>
                                    </Button>

                                    <p className="text-center text-[10px] text-muted-foreground">
                                        Issues a supplementary Order /
                                        Acknowledgment Slip (not valid for claim
                                        of input tax).
                                    </p>
                                </CardContent>
                            </Card>
                        </div>
                    </div>
                ) : (
                    /* Recent Slips Tab */
                    <Card className="overflow-hidden border-border/80 py-0 shadow-xs">
                        <div className="space-y-3 border-b border-border/70 px-4 py-3">
                            <div className="flex flex-wrap gap-1.5">
                                {(
                                    [
                                        { key: 'all', label: 'All Slips' },
                                        {
                                            key: 'completed',
                                            label: 'Completed',
                                        },
                                        { key: 'voided', label: 'Voided' },
                                    ] as const
                                ).map((st) => (
                                    <button
                                        key={st.key}
                                        type="button"
                                        onClick={() =>
                                            applySlipFilters({
                                                status: st.key,
                                            })
                                        }
                                        className={cn(
                                            'cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                                            filters.status === st.key
                                                ? 'border-primary bg-primary text-primary-foreground'
                                                : 'border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                                        )}
                                    >
                                        {st.label}
                                    </button>
                                ))}
                            </div>

                            <TableFilterBar
                                searchValue={slipSearch}
                                onSearchChange={setSlipSearch}
                                onDebouncedSearch={(value) =>
                                    applySlipFilters({ search: value })
                                }
                                searchPlaceholder="Search slip # or customer name…"
                                searchAriaLabel="Search order slips"
                                isLoading={isFilteringSlips}
                            />
                        </div>

                        {slips.data.length === 0 ? (
                            <EmptyState
                                icon={Receipt}
                                title="No slips found"
                                description="Completed counter checkouts will appear here for reprinting or voiding."
                            />
                        ) : (
                            <>
                                <div className="hidden overflow-x-auto md:block">
                                    <table className="w-full text-sm">
                                        <thead>
                                            <tr className="border-b border-border/70 bg-muted/30 text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                                                <th className="px-4 py-2.5">
                                                    Slip #
                                                </th>
                                                <th className="px-4 py-2.5">
                                                    Customer
                                                </th>
                                                <th className="px-4 py-2.5">
                                                    Cashier / Payments
                                                </th>
                                                <th className="px-4 py-2.5">
                                                    Status
                                                </th>
                                                <th className="px-4 py-2.5 text-right">
                                                    Total
                                                </th>
                                                <th className="px-4 py-2.5 text-right">
                                                    Actions
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-dashed divide-border/80">
                                            {slips.data.map((slip) => (
                                                <tr
                                                    key={slip.id}
                                                    className="transition-colors hover:bg-muted/35"
                                                >
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        <p className="font-mono text-xs font-semibold text-foreground">
                                                            {slip.slipNumber}
                                                        </p>
                                                        <p className="text-[11px] text-muted-foreground">
                                                            {
                                                                slip.completedAtFormatted
                                                            }
                                                        </p>
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <p className="font-medium text-foreground">
                                                            {slip.client
                                                                ?.displayName ??
                                                                'Walk-In Customer'}
                                                        </p>
                                                        <p className="text-[11px] text-muted-foreground">
                                                            {slip.items.length}{' '}
                                                            {slip.items
                                                                .length === 1
                                                                ? 'item'
                                                                : 'items'}
                                                        </p>
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <p className="text-xs text-foreground">
                                                            {slip.cashierName}
                                                        </p>
                                                        <p className="text-[11px] text-muted-foreground">
                                                            {slip.payments
                                                                .map(
                                                                    (p) =>
                                                                        p.methodLabel,
                                                                )
                                                                .join(' + ')}
                                                        </p>
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        <Badge
                                                            variant="outline"
                                                            className={cn(
                                                                'rounded-full text-[11px] font-medium capitalize',
                                                                slip.status ===
                                                                    'voided'
                                                                    ? 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                                                                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                                                            )}
                                                        >
                                                            {slip.status}
                                                        </Badge>
                                                    </td>
                                                    <td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
                                                        {formatMinorAmount(
                                                            slip.grandTotalCentavos,
                                                            slip.currency,
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                                        <div className="inline-flex items-center gap-1.5">
                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                size="xs"
                                                                onClick={() => {
                                                                    setActiveSlip(
                                                                        slip,
                                                                    );
                                                                    setSlipDialogOpen(
                                                                        true,
                                                                    );
                                                                }}
                                                                className="cursor-pointer gap-1"
                                                            >
                                                                <Printer className="size-3.5" />
                                                                <span>
                                                                    Slip
                                                                </span>
                                                            </Button>
                                                            {canVoid &&
                                                                slip.status ===
                                                                    'completed' && (
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="xs"
                                                                        onClick={() => {
                                                                            setVoidTarget(
                                                                                slip,
                                                                            );
                                                                            setVoidReason(
                                                                                '',
                                                                            );
                                                                            setVoidError(
                                                                                null,
                                                                            );
                                                                        }}
                                                                        className="cursor-pointer gap-1 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                                                    >
                                                                        <Ban className="size-3.5" />
                                                                        <span>
                                                                            Void
                                                                        </span>
                                                                    </Button>
                                                                )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>

                                <div className="divide-y divide-dashed divide-border/80 md:hidden">
                                    {slips.data.map((slip) => (
                                        <div
                                            key={slip.id}
                                            className="space-y-2 p-4"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="min-w-0">
                                                    <p className="font-mono text-xs font-semibold text-foreground">
                                                        {slip.slipNumber}
                                                    </p>
                                                    <p className="truncate text-sm font-medium text-foreground">
                                                        {slip.client
                                                            ?.displayName ??
                                                            'Walk-In Customer'}
                                                    </p>
                                                    <p className="text-[11px] text-muted-foreground">
                                                        {
                                                            slip.completedAtFormatted
                                                        }
                                                    </p>
                                                </div>
                                                <div className="shrink-0 text-right">
                                                    <p className="font-semibold text-foreground tabular-nums">
                                                        {formatMinorAmount(
                                                            slip.grandTotalCentavos,
                                                            slip.currency,
                                                        )}
                                                    </p>
                                                    <Badge
                                                        variant="outline"
                                                        className={cn(
                                                            'mt-1 rounded-full text-[10px] capitalize',
                                                            slip.status ===
                                                                'voided'
                                                                ? 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                                                                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
                                                        )}
                                                    >
                                                        {slip.status}
                                                    </Badge>
                                                </div>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="xs"
                                                    onClick={() => {
                                                        setActiveSlip(slip);
                                                        setSlipDialogOpen(true);
                                                    }}
                                                    className="cursor-pointer gap-1"
                                                >
                                                    <Printer className="size-3.5" />
                                                    <span>Reprint Slip</span>
                                                </Button>
                                                {canVoid &&
                                                    slip.status ===
                                                        'completed' && (
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="xs"
                                                            onClick={() => {
                                                                setVoidTarget(
                                                                    slip,
                                                                );
                                                                setVoidReason(
                                                                    '',
                                                                );
                                                                setVoidError(
                                                                    null,
                                                                );
                                                            }}
                                                            className="cursor-pointer gap-1 text-destructive"
                                                        >
                                                            <Ban className="size-3.5" />
                                                            <span>Void</span>
                                                        </Button>
                                                    )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}

                        <TablePaginationBar
                            currentPage={slips.currentPage}
                            lastPage={slips.lastPage}
                            total={slips.total}
                            from={slips.from}
                            to={slips.to}
                            perPage={slips.perPage}
                            onPerPageChange={(perPage) =>
                                applySlipFilters({ perPage })
                            }
                            prevPageUrl={slips.prevPageUrl}
                            nextPageUrl={slips.nextPageUrl}
                            onPageChange={(url) => {
                                if (!url) {
                                    return;
                                }
                                router.get(
                                    url,
                                    {},
                                    {
                                        preserveState: true,
                                        preserveScroll: true,
                                    },
                                );
                            }}
                            itemLabel="slips"
                        />
                    </Card>
                )}
            </div>

            <OrderSlipDialog
                open={slipDialogOpen}
                onOpenChange={setSlipDialogOpen}
                sale={activeSlip}
                doneLabel={mode === 'register' ? 'New Sale' : 'Done'}
            />

            <Dialog
                open={voidTarget !== null}
                onOpenChange={(open) => {
                    if (!open && !isVoiding) {
                        setVoidTarget(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Void {voidTarget?.slipNumber}?
                        </DialogTitle>
                        <DialogDescription>
                            Tracked retail products will be automatically
                            restocked in the inventory ledger, and any settled{' '}
                            {serviceRecordsLabel.toLowerCase()} will return to
                            unpaid balance.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-2 py-2">
                        <Label htmlFor="void-reason">
                            Reason <span className="text-destructive">*</span>
                        </Label>
                        <Textarea
                            id="void-reason"
                            value={voidReason}
                            onChange={(e) => setVoidReason(e.target.value)}
                            rows={3}
                            maxLength={500}
                            placeholder="e.g. Wrong item rung up, customer cancelled"
                        />
                        {voidError && (
                            <p className="text-xs text-destructive">
                                {voidError}
                            </p>
                        )}
                    </div>

                    <DialogFooter className="flex-row justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            disabled={isVoiding}
                            onClick={() => setVoidTarget(null)}
                            className="cursor-pointer"
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            disabled={isVoiding}
                            onClick={handleConfirmVoid}
                            className="cursor-pointer gap-1.5"
                        >
                            {isVoiding && (
                                <Loader2 className="size-4 animate-spin" />
                            )}
                            <span>Void Slip</span>
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
