import { Head, Link, router, setLayoutProps, useForm } from '@inertiajs/react';
import {
    Archive,
    ArchiveRestore,
    Loader2,
    Pencil,
    Plus,
    Search,
    Tags,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    index as serviceCatalogIndex,
    store as storeCatalogItem,
    toggle as toggleCatalogItem,
    update as updateCatalogItem,
} from '@/actions/App/Http/Controllers/Workspace/ServiceCatalogController';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/Components/ui/select';
import { EmptyState } from '@/Components/workspace/empty-state';
import { formatMinorAmount } from '@/Components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';
import type { ServiceCatalogItem } from '@/types';

type CatalogStatus = 'active' | 'archived' | 'all';

type ServiceCatalogIndexProps = {
    filters: {
        status: CatalogStatus;
        category: string;
        search: string;
    };
    counts: {
        active: number;
        archived: number;
        all: number;
    };
    categories: string[];
    currency: string;
    items: ServiceCatalogItem[];
};

export default function ServiceCatalogIndex({
    filters,
    counts,
    categories,
    currency,
    items,
}: ServiceCatalogIndexProps) {
    const { permissions } = useWorkspaceOrganization();
    const canManage = permissions.manageServiceCatalog;

    const [searchInput, setSearchInput] = useState(filters.search);
    const [categoryInput, setCategoryInput] = useState(filters.category);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<ServiceCatalogItem | null>(
        null,
    );
    const [togglingId, setTogglingId] = useState<string | null>(null);

    const { data, setData, post, patch, processing, errors, reset, clearErrors } =
        useForm({
            name: '',
            category: '',
            description: '',
            default_price: '',
            default_duration_minutes: '',
        });

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Service Catalog',
                    href: serviceCatalogIndex(),
                },
            ],
        });
    }, []);

    useEffect(() => {
        setSearchInput(filters.search);
        setCategoryInput(filters.category);
    }, [filters.search, filters.category]);

    const openCreate = () => {
        clearErrors();
        setEditingItem(null);
        reset();
        setDialogOpen(true);
    };

    const openEdit = (item: ServiceCatalogItem) => {
        clearErrors();
        setEditingItem(item);
        setData({
            name: item.name,
            category: item.category ?? '',
            description: item.description ?? '',
            default_price: item.defaultPriceFormatted,
            default_duration_minutes:
                item.defaultDurationMinutes !== null
                    ? String(item.defaultDurationMinutes)
                    : '',
        });
        setDialogOpen(true);
    };

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (editingItem) {
            patch(updateCatalogItem.url(editingItem.id), {
                preserveScroll: true,
                onSuccess: () => setDialogOpen(false),
            });
            return;
        }

        post(storeCatalogItem.url(), {
            preserveScroll: true,
            onSuccess: () => setDialogOpen(false),
        });
    };

    const handleToggle = (item: ServiceCatalogItem) => {
        setTogglingId(item.id);
        router.post(
            toggleCatalogItem.url(item.id),
            {},
            {
                preserveScroll: true,
                onFinish: () => setTogglingId(null),
            },
        );
    };

    const buildQuery = (overrides: Record<string, string | undefined> = {}) => {
        const query: Record<string, string> = {};
        const nextStatus = overrides.status ?? filters.status;
        const nextCategory = overrides.category ?? categoryInput;
        const nextSearch = overrides.search ?? searchInput;

        if (nextStatus && nextStatus !== 'active') {
            query.status = nextStatus;
        }
        if (nextCategory && nextCategory !== 'all') {
            query.category = nextCategory;
        }
        if (nextSearch.trim() !== '') {
            query.search = nextSearch.trim();
        }

        return query;
    };

    const applyFilters = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        router.get(serviceCatalogIndex.url({ query: buildQuery() }), {}, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    const clearFilters = () => {
        setSearchInput('');
        setCategoryInput('all');
        router.get(
            serviceCatalogIndex.url({
                query:
                    filters.status !== 'active'
                        ? { status: filters.status }
                        : {},
            }),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };

    const statusTabs: Array<{
        key: CatalogStatus;
        label: string;
        count: number;
    }> = [
        { key: 'active', label: 'Active', count: counts.active },
        { key: 'archived', label: 'Archived', count: counts.archived },
        { key: 'all', label: 'All', count: counts.all },
    ];

    const hasActiveSearchOrCategory =
        filters.search !== '' || filters.category !== 'all';

    return (
        <>
            <Head title="Service Catalog" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            Service Catalog
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Standard services, durations, and default pricing (
                            {currency}). Updating prices never alters historical
                            records.
                        </p>
                    </div>

                    {canManage && (
                        <Button type="button" onClick={openCreate}>
                            <Plus aria-hidden="true" />
                            <span>Add Service</span>
                        </Button>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {statusTabs.map((tab) => {
                        const isActive = filters.status === tab.key;

                        return (
                            <Link
                                key={tab.key}
                                href={serviceCatalogIndex.url({
                                    query: buildQuery({ status: tab.key }),
                                })}
                                preserveScroll
                                className={cn(
                                    'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
                                    isActive
                                        ? 'border-primary bg-primary text-primary-foreground'
                                        : 'border-border bg-card text-foreground hover:bg-accent',
                                )}
                            >
                                <span>{tab.label}</span>
                                <span
                                    className={cn(
                                        'rounded-full px-1.5 py-0.5 text-xs tabular-nums',
                                        isActive
                                            ? 'bg-primary-foreground/20 text-primary-foreground'
                                            : 'bg-muted text-muted-foreground',
                                    )}
                                >
                                    {tab.count}
                                </span>
                            </Link>
                        );
                    })}
                </div>

                <Card className="py-4">
                    <CardContent className="px-4 sm:px-5">
                        <form
                            onSubmit={applyFilters}
                            className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end"
                        >
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="catalog-search">Search</Label>
                                <div className="relative">
                                    <Search
                                        aria-hidden="true"
                                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                    />
                                    <Input
                                        id="catalog-search"
                                        type="search"
                                        placeholder="Search by service name or category…"
                                        value={searchInput}
                                        onChange={(event) =>
                                            setSearchInput(event.target.value)
                                        }
                                        className="pl-9"
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="catalog-category">
                                    Category
                                </Label>
                                <Select
                                    value={categoryInput}
                                    onValueChange={setCategoryInput}
                                >
                                    <SelectTrigger id="catalog-category">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            All categories
                                        </SelectItem>
                                        {categories.map((cat) => (
                                            <SelectItem key={cat} value={cat}>
                                                {cat}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex items-center gap-2">
                                <Button type="submit">Apply</Button>
                                {hasActiveSearchOrCategory && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        onClick={clearFilters}
                                        title="Clear filters"
                                        aria-label="Clear filters"
                                    >
                                        <X aria-hidden="true" />
                                    </Button>
                                )}
                            </div>
                        </form>
                    </CardContent>
                </Card>

                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {items.length === 0 ? (
                            <EmptyState
                                icon={Tags}
                                title="No catalog services yet"
                                description="Add your standard services, fees, and durations to auto-fill appointments and billing."
                                action={
                                    canManage ? (
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={openCreate}
                                        >
                                            <Plus aria-hidden="true" />
                                            <span>Add Service</span>
                                        </Button>
                                    ) : undefined
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                                        <tr>
                                            <th className="px-4 py-3">
                                                Service Name
                                            </th>
                                            <th className="px-4 py-3">
                                                Category
                                            </th>
                                            <th className="px-4 py-3">
                                                Duration
                                            </th>
                                            <th className="px-4 py-3 text-right">
                                                Default Price
                                            </th>
                                            <th className="px-4 py-3">
                                                Status
                                            </th>
                                            {canManage && (
                                                <th className="px-4 py-3 text-right">
                                                    Actions
                                                </th>
                                            )}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
                                        {items.map((item) => {
                                            const isToggling =
                                                togglingId === item.id;

                                            return (
                                                <tr
                                                    key={item.id}
                                                    className="align-middle"
                                                >
                                                    <td className="px-4 py-3">
                                                        <p className="font-medium text-foreground">
                                                            {item.name}
                                                        </p>
                                                        {item.description && (
                                                            <p className="mt-0.5 line-clamp-1 max-w-md text-xs text-muted-foreground">
                                                                {
                                                                    item.description
                                                                }
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        {item.category ? (
                                                            <Badge variant="outline">
                                                                {item.category}
                                                            </Badge>
                                                        ) : (
                                                            <span className="text-xs text-muted-foreground">
                                                                —
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                                                        {item.defaultDurationMinutes !==
                                                        null
                                                            ? `${item.defaultDurationMinutes} min`
                                                            : '—'}
                                                    </td>
                                                    <td className="px-4 py-3 text-right font-semibold whitespace-nowrap text-foreground tabular-nums">
                                                        {formatMinorAmount(
                                                            item.defaultPriceMinor,
                                                            currency,
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        <Badge
                                                            variant={
                                                                item.isActive
                                                                    ? 'success'
                                                                    : 'outline'
                                                            }
                                                        >
                                                            {item.isActive
                                                                ? 'Active'
                                                                : 'Archived'}
                                                        </Badge>
                                                    </td>
                                                    {canManage && (
                                                        <td className="px-4 py-3 text-right whitespace-nowrap">
                                                            <div className="inline-flex items-center justify-end gap-1.5">
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() =>
                                                                        openEdit(
                                                                            item,
                                                                        )
                                                                    }
                                                                >
                                                                    <Pencil aria-hidden="true" />
                                                                    <span>
                                                                        Edit
                                                                    </span>
                                                                </Button>
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    disabled={
                                                                        isToggling
                                                                    }
                                                                    onClick={() =>
                                                                        handleToggle(
                                                                            item,
                                                                        )
                                                                    }
                                                                >
                                                                    {isToggling ? (
                                                                        <Loader2
                                                                            aria-hidden="true"
                                                                            className="animate-spin"
                                                                        />
                                                                    ) : item.isActive ? (
                                                                        <Archive aria-hidden="true" />
                                                                    ) : (
                                                                        <ArchiveRestore aria-hidden="true" />
                                                                    )}
                                                                    <span>
                                                                        {item.isActive
                                                                            ? 'Archive'
                                                                            : 'Activate'}
                                                                    </span>
                                                                </Button>
                                                            </div>
                                                        </td>
                                                    )}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {editingItem ? 'Edit Service' : 'Add Service'}
                        </DialogTitle>
                        <DialogDescription>
                            Configure standard pricing and duration for quick
                            selection when logging services or payments.
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={handleSubmit}
                        className="flex flex-col gap-4"
                    >
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="catalog-name">
                                Service name
                                <span
                                    aria-hidden="true"
                                    className="text-destructive"
                                >
                                    *
                                </span>
                            </Label>
                            <Input
                                id="catalog-name"
                                required
                                value={data.name}
                                onChange={(event) =>
                                    setData('name', event.target.value)
                                }
                                placeholder="e.g. Oral Prophylaxis"
                            />
                            {errors.name && (
                                <p className="text-xs text-destructive">
                                    {errors.name}
                                </p>
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="catalog-price">
                                    Default price ({currency})
                                    <span
                                        aria-hidden="true"
                                        className="text-destructive"
                                    >
                                        *
                                    </span>
                                </Label>
                                <Input
                                    id="catalog-price"
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    required
                                    value={data.default_price}
                                    onChange={(event) =>
                                        setData(
                                            'default_price',
                                            event.target.value,
                                        )
                                    }
                                    placeholder="1200.00"
                                />
                                {errors.default_price && (
                                    <p className="text-xs text-destructive">
                                        {errors.default_price}
                                    </p>
                                )}
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="catalog-duration">
                                    Duration (minutes)
                                </Label>
                                <Input
                                    id="catalog-duration"
                                    type="number"
                                    min="1"
                                    max="1440"
                                    value={data.default_duration_minutes}
                                    onChange={(event) =>
                                        setData(
                                            'default_duration_minutes',
                                            event.target.value,
                                        )
                                    }
                                    placeholder="30"
                                />
                                {errors.default_duration_minutes && (
                                    <p className="text-xs text-destructive">
                                        {errors.default_duration_minutes}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="catalog-category-input">
                                Category (optional)
                            </Label>
                            <Input
                                id="catalog-category-input"
                                value={data.category}
                                onChange={(event) =>
                                    setData('category', event.target.value)
                                }
                                placeholder="e.g. Preventive, Consultation, Restorative"
                            />
                            {errors.category && (
                                <p className="text-xs text-destructive">
                                    {errors.category}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="catalog-description">
                                Description (optional)
                            </Label>
                            <textarea
                                id="catalog-description"
                                rows={2}
                                value={data.description}
                                onChange={(event) =>
                                    setData('description', event.target.value)
                                }
                                placeholder="Brief notes about this service…"
                                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                            />
                            {errors.description && (
                                <p className="text-xs text-destructive">
                                    {errors.description}
                                </p>
                            )}
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setDialogOpen(false)}
                                disabled={processing}
                            >
                                Cancel
                            </Button>
                            <Button type="submit" disabled={processing}>
                                {processing && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>
                                    {editingItem
                                        ? 'Save Changes'
                                        : 'Create Service'}
                                </span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}
