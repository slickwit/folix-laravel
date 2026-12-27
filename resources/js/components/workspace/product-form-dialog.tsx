import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import {
    type ChangeEvent,
    type FormEvent,
    useEffect,
    useRef,
    useState,
} from 'react';
import { toast } from 'sonner';
import {
    store as storeProduct,
    update as updateProduct,
} from '@/actions/App/Http/Controllers/Workspace/InventoryController';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
    formatCentavosInput,
    type InventoryProductItem,
} from '@/components/workspace/inventory-types';
import { postFormData } from '@/lib/csrf-fetch';

type ProductFormDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    product: InventoryProductItem | null;
    categories: string[];
    currency: string;
    onSaved: (product: InventoryProductItem) => void;
};

type FormFields = {
    name: string;
    category: string;
    sku: string;
    barcode: string;
    selling_price: string;
    cost_price: string;
    unit: string;
    low_stock_threshold: string;
    opening_stock: string;
    track_inventory: boolean;
    is_active: boolean;
    notes: string;
};

function buildInitialFields(product: InventoryProductItem | null): FormFields {
    if (product) {
        return {
            name: product.name,
            category: product.category ?? '',
            sku: product.sku ?? '',
            barcode: product.barcode ?? '',
            selling_price: formatCentavosInput(product.sellingPriceCentavos),
            cost_price: formatCentavosInput(product.costPriceCentavos),
            unit: product.unit || 'pcs',
            low_stock_threshold: String(product.lowStockThreshold ?? 5),
            opening_stock: '0',
            track_inventory: product.trackInventory,
            is_active: product.isActive,
            notes: product.notes ?? '',
        };
    }

    return {
        name: '',
        category: '',
        sku: '',
        barcode: '',
        selling_price: '',
        cost_price: '',
        unit: 'pcs',
        low_stock_threshold: '5',
        opening_stock: '0',
        track_inventory: true,
        is_active: true,
        notes: '',
    };
}

export function ProductFormDialog({
    open,
    onOpenChange,
    product,
    categories,
    currency,
    onSaved,
}: ProductFormDialogProps) {
    const isEditing = product !== null;
    const [fields, setFields] = useState<FormFields>(() =>
        buildInitialFields(product),
    );
    const [errors, setErrors] = useState<Record<string, string[]>>({});
    const [formError, setFormError] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
    const [removeImage, setRemoveImage] = useState(false);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        if (open) {
            setFields(buildInitialFields(product));
            setErrors({});
            setFormError(null);
            setImageFile(null);
            setRemoveImage(false);
            setImagePreviewUrl((prev) => {
                if (prev) {
                    URL.revokeObjectURL(prev);
                }
                return null;
            });
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    }, [open, product]);

    useEffect(() => {
        return () => {
            if (imagePreviewUrl) {
                URL.revokeObjectURL(imagePreviewUrl);
            }
        };
    }, [imagePreviewUrl]);

    const handleImageChange = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0] ?? null;
        if (!file) {
            return;
        }
        if (imagePreviewUrl) {
            URL.revokeObjectURL(imagePreviewUrl);
        }
        setImageFile(file);
        setRemoveImage(false);
        setImagePreviewUrl(URL.createObjectURL(file));
        setErrors((prev) => {
            const next = { ...prev };
            delete next.image;
            return next;
        });
    };

    const handleRemoveImage = () => {
        if (imagePreviewUrl) {
            URL.revokeObjectURL(imagePreviewUrl);
        }
        setImageFile(null);
        setImagePreviewUrl(null);
        setRemoveImage(true);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const displayedImageUrl =
        imagePreviewUrl ??
        (!removeImage
            ? (product?.imageThumbUrl ?? product?.imageUrl ?? null)
            : null);

    const firstError = (key: string): string | null => errors[key]?.[0] ?? null;

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setSubmitting(true);
        setErrors({});
        setFormError(null);

        const formData = new FormData();
        if (isEditing) {
            formData.append('_method', 'PATCH');
        }
        formData.append('name', fields.name.trim());
        formData.append('category', fields.category.trim());
        formData.append('sku', fields.sku.trim());
        formData.append('barcode', fields.barcode.trim());
        formData.append('selling_price', fields.selling_price.trim());
        if (fields.cost_price.trim() !== '') {
            formData.append('cost_price', fields.cost_price.trim());
        }
        formData.append('unit', fields.unit.trim() || 'pcs');
        formData.append(
            'low_stock_threshold',
            fields.low_stock_threshold.trim() === ''
                ? '5'
                : String(Number.parseInt(fields.low_stock_threshold, 10)),
        );
        formData.append('track_inventory', fields.track_inventory ? '1' : '0');
        formData.append('is_active', fields.is_active ? '1' : '0');
        formData.append('notes', fields.notes.trim());

        if (!isEditing && fields.track_inventory) {
            formData.append(
                'opening_stock',
                fields.opening_stock.trim() === ''
                    ? '0'
                    : String(Number.parseInt(fields.opening_stock, 10)),
            );
        }

        if (imageFile) {
            formData.append('image', imageFile);
        } else if (removeImage && isEditing) {
            formData.append('remove_image', '1');
        }

        const targetUrl = isEditing
            ? updateProduct.url(product.id)
            : storeProduct.url();

        const result = await postFormData<{
            product: InventoryProductItem;
            message?: string;
        }>(targetUrl, formData);

        setSubmitting(false);

        if (!result.ok || !result.data?.product) {
            setErrors(result.errors);
            if (Object.keys(result.errors).length === 0) {
                setFormError(
                    result.message ||
                        'Could not save product. Please try again.',
                );
            }
            return;
        }

        toast.success(
            result.data.message ||
                (isEditing ? 'Product updated.' : 'Product added.'),
        );
        onSaved(result.data.product);
        onOpenChange(false);
    };

    const datalistId = 'inventory-product-categories';

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-xl"
            >
                <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                    <SheetTitle>
                        {isEditing ? 'Edit Product' : 'Add Product'}
                    </SheetTitle>
                    <SheetDescription>
                        {isEditing
                            ? 'Update catalog details and pricing. Stock quantities change only through Stock In or Adjust.'
                            : 'Add a retail item to your catalog. Opening stock is recorded in the inventory ledger.'}
                    </SheetDescription>
                </SheetHeader>

                <form
                    onSubmit={handleSubmit}
                    className="flex min-h-0 flex-1 flex-col overflow-hidden"
                    noValidate
                >
                    <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4">
                        {formError && (
                            <Alert variant="destructive">
                                <AlertDescription>{formError}</AlertDescription>
                            </Alert>
                        )}

                        <div className="flex flex-wrap items-center gap-3.5 rounded-lg border border-border/80 bg-muted/20 p-3">
                            <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-card">
                                {displayedImageUrl ? (
                                    <img
                                        src={displayedImageUrl}
                                        alt="Product preview"
                                        className="size-full object-cover"
                                    />
                                ) : (
                                    <ImagePlus className="size-5 text-muted-foreground" />
                                )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        onChange={handleImageChange}
                                        className="sr-only"
                                        aria-label="Upload product photo"
                                    />
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="xs"
                                        onClick={() =>
                                            fileInputRef.current?.click()
                                        }
                                        className="cursor-pointer gap-1.5"
                                    >
                                        <ImagePlus className="size-3.5" />
                                        <span>
                                            {displayedImageUrl
                                                ? 'Change Photo'
                                                : 'Upload Photo'}
                                        </span>
                                    </Button>
                                    {displayedImageUrl && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="xs"
                                            onClick={handleRemoveImage}
                                            className="cursor-pointer gap-1 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                        >
                                            <Trash2 className="size-3.5" />
                                            <span>Remove</span>
                                        </Button>
                                    )}
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                    Optional · JPG, PNG, or WebP up to 5MB.
                                </p>
                                {firstError('image') && (
                                    <p className="text-xs text-destructive">
                                        {firstError('image')}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="min-w-0 space-y-1.5 sm:col-span-2">
                                <Label htmlFor="product-name">
                                    Product Name{' '}
                                    <span className="text-destructive">*</span>
                                </Label>
                                <Input
                                    id="product-name"
                                    value={fields.name}
                                    onChange={(e) =>
                                        setFields((prev) => ({
                                            ...prev,
                                            name: e.target.value,
                                        }))
                                    }
                                    placeholder="e.g. Whitening Toothpaste 100g"
                                    maxLength={255}
                                    autoFocus
                                    required
                                />
                                {firstError('name') && (
                                    <p className="text-xs text-destructive">
                                        {firstError('name')}
                                    </p>
                                )}
                            </div>

                            <div className="min-w-0 space-y-1.5">
                                <Label htmlFor="product-category">
                                    Category
                                </Label>
                                <Input
                                    id="product-category"
                                    list={datalistId}
                                    value={fields.category}
                                    onChange={(e) =>
                                        setFields((prev) => ({
                                            ...prev,
                                            category: e.target.value,
                                        }))
                                    }
                                    placeholder="e.g. Skincare, Aftercare"
                                    maxLength={80}
                                />
                                <datalist id={datalistId}>
                                    {categories.map((cat) => (
                                        <option key={cat} value={cat} />
                                    ))}
                                </datalist>
                                {firstError('category') && (
                                    <p className="text-xs text-destructive">
                                        {firstError('category')}
                                    </p>
                                )}
                            </div>

                            <div className="min-w-0 space-y-1.5">
                                <Label htmlFor="product-unit">Unit</Label>
                                <Input
                                    id="product-unit"
                                    value={fields.unit}
                                    onChange={(e) =>
                                        setFields((prev) => ({
                                            ...prev,
                                            unit: e.target.value,
                                        }))
                                    }
                                    placeholder="pcs, bottle, box, pack"
                                    maxLength={16}
                                />
                                {firstError('unit') && (
                                    <p className="text-xs text-destructive">
                                        {firstError('unit')}
                                    </p>
                                )}
                            </div>

                            <div className="min-w-0 space-y-1.5">
                                <Label htmlFor="product-sku">
                                    SKU (optional)
                                </Label>
                                <Input
                                    id="product-sku"
                                    value={fields.sku}
                                    onChange={(e) =>
                                        setFields((prev) => ({
                                            ...prev,
                                            sku: e.target.value,
                                        }))
                                    }
                                    placeholder="e.g. CARE-001"
                                    className="font-mono text-sm"
                                    maxLength={64}
                                />
                                {firstError('sku') && (
                                    <p className="text-xs text-destructive">
                                        {firstError('sku')}
                                    </p>
                                )}
                            </div>

                            <div className="min-w-0 space-y-1.5">
                                <Label htmlFor="product-barcode">
                                    Barcode (optional)
                                </Label>
                                <Input
                                    id="product-barcode"
                                    value={fields.barcode}
                                    onChange={(e) =>
                                        setFields((prev) => ({
                                            ...prev,
                                            barcode: e.target.value,
                                        }))
                                    }
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                        }
                                    }}
                                    placeholder="Scan or type barcode"
                                    className="font-mono text-sm"
                                    maxLength={64}
                                />
                                {firstError('barcode') && (
                                    <p className="text-xs text-destructive">
                                        {firstError('barcode')}
                                    </p>
                                )}
                            </div>

                            <div className="min-w-0 space-y-1.5">
                                <Label htmlFor="product-selling-price">
                                    Selling Price ({currency}){' '}
                                    <span className="text-destructive">*</span>
                                </Label>
                                <Input
                                    id="product-selling-price"
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    max="9999999.99"
                                    inputMode="decimal"
                                    value={fields.selling_price}
                                    onChange={(e) =>
                                        setFields((prev) => ({
                                            ...prev,
                                            selling_price: e.target.value,
                                        }))
                                    }
                                    placeholder="0.00"
                                    className="tabular-nums"
                                    required
                                />
                                {firstError('selling_price') && (
                                    <p className="text-xs text-destructive">
                                        {firstError('selling_price')}
                                    </p>
                                )}
                            </div>

                            <div className="min-w-0 space-y-1.5">
                                <Label htmlFor="product-cost-price">
                                    Cost Price ({currency})
                                </Label>
                                <Input
                                    id="product-cost-price"
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    max="9999999.99"
                                    inputMode="decimal"
                                    value={fields.cost_price}
                                    onChange={(e) =>
                                        setFields((prev) => ({
                                            ...prev,
                                            cost_price: e.target.value,
                                        }))
                                    }
                                    placeholder="0.00"
                                    className="tabular-nums"
                                />
                                {firstError('cost_price') && (
                                    <p className="text-xs text-destructive">
                                        {firstError('cost_price')}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="space-y-3 rounded-lg border border-border/80 bg-muted/25 p-3.5">
                            <div className="flex items-center justify-between gap-3">
                                <div className="min-w-0 space-y-0.5">
                                    <Label
                                        htmlFor="product-track-inventory"
                                        className="cursor-pointer text-sm font-medium"
                                    >
                                        Track Inventory
                                    </Label>
                                    <p className="text-xs text-muted-foreground">
                                        Keep a live stock balance and movement
                                        ledger for this item.
                                    </p>
                                </div>
                                <Switch
                                    id="product-track-inventory"
                                    checked={fields.track_inventory}
                                    onCheckedChange={(checked) =>
                                        setFields((prev) => ({
                                            ...prev,
                                            track_inventory: checked,
                                        }))
                                    }
                                />
                            </div>

                            {fields.track_inventory && (
                                <div className="grid grid-cols-1 gap-3 border-t border-border/60 pt-3 sm:grid-cols-2">
                                    <div className="min-w-0 space-y-1.5">
                                        <Label htmlFor="product-low-stock">
                                            Low Stock Alert
                                        </Label>
                                        <Input
                                            id="product-low-stock"
                                            type="number"
                                            min="0"
                                            max="1000000"
                                            step="1"
                                            inputMode="numeric"
                                            value={fields.low_stock_threshold}
                                            onChange={(e) =>
                                                setFields((prev) => ({
                                                    ...prev,
                                                    low_stock_threshold:
                                                        e.target.value,
                                                }))
                                            }
                                            className="tabular-nums"
                                        />
                                        {firstError('low_stock_threshold') && (
                                            <p className="text-xs text-destructive">
                                                {firstError(
                                                    'low_stock_threshold',
                                                )}
                                            </p>
                                        )}
                                    </div>

                                    {!isEditing ? (
                                        <div className="min-w-0 space-y-1.5">
                                            <Label htmlFor="product-opening-stock">
                                                Opening Stock
                                            </Label>
                                            <Input
                                                id="product-opening-stock"
                                                type="number"
                                                min="0"
                                                max="1000000"
                                                step="1"
                                                inputMode="numeric"
                                                value={fields.opening_stock}
                                                onChange={(e) =>
                                                    setFields((prev) => ({
                                                        ...prev,
                                                        opening_stock:
                                                            e.target.value,
                                                    }))
                                                }
                                                className="tabular-nums"
                                            />
                                            <p className="text-[11px] text-muted-foreground">
                                                Recorded as an Initial Stock
                                                ledger entry.
                                            </p>
                                            {firstError('opening_stock') && (
                                                <p className="text-xs text-destructive">
                                                    {firstError(
                                                        'opening_stock',
                                                    )}
                                                </p>
                                            )}
                                        </div>
                                    ) : (
                                        <div className="flex flex-col justify-center rounded-md border border-border/70 bg-card px-3 py-2 text-xs">
                                            <span className="text-muted-foreground">
                                                Current Stock on Hand
                                            </span>
                                            <span className="font-semibold text-foreground tabular-nums">
                                                {product.stockOnHand}{' '}
                                                {product.unit}
                                            </span>
                                            <span className="text-[11px] text-muted-foreground">
                                                Use Stock In or Adjust to change
                                                quantity.
                                            </span>
                                        </div>
                                    )}
                                </div>
                            )}

                            {isEditing && (
                                <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-3">
                                    <div className="min-w-0 space-y-0.5">
                                        <Label
                                            htmlFor="product-is-active"
                                            className="cursor-pointer text-sm font-medium"
                                        >
                                            Active
                                        </Label>
                                        <p className="text-xs text-muted-foreground">
                                            Inactive items stay in history and
                                            are hidden from the active list.
                                        </p>
                                    </div>
                                    <Switch
                                        id="product-is-active"
                                        checked={fields.is_active}
                                        onCheckedChange={(checked) =>
                                            setFields((prev) => ({
                                                ...prev,
                                                is_active: checked,
                                            }))
                                        }
                                    />
                                </div>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="product-notes">
                                Notes (optional)
                            </Label>
                            <Textarea
                                id="product-notes"
                                value={fields.notes}
                                onChange={(e) =>
                                    setFields((prev) => ({
                                        ...prev,
                                        notes: e.target.value,
                                    }))
                                }
                                rows={2}
                                maxLength={2000}
                                placeholder="Supplier info, usage notes, or storage details"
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
                            disabled={submitting}
                            className="cursor-pointer gap-1.5"
                        >
                            {submitting && (
                                <Loader2 className="size-4 animate-spin" />
                            )}
                            <span>
                                {isEditing ? 'Save Changes' : 'Add Product'}
                            </span>
                        </Button>
                    </SheetFooter>
                </form>
            </SheetContent>
        </Sheet>
    );
}
