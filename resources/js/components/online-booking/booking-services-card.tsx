import { Link } from '@inertiajs/react';
import {
    ChevronLeft,
    ChevronRight,
    ExternalLink,
    Eye,
    EyeOff,
    Loader2,
    Search,
    X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
    formatBookingMoney,
    type OnlineBookingServiceRow,
} from '@/components/online-booking/online-booking-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';

type BookingServicesCardProps = {
    services: OnlineBookingServiceRow[];
    defaultDurationMinutes: number;
    currency: string;
    isDirty: boolean;
    saving: boolean;
    sectionId?: string;
    stepNumber?: number;
    dataTour?: string;
    serviceCatalogUrl?: string;
    onChangeServices: (next: OnlineBookingServiceRow[]) => void;
    onSaveServices: () => void;
};

type VisibilityFilter = 'all' | 'bookable' | 'hidden';

const PAGE_SIZE = 12;

export function BookingServicesCard({
    services,
    defaultDurationMinutes,
    currency,
    isDirty,
    saving,
    sectionId,
    stepNumber,
    dataTour,
    serviceCatalogUrl,
    onChangeServices,
    onSaveServices,
}: BookingServicesCardProps) {
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState<string>('__all__');
    const [visibilityFilter, setVisibilityFilter] =
        useState<VisibilityFilter>('all');
    const [page, setPage] = useState(1);

    const bookableTotal = useMemo(
        () => services.filter((item) => item.is_bookable_online).length,
        [services],
    );

    const categories = useMemo(() => {
        const map = new Map<string, { total: number; bookable: number }>();
        for (const svc of services) {
            const label = svc.category?.trim() || 'Uncategorized';
            const current = map.get(label) ?? { total: 0, bookable: 0 };
            current.total += 1;
            if (svc.is_bookable_online) {
                current.bookable += 1;
            }
            map.set(label, current);
        }
        return Array.from(map.entries()).map(([name, counts]) => ({
            name,
            ...counts,
        }));
    }, [services]);

    const filteredServices = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return services.filter((svc) => {
            const cat = svc.category?.trim() || 'Uncategorized';
            if (selectedCategory !== '__all__' && cat !== selectedCategory) {
                return false;
            }
            if (visibilityFilter === 'bookable' && !svc.is_bookable_online) {
                return false;
            }
            if (visibilityFilter === 'hidden' && svc.is_bookable_online) {
                return false;
            }
            if (!q) {
                return true;
            }
            return (
                svc.name.toLowerCase().includes(q) ||
                cat.toLowerCase().includes(q)
            );
        });
    }, [searchQuery, selectedCategory, services, visibilityFilter]);

    const totalPages = Math.max(
        1,
        Math.ceil(filteredServices.length / PAGE_SIZE),
    );
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * PAGE_SIZE;
    const paginatedServices = filteredServices.slice(
        startIdx,
        startIdx + PAGE_SIZE,
    );

    function handleSetBulkVisibility(bookable: boolean) {
        if (filteredServices.length === 0) {
            return;
        }
        const targetIds = new Set(filteredServices.map((item) => item.id));
        onChangeServices(
            services.map((item) =>
                targetIds.has(item.id)
                    ? { ...item, is_bookable_online: bookable }
                    : item,
            ),
        );
    }

    function resetFilters() {
        setSearchQuery('');
        setSelectedCategory('__all__');
        setVisibilityFilter('all');
        setPage(1);
    }

    const activeBookableCount = useMemo(
        () =>
            services.filter((item) => item.is_active && item.is_bookable_online)
                .length,
        [services],
    );

    return (
        <Card
            id={sectionId}
            data-tour={dataTour}
            className="scroll-mt-24 border-border/80"
        >
            <CardHeader className="space-y-4 border-b border-dashed border-border/70 pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                            {stepNumber !== undefined && (
                                <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-emerald-500/15 text-[11px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                                    {stepNumber}
                                </span>
                            )}
                            <CardTitle className="text-base">
                                {stepNumber !== undefined
                                    ? 'Bookable Services'
                                    : 'Service Online Visibility'}
                            </CardTitle>
                            <Badge
                                variant="outline"
                                className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 tabular-nums dark:text-emerald-300"
                            >
                                {activeBookableCount} active bookable
                            </Badge>
                            {isDirty && (
                                <Badge
                                    variant="outline"
                                    className="border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                >
                                    Unsaved
                                </Badge>
                            )}
                        </div>
                        <CardDescription>
                            Choose which catalog services appear on your public
                            booking page and optionally override duration.
                        </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        {serviceCatalogUrl && (
                            <Button
                                asChild
                                type="button"
                                variant="outline"
                                size="sm"
                            >
                                <Link href={serviceCatalogUrl}>
                                    <ExternalLink className="mr-1.5 size-3.5" />
                                    Services
                                </Link>
                            </Button>
                        )}
                        <Button
                            type="button"
                            size="sm"
                            disabled={
                                saving || !isDirty || services.length === 0
                            }
                            onClick={onSaveServices}
                            className="bg-emerald-600 text-white hover:bg-emerald-700"
                        >
                            {saving && (
                                <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                            )}
                            Save Services
                        </Button>
                    </div>
                </div>

                {services.length > 0 && (
                    <div className="space-y-3">
                        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                            <div className="flex flex-1 flex-wrap items-center gap-2">
                                <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
                                    <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        value={searchQuery}
                                        onChange={(e) => {
                                            setSearchQuery(e.target.value);
                                            setPage(1);
                                        }}
                                        placeholder="Search services..."
                                        className="h-8 pr-8 pl-8 text-xs"
                                    />
                                    {searchQuery && (
                                        <button
                                            type="button"
                                            aria-label="Clear search"
                                            onClick={() => {
                                                setSearchQuery('');
                                                setPage(1);
                                            }}
                                            className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                        >
                                            <X className="size-3.5" />
                                        </button>
                                    )}
                                </div>

                                <div className="inline-flex rounded-lg border border-border bg-muted/30 p-0.5">
                                    {(
                                        [
                                            { key: 'all', label: 'All' },
                                            {
                                                key: 'bookable',
                                                label: 'Bookable',
                                            },
                                            { key: 'hidden', label: 'Hidden' },
                                        ] as const
                                    ).map((item) => (
                                        <button
                                            key={item.key}
                                            type="button"
                                            onClick={() => {
                                                setVisibilityFilter(item.key);
                                                setPage(1);
                                            }}
                                            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                                                visibilityFilter === item.key
                                                    ? 'bg-card text-foreground shadow-2xs'
                                                    : 'text-muted-foreground hover:text-foreground'
                                            }`}
                                        >
                                            {item.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs"
                                    disabled={filteredServices.length === 0}
                                    onClick={() =>
                                        handleSetBulkVisibility(true)
                                    }
                                >
                                    <Eye className="mr-1.5 size-3.5 text-emerald-500" />
                                    Show visible
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 text-xs"
                                    disabled={filteredServices.length === 0}
                                    onClick={() =>
                                        handleSetBulkVisibility(false)
                                    }
                                >
                                    <EyeOff className="mr-1.5 size-3.5 text-muted-foreground" />
                                    Hide visible
                                </Button>
                            </div>
                        </div>

                        {categories.length >= 2 && (
                            <div className="flex gap-1.5 overflow-x-auto pb-1">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedCategory('__all__');
                                        setPage(1);
                                    }}
                                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                                        selectedCategory === '__all__'
                                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                            : 'border-border bg-muted/25 text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    All
                                    <span className="text-[11px] opacity-80 tabular-nums">
                                        {bookableTotal}/{services.length}
                                    </span>
                                </button>
                                {categories.map((cat) => {
                                    const active =
                                        selectedCategory === cat.name;
                                    return (
                                        <button
                                            key={cat.name}
                                            type="button"
                                            onClick={() => {
                                                setSelectedCategory(cat.name);
                                                setPage(1);
                                            }}
                                            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                                                active
                                                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                    : 'border-border bg-muted/25 text-muted-foreground hover:text-foreground'
                                            }`}
                                        >
                                            {cat.name}
                                            <span className="text-[11px] opacity-80 tabular-nums">
                                                {cat.bookable}/{cat.total}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </CardHeader>

            <CardContent className="p-0">
                {services.length === 0 ? (
                    <p className="px-6 py-8 text-center text-xs text-muted-foreground">
                        No services in your catalog yet. Add services in Service
                        Catalog first.
                    </p>
                ) : filteredServices.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
                        <p className="text-xs text-muted-foreground">
                            No services match your current filters.
                        </p>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={resetFilters}
                        >
                            Clear filters
                        </Button>
                    </div>
                ) : (
                    <>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="border-b border-dashed border-border/70 bg-muted/25 text-xs text-muted-foreground">
                                    <tr>
                                        <th className="px-4 py-2.5 font-medium">
                                            Service
                                        </th>
                                        <th className="px-4 py-2.5 font-medium">
                                            Rate
                                        </th>
                                        <th className="px-4 py-2.5 font-medium">
                                            Duration Override
                                        </th>
                                        <th className="px-4 py-2.5 text-right font-medium">
                                            Bookable Online
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-dashed divide-border/70">
                                    {paginatedServices.map((svc) => {
                                        const fallbackDuration =
                                            svc.default_duration_minutes ??
                                            defaultDurationMinutes;
                                        return (
                                            <tr
                                                key={svc.id}
                                                className="transition-colors hover:bg-muted/35"
                                            >
                                                <td className="px-4 py-2.5">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <p className="text-sm font-medium">
                                                            {svc.name}
                                                        </p>
                                                        {!svc.is_active && (
                                                            <Badge
                                                                variant="outline"
                                                                className="text-[10px]"
                                                            >
                                                                Inactive in
                                                                catalog
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-muted-foreground">
                                                        {svc.category?.trim() ||
                                                            'Uncategorized'}
                                                    </p>
                                                </td>
                                                <td className="px-4 py-2.5 text-xs tabular-nums">
                                                    {formatBookingMoney(
                                                        svc.default_price_minor,
                                                        currency,
                                                    )}
                                                </td>
                                                <td className="px-4 py-2.5">
                                                    <div className="flex items-center gap-2">
                                                        <Input
                                                            type="number"
                                                            min={5}
                                                            max={480}
                                                            placeholder={`Default: ${fallbackDuration}`}
                                                            value={
                                                                svc.booking_duration_minutes ??
                                                                ''
                                                            }
                                                            onChange={(e) => {
                                                                const val =
                                                                    e.target.value.trim();
                                                                onChangeServices(
                                                                    services.map(
                                                                        (
                                                                            item,
                                                                        ) =>
                                                                            item.id ===
                                                                            svc.id
                                                                                ? {
                                                                                      ...item,
                                                                                      booking_duration_minutes:
                                                                                          val ===
                                                                                          ''
                                                                                              ? null
                                                                                              : Number(
                                                                                                    val,
                                                                                                ),
                                                                                  }
                                                                                : item,
                                                                    ),
                                                                );
                                                            }}
                                                            className="h-8 w-28 text-xs tabular-nums"
                                                        />
                                                        <span className="text-[11px] text-muted-foreground tabular-nums">
                                                            min
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-2.5 text-right">
                                                    <Switch
                                                        checked={
                                                            svc.is_bookable_online
                                                        }
                                                        onCheckedChange={(
                                                            checked,
                                                        ) =>
                                                            onChangeServices(
                                                                services.map(
                                                                    (item) =>
                                                                        item.id ===
                                                                        svc.id
                                                                            ? {
                                                                                  ...item,
                                                                                  is_bookable_online:
                                                                                      checked,
                                                                              }
                                                                            : item,
                                                                ),
                                                            )
                                                        }
                                                    />
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {filteredServices.length > PAGE_SIZE && (
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-border/70 px-4 py-3 text-xs text-muted-foreground">
                                <span className="tabular-nums">
                                    Showing {startIdx + 1}–
                                    {Math.min(
                                        startIdx + PAGE_SIZE,
                                        filteredServices.length,
                                    )}{' '}
                                    of {filteredServices.length}
                                </span>
                                <div className="flex items-center gap-1.5">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 px-2.5 text-xs"
                                        disabled={safePage <= 1}
                                        onClick={() =>
                                            setPage((p) => Math.max(1, p - 1))
                                        }
                                    >
                                        <ChevronLeft className="mr-1 size-3.5" />
                                        Prev
                                    </Button>
                                    <span className="px-1.5 font-medium text-foreground tabular-nums">
                                        {safePage} / {totalPages}
                                    </span>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 px-2.5 text-xs"
                                        disabled={safePage >= totalPages}
                                        onClick={() =>
                                            setPage((p) =>
                                                Math.min(totalPages, p + 1),
                                            )
                                        }
                                    >
                                        Next
                                        <ChevronRight className="ml-1 size-3.5" />
                                    </Button>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}
