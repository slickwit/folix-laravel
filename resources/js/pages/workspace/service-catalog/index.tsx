import { Head, Link, router, setLayoutProps, useForm } from '@inertiajs/react';
import {
    Archive,
    ArchiveRestore,
    Loader2,
    Pencil,
    Plus,
    Tags,
    Upload,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    index as serviceCatalogIndex,
    print as printServiceCatalog,
    store as storeCatalogItem,
    toggle as toggleCatalogItem,
    update as updateCatalogItem,
} from '@/actions/App/Http/Controllers/Workspace/ServiceCatalogController';
import {
    preview as previewCatalogImport,
    store as storeCatalogImport,
    template as catalogImportTemplate,
} from '@/actions/App/Http/Controllers/Workspace/ServiceCatalogImportController';
import { CsvImportDialog } from '@/components/csv-import-dialog';
import {
    TableActiveFilters,
    type ActiveFilterChip,
} from '@/components/data-table/table-active-filters';
import { TableFilterBar } from '@/components/data-table/table-filter-bar';
import { TablePaginationBar } from '@/components/data-table/table-pagination-bar';
import { TablePrintMenu } from '@/components/data-table/table-print-menu';
import { useTableDensity } from '@/components/data-table/use-table-density';
import { useTableSelection } from '@/components/data-table/use-table-selection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { EmptyState } from '@/components/workspace/empty-state';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import {
    getVerticalSampleService,
    notifyTourSampleAction,
    shouldShowTourSample,
} from '@/lib/workflow-sample-data';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';
import { cn } from '@/lib/utils';
import type { ServiceCatalogItem } from '@/types';

type CatalogStatus = 'active' | 'archived' | 'all';

type CatalogPlaceholders = {
    name: string;
    price: string;
    duration: string;
    category: string;
    summary: string;
    followUpDays: string;
    followUpNote: string;
    detailedNotes: string;
};

function getCatalogPlaceholders(
    presetKey?: string | null,
): CatalogPlaceholders {
    switch (presetKey) {
        case 'dental':
            return {
                name: 'e.g. Oral Prophylaxis',
                price: '1200.00',
                duration: '45',
                category: 'e.g. Preventive, Consultation, Restorative',
                summary: 'e.g. Routine cleaning completed',
                followUpDays: 'e.g. 180',
                followUpNote: 'e.g. Schedule 6-month recall cleaning',
                detailedNotes:
                    'Standard post-procedure instructions or chart note template…',
            };
        case 'salon':
            return {
                name: 'e.g. Classic Haircut',
                price: '350.00',
                duration: '45',
                category: 'e.g. Hair, Color, Grooming',
                summary: 'e.g. Cut and blow-dry finished as requested',
                followUpDays: 'e.g. 30',
                followUpNote: 'e.g. Suggest next trim or touch-up',
                detailedNotes:
                    'Standard styling notes, product formula, or aftercare tips…',
            };
        case 'spa':
            return {
                name: 'e.g. Aromatherapy Session',
                price: '1200.00',
                duration: '60',
                category: 'e.g. Wellness, Recovery, Facial',
                summary: 'e.g. 60-minute relaxation session completed',
                followUpDays: 'e.g. 30',
                followUpNote: 'e.g. Recommend next wellness session',
                detailedNotes:
                    'Standard session preferences or aftercare recommendations…',
            };
        case 'pet_care':
            return {
                name: 'e.g. Full Grooming',
                price: '650.00',
                duration: '90',
                category: 'e.g. Grooming, Preventive Care, Consultation',
                summary: 'e.g. Bath, coat trim, and nail clipping completed',
                followUpDays: 'e.g. 30',
                followUpNote: 'e.g. Schedule next monthly grooming visit',
                detailedNotes:
                    'Post-grooming or post-vaccine home care instructions…',
            };
        case 'tattoo_studio':
            return {
                name: 'e.g. Minimalist / Fine Line Tattoo',
                price: '1500.00',
                duration: '60',
                category: 'e.g. Tattoo, Piercing, Touch-Up',
                summary: 'e.g. Custom linework completed with sterile setup',
                followUpDays: 'e.g. 14',
                followUpNote: 'e.g. Two-week healing check',
                detailedNotes:
                    'Washing, ointment, sun protection, and healing instructions…',
            };
        default:
            return {
                name: 'e.g. Standard Service Session',
                price: '1000.00',
                duration: '60',
                category: 'e.g. Consultation, Core Service, Package',
                summary: 'e.g. Service completed as scheduled',
                followUpDays: 'e.g. 30',
                followUpNote: 'e.g. Follow up with client for next visit',
                detailedNotes:
                    'Standard service notes or follow-up instructions…',
            };
    }
}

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
    const { organization, permissions } = useWorkspaceOrganization();
    const canManage = permissions.manageServiceCatalog;
    const placeholders = getCatalogPlaceholders(organization?.presetKey);

    const [searchInput, setSearchInput] = useState(filters.search);
    const [categoryInput, setCategoryInput] = useState(filters.category);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const [editingItem, setEditingItem] = useState<ServiceCatalogItem | null>(
        null,
    );
    const [togglingId, setTogglingId] = useState<string | null>(null);

    const {
        data,
        setData,
        post,
        patch,
        processing,
        errors,
        reset,
        clearErrors,
    } = useForm({
        name: '',
        category: '',
        description: '',
        default_price: '',
        default_duration_minutes: '',
        default_summary: '',
        default_detailed_notes: '',
        default_follow_up_days: '',
        default_follow_up_note: '',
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
            default_summary: item.defaultSummary ?? '',
            default_detailed_notes: item.defaultDetailedNotes ?? '',
            default_follow_up_days:
                item.defaultFollowUpDays !== null &&
                item.defaultFollowUpDays !== undefined
                    ? String(item.defaultFollowUpDays)
                    : '',
            default_follow_up_note: item.defaultFollowUpNote ?? '',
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

    const [isFetching, setIsFetching] = useState(false);
    const { cellPaddingClass, headPaddingClass } = useTableDensity();
    const itemIds = items.map((item) => item.id);
    const {
        selectedIds,
        allSelected,
        someSelected,
        isSelected,
        toggleRow,
        toggleAll,
        clearSelection,
    } = useTableSelection(itemIds);

    const visitWithFilters = (
        overrides?: Partial<{
            status: CatalogStatus;
            category: string;
            search: string;
        }>,
    ) => {
        router.get(
            serviceCatalogIndex.url({ query: buildQuery(overrides) }),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setIsFetching(true),
                onFinish: () => setIsFetching(false),
            },
        );
    };

    const clearFilters = () => {
        setSearchInput('');
        setCategoryInput('all');
        router.get(
            serviceCatalogIndex.url(),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setIsFetching(true),
                onFinish: () => setIsFetching(false),
            },
        );
    };

    const activeFilterChips: ActiveFilterChip[] = [];
    if (filters.status !== 'active') {
        activeFilterChips.push({
            key: 'status',
            label: 'Status',
            value: filters.status,
            onRemove: () => visitWithFilters({ status: 'active' }),
        });
    }
    if (filters.category !== 'all') {
        activeFilterChips.push({
            key: 'category',
            label: 'Category',
            value: filters.category,
            onRemove: () => {
                setCategoryInput('all');
                visitWithFilters({ category: 'all' });
            },
        });
    }
    if (filters.search !== '') {
        activeFilterChips.push({
            key: 'search',
            label: 'Search',
            value: `"${filters.search}"`,
            onRemove: () => {
                setSearchInput('');
                visitWithFilters({ search: '' });
            },
        });
    }

    const tourActive = useWorkflowTourStore((state) => state.tourActive);
    const activeTourId = useWorkflowTourStore((state) => state.activeTourId);
    const showTourSample = shouldShowTourSample(tourActive, activeTourId, [
        'service-catalog',
    ]);
    const sampleService = getVerticalSampleService(organization?.presetKey);

    const buildPrintUrl = (ids?: (string | number)[]) =>
        printServiceCatalog.url({
            query: ids
                ? { ids: ids.join(',') }
                : buildQuery({
                      status: filters.status,
                      category: filters.category,
                      search: filters.search,
                  }),
        });

    const statusTabs: Array<{
        key: CatalogStatus;
        label: string;
        count: number;
    }> = [
        { key: 'active', label: 'Active', count: counts.active },
        { key: 'archived', label: 'Archived', count: counts.archived },
        { key: 'all', label: 'All', count: counts.all },
    ];

    return (
        <>
            <Head title="Service Catalog" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                    <div className="min-w-0">
                        <h1
                            data-tour="service-catalog-header"
                            className="text-2xl font-semibold tracking-tight text-foreground"
                        >
                            Service Catalog
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Standard services, durations, and default pricing (
                            {currency}). Updating prices never alters historical
                            records.
                        </p>
                    </div>

                    {canManage && (
                        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
                            <Button
                                type="button"
                                variant="outline"
                                data-tour="catalog-import-button"
                                onClick={() => setImportOpen(true)}
                            >
                                <Upload aria-hidden="true" />
                                <span>Import CSV</span>
                            </Button>

                            <Button
                                type="button"
                                data-tour="catalog-new-button"
                                onClick={openCreate}
                            >
                                <Plus aria-hidden="true" />
                                <span>Add Service</span>
                            </Button>
                        </div>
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
                                    'inline-flex h-8 items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors sm:text-sm',
                                    isActive
                                        ? 'border-primary bg-primary text-primary-foreground'
                                        : 'border-border bg-card text-foreground hover:bg-accent',
                                )}
                            >
                                <span>{tab.label}</span>
                                <span
                                    className={cn(
                                        'rounded-md px-1.5 py-0.5 text-[11px] tabular-nums',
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

                <Card className="relative py-4">
                    <CardContent className="space-y-3 px-4 sm:px-5">
                        <TableFilterBar
                            searchValue={searchInput}
                            onSearchChange={setSearchInput}
                            onDebouncedSearch={(value) =>
                                visitWithFilters({ search: value })
                            }
                            searchPlaceholder="Search by service name or category…"
                            searchAriaLabel="Search service catalog"
                            isLoading={isFetching}
                            selectedCount={selectedIds.length}
                            onClearSelection={clearSelection}
                            onPrintSelected={() =>
                                router.visit(buildPrintUrl(selectedIds))
                            }
                            printMenu={
                                <TablePrintMenu
                                    currentViewIds={itemIds}
                                    selectedIds={selectedIds}
                                    buildPrintUrl={buildPrintUrl}
                                />
                            }
                        >
                            <Select
                                value={categoryInput}
                                onValueChange={(value) => {
                                    setCategoryInput(value);
                                    visitWithFilters({ category: value });
                                }}
                            >
                                <SelectTrigger
                                    id="catalog-category"
                                    className="h-9 w-[180px]"
                                >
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
                        </TableFilterBar>

                        <TableActiveFilters
                            filters={activeFilterChips}
                            totalResults={items.length}
                            onClearAll={clearFilters}
                        />
                    </CardContent>
                </Card>

                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {items.length === 0 && !showTourSample ? (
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
                                            <th
                                                className={`w-10 ${headPaddingClass}`}
                                            >
                                                <Checkbox
                                                    checked={
                                                        allSelected
                                                            ? true
                                                            : someSelected
                                                              ? 'indeterminate'
                                                              : false
                                                    }
                                                    onCheckedChange={(
                                                        checked,
                                                    ) =>
                                                        toggleAll(
                                                            checked === true,
                                                        )
                                                    }
                                                    aria-label="Select all catalog items"
                                                />
                                            </th>
                                            <th className={headPaddingClass}>
                                                Service Name
                                            </th>
                                            <th className={headPaddingClass}>
                                                Category
                                            </th>
                                            <th className={headPaddingClass}>
                                                Duration
                                            </th>
                                            <th
                                                className={`${headPaddingClass} text-right`}
                                            >
                                                Default Price
                                            </th>
                                            <th className={headPaddingClass}>
                                                Status
                                            </th>
                                            {canManage && (
                                                <th
                                                    className={`${headPaddingClass} text-right`}
                                                >
                                                    Actions
                                                </th>
                                            )}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
                                        {showTourSample && (
                                            <tr className="border-l-2 border-l-primary bg-primary/[0.03] align-middle">
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <Checkbox
                                                        disabled
                                                        aria-label="Sample catalog row"
                                                    />
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <div className="flex flex-col gap-0.5">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="font-medium text-foreground">
                                                                {
                                                                    sampleService.title
                                                                }
                                                            </span>
                                                            <Badge variant="tagAccent">
                                                                Tour Sample
                                                            </Badge>
                                                        </div>
                                                        <span className="text-xs text-muted-foreground">
                                                            Has defaults ·
                                                            Follow-up:{' '}
                                                            {
                                                                sampleService.followUpDays
                                                            }
                                                            d
                                                        </span>
                                                    </div>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    {sampleService.category}
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} tabular-nums`}
                                                >
                                                    {
                                                        sampleService.durationMinutes
                                                    }{' '}
                                                    min
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} text-right font-medium text-foreground tabular-nums`}
                                                >
                                                    {formatMinorAmount(
                                                        sampleService.priceMinor,
                                                        currency,
                                                    )}
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <Badge variant="success">
                                                        Active
                                                    </Badge>
                                                </td>
                                                {canManage && (
                                                    <td
                                                        className={`${cellPaddingClass} text-right`}
                                                    >
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            data-tour="sample-catalog-edit-btn"
                                                            onClick={
                                                                notifyTourSampleAction
                                                            }
                                                        >
                                                            <Pencil aria-hidden="true" />
                                                            <span>Edit</span>
                                                        </Button>
                                                    </td>
                                                )}
                                            </tr>
                                        )}
                                        {items.map((item) => {
                                            const isToggling =
                                                togglingId === item.id;

                                            return (
                                                <tr
                                                    key={item.id}
                                                    className="align-middle"
                                                >
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <Checkbox
                                                            checked={isSelected(
                                                                item.id,
                                                            )}
                                                            onCheckedChange={(
                                                                checked,
                                                            ) =>
                                                                toggleRow(
                                                                    item.id,
                                                                    checked ===
                                                                        true,
                                                                )
                                                            }
                                                            aria-label={`Select ${item.name}`}
                                                        />
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <div className="flex flex-col gap-0.5">
                                                            <span className="font-medium text-foreground">
                                                                {item.name}
                                                            </span>
                                                            {item.description && (
                                                                <span className="line-clamp-1 max-w-md text-xs text-muted-foreground">
                                                                    {
                                                                        item.description
                                                                    }
                                                                </span>
                                                            )}
                                                            {(item.defaultSummary ||
                                                                item.defaultDetailedNotes ||
                                                                item.defaultFollowUpDays ||
                                                                item.defaultFollowUpNote) && (
                                                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                                                    <Badge
                                                                        variant="secondary"
                                                                        className="px-1.5 py-0 text-[10px] font-medium"
                                                                    >
                                                                        {item.defaultFollowUpDays
                                                                            ? `Follow-up: ${item.defaultFollowUpDays}d`
                                                                            : 'Has defaults'}
                                                                    </Badge>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} whitespace-nowrap`}
                                                    >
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
                        <TablePaginationBar
                            total={items.length}
                            showPagination={false}
                            itemLabel="services"
                        />
                    </CardContent>
                </Card>
            </div>

            <Sheet open={dialogOpen} onOpenChange={setDialogOpen}>
                <SheetContent
                    side="right"
                    className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-xl"
                >
                    <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                        <SheetTitle>
                            {editingItem ? 'Edit Service' : 'Add Service'}
                        </SheetTitle>
                        <SheetDescription>
                            Configure standard pricing and duration for quick
                            selection when logging services or payments.
                        </SheetDescription>
                    </SheetHeader>

                    <form
                        onSubmit={handleSubmit}
                        className="flex min-h-0 flex-1 flex-col overflow-hidden"
                    >
                        <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4">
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
                                    autoCapitalize="words"
                                    value={data.name}
                                    onChange={(event) =>
                                        setData('name', event.target.value)
                                    }
                                    placeholder={placeholders.name}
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
                                        placeholder={placeholders.price}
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
                                        placeholder={placeholders.duration}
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
                                    autoCapitalize="words"
                                    value={data.category}
                                    onChange={(event) =>
                                        setData('category', event.target.value)
                                    }
                                    placeholder={placeholders.category}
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
                                        setData(
                                            'description',
                                            event.target.value,
                                        )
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

                            <div className="space-y-3 rounded-xl border bg-muted/20 p-3.5">
                                <div>
                                    <p className="text-sm font-medium text-foreground">
                                        Default Service Record Fields (optional)
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        Auto-filled when selecting this service
                                        in the visit composer.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <div className="flex flex-col gap-1.5">
                                        <Label htmlFor="catalog-default-summary">
                                            Default Summary
                                        </Label>
                                        <Input
                                            id="catalog-default-summary"
                                            autoCapitalize="sentences"
                                            maxLength={255}
                                            value={data.default_summary}
                                            onChange={(event) =>
                                                setData(
                                                    'default_summary',
                                                    event.target.value,
                                                )
                                            }
                                            placeholder={placeholders.summary}
                                        />
                                        {errors.default_summary && (
                                            <p className="text-xs text-destructive">
                                                {errors.default_summary}
                                            </p>
                                        )}
                                    </div>

                                    <div className="flex flex-col gap-1.5">
                                        <Label htmlFor="catalog-default-followup-days">
                                            Default Follow-Up (Days)
                                        </Label>
                                        <Input
                                            id="catalog-default-followup-days"
                                            type="number"
                                            min="1"
                                            max="730"
                                            value={data.default_follow_up_days}
                                            onChange={(event) =>
                                                setData(
                                                    'default_follow_up_days',
                                                    event.target.value,
                                                )
                                            }
                                            placeholder={
                                                placeholders.followUpDays
                                            }
                                        />
                                        {errors.default_follow_up_days && (
                                            <p className="text-xs text-destructive">
                                                {errors.default_follow_up_days}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="catalog-default-followup-note">
                                        Default Follow-Up Note
                                    </Label>
                                    <Input
                                        id="catalog-default-followup-note"
                                        autoCapitalize="sentences"
                                        maxLength={255}
                                        value={data.default_follow_up_note}
                                        onChange={(event) =>
                                            setData(
                                                'default_follow_up_note',
                                                event.target.value,
                                            )
                                        }
                                        placeholder={placeholders.followUpNote}
                                    />
                                    {errors.default_follow_up_note && (
                                        <p className="text-xs text-destructive">
                                            {errors.default_follow_up_note}
                                        </p>
                                    )}
                                </div>

                                <div className="flex flex-col gap-1.5">
                                    <Label htmlFor="catalog-default-detailed-notes">
                                        Default Detailed Notes
                                    </Label>
                                    <textarea
                                        id="catalog-default-detailed-notes"
                                        rows={3}
                                        maxLength={5000}
                                        value={data.default_detailed_notes}
                                        onChange={(event) =>
                                            setData(
                                                'default_detailed_notes',
                                                event.target.value,
                                            )
                                        }
                                        placeholder={placeholders.detailedNotes}
                                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                    />
                                    {errors.default_detailed_notes && (
                                        <p className="text-xs text-destructive">
                                            {errors.default_detailed_notes}
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>

                        <SheetFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/70 px-5 py-3.5 sm:flex-row sm:justify-end">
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
                        </SheetFooter>
                    </form>
                </SheetContent>
            </Sheet>

            <CsvImportDialog
                open={importOpen}
                onOpenChange={setImportOpen}
                title="Import Service Catalog from CSV"
                description="Upload a CSV file to bulk-add standard services, prices, and durations. Preview and check for duplicates before saving."
                entityLabel="Services"
                templateUrl={catalogImportTemplate.url()}
                previewUrl={previewCatalogImport.url()}
                importUrl={storeCatalogImport.url()}
                expectedColumns={[
                    'name',
                    'category',
                    'default_price',
                    'default_duration_minutes',
                    'description',
                ]}
                previewColumns={[
                    { key: 'name', label: 'Name' },
                    { key: 'category', label: 'Category' },
                    { key: 'default_price', label: 'Price' },
                    { key: 'default_duration_minutes', label: 'Min' },
                ]}
            />
        </>
    );
}
