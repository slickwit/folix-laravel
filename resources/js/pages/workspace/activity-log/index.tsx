import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import { History } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    index as activityLogIndex,
    print as printActivityLog,
} from '@/actions/App/Http/Controllers/Workspace/ActivityLogController';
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
import { EmptyState } from '@/components/workspace/empty-state';
import { dashboard } from '@/routes';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';

type ActivityEntry = {
    id: number;
    timestampLocal: string;
    category: string;
    event: string;
    description: string;
    actorName: string;
    subjectLabel: string;
    details: string | null;
};

type ActivityLogProps = {
    filters: {
        category: string;
        actor: string;
        perPage?: number;
    };
    actors: Array<{ id: string; name: string }>;
    timezone: string;
    activities: {
        data: ActivityEntry[];
        currentPage: number;
        lastPage: number;
        total: number;
        from: number | null;
        to: number | null;
        prevPageUrl: string | null;
        nextPageUrl: string | null;
    };
};

const CATEGORY_OPTIONS = [
    { value: 'all', label: 'All categories' },
    { value: 'intake', label: 'Intake' },
    { value: 'clients', label: 'Clients' },
    { value: 'services', label: 'Services' },
    { value: 'payments', label: 'Payments' },
    { value: 'team', label: 'Team' },
    { value: 'organization', label: 'Organization' },
];

export default function ActivityLogIndex({
    filters,
    actors,
    timezone,
    activities,
}: ActivityLogProps) {
    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Activity Log',
                    href: activityLogIndex(),
                },
            ],
        });
    }, []);

    const [isFetching, setIsFetching] = useState(false);
    const { cellPaddingClass, headPaddingClass } = useTableDensity();
    const activityIds = activities.data.map((a) => a.id);
    const {
        selectedIds,
        allSelected,
        someSelected,
        isSelected,
        toggleRow,
        toggleAll,
        clearSelection,
    } = useTableSelection(activityIds);

    const applyFilter = (
        next: Partial<ActivityLogProps['filters']> & { per_page?: number },
    ) => {
        const nextCategory = next.category ?? filters.category;
        const nextActor = next.actor ?? filters.actor;
        const nextPerPage = next.per_page ?? filters.perPage ?? 10;

        router.get(
            activityLogIndex.url({
                query: {
                    ...(nextCategory !== 'all'
                        ? { category: nextCategory }
                        : {}),
                    ...(nextActor !== 'all' ? { actor: nextActor } : {}),
                    ...(nextPerPage !== 10 ? { per_page: nextPerPage } : {}),
                },
            }),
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
    if (filters.category !== 'all') {
        activeFilterChips.push({
            key: 'category',
            label: 'Category',
            value:
                CATEGORY_OPTIONS.find((c) => c.value === filters.category)
                    ?.label ?? filters.category,
            onRemove: () => applyFilter({ category: 'all' }),
        });
    }
    if (filters.actor !== 'all') {
        activeFilterChips.push({
            key: 'actor',
            label: 'Actor',
            value:
                filters.actor === 'anonymous'
                    ? 'Public Intake'
                    : (actors.find((a) => a.id === filters.actor)?.name ??
                      filters.actor),
            onRemove: () => applyFilter({ actor: 'all' }),
        });
    }

    const buildPrintUrl = (ids?: (string | number)[]) =>
        printActivityLog.url({
            query: ids
                ? { ids: ids.join(',') }
                : {
                      ...(filters.category !== 'all'
                          ? { category: filters.category }
                          : {}),
                      ...(filters.actor !== 'all'
                          ? { actor: filters.actor }
                          : {}),
                  },
        });

    return (
        <>
            <Head title="Activity Log" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                        Activity Log
                    </h1>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                        Org-scoped audit trail in {timezone}. Sensitive intake
                        answers, raw signatures, and invite tokens are never
                        logged.
                    </p>
                </div>

                <Card className="relative py-4">
                    <CardContent className="space-y-3 px-4 sm:px-5">
                        <TableFilterBar
                            isLoading={isFetching}
                            selectedCount={selectedIds.length}
                            onClearSelection={clearSelection}
                            onPrintSelected={() =>
                                router.visit(buildPrintUrl(selectedIds))
                            }
                            printMenu={
                                <TablePrintMenu
                                    currentViewIds={activityIds}
                                    selectedIds={selectedIds}
                                    buildPrintUrl={buildPrintUrl}
                                />
                            }
                        >
                            <Select
                                value={filters.category}
                                onValueChange={(value) =>
                                    applyFilter({ category: value })
                                }
                            >
                                <SelectTrigger
                                    id="activity-category"
                                    className="h-9 w-[170px]"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    {CATEGORY_OPTIONS.map((option) => (
                                        <SelectItem
                                            key={option.value}
                                            value={option.value}
                                        >
                                            {option.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <Select
                                value={filters.actor}
                                onValueChange={(value) =>
                                    applyFilter({ actor: value })
                                }
                            >
                                <SelectTrigger
                                    id="activity-actor"
                                    className="h-9 w-[180px]"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All actors
                                    </SelectItem>
                                    <SelectItem value="anonymous">
                                        Public Intake
                                    </SelectItem>
                                    {actors.map((actor) => (
                                        <SelectItem
                                            key={actor.id}
                                            value={actor.id}
                                        >
                                            {actor.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </TableFilterBar>

                        <TableActiveFilters
                            filters={activeFilterChips}
                            totalResults={activities.total}
                            onClearAll={() =>
                                applyFilter({ category: 'all', actor: 'all' })
                            }
                        />
                    </CardContent>
                </Card>

                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {activities.data.length === 0 ? (
                            <EmptyState
                                icon={History}
                                title="No activity logged yet"
                                description="Actions on intake forms, clients, service records, payments, and team settings will appear here."
                                action={
                                    <Button asChild size="sm" variant="outline">
                                        <Link href={dashboard()}>
                                            <span>Back to Dashboard</span>
                                        </Link>
                                    </Button>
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
                                                    aria-label="Select all activity entries on page"
                                                />
                                            </th>
                                            <th className={headPaddingClass}>
                                                Timestamp
                                            </th>
                                            <th className={headPaddingClass}>
                                                Actor
                                            </th>
                                            <th className={headPaddingClass}>
                                                Event
                                            </th>
                                            <th className={headPaddingClass}>
                                                Subject
                                            </th>
                                            <th className={headPaddingClass}>
                                                Details
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {activities.data.map((entry) => (
                                            <tr
                                                key={entry.id}
                                                className="align-top"
                                            >
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <Checkbox
                                                        checked={isSelected(
                                                            entry.id,
                                                        )}
                                                        onCheckedChange={(
                                                            checked,
                                                        ) =>
                                                            toggleRow(
                                                                entry.id,
                                                                checked ===
                                                                    true,
                                                            )
                                                        }
                                                        aria-label={`Select activity ${entry.id}`}
                                                    />
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} text-xs whitespace-nowrap text-muted-foreground tabular-nums`}
                                                >
                                                    {entry.timestampLocal}
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} font-medium whitespace-nowrap text-foreground`}
                                                >
                                                    {entry.actorName}
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <Badge variant="outline">
                                                            {entry.category}
                                                        </Badge>
                                                        <span className="text-foreground">
                                                            {entry.description}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} text-xs whitespace-nowrap text-muted-foreground tabular-nums`}
                                                >
                                                    {entry.subjectLabel}
                                                </td>
                                                <td
                                                    className={`max-w-sm ${cellPaddingClass} text-xs break-words text-muted-foreground`}
                                                >
                                                    {entry.details ?? '—'}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <TablePaginationBar
                            currentPage={activities.currentPage}
                            lastPage={activities.lastPage}
                            total={activities.total}
                            from={activities.from}
                            to={activities.to}
                            perPage={filters.perPage ?? 10}
                            onPerPageChange={(perPage) =>
                                applyFilter({ per_page: perPage })
                            }
                            onPageChange={(url) => {
                                if (url) {
                                    router.visit(url, { preserveScroll: true });
                                }
                            }}
                            prevPageUrl={activities.prevPageUrl}
                            nextPageUrl={activities.nextPageUrl}
                            itemLabel="entries"
                        />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
