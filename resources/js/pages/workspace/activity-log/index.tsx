import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import { History, Loader2, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    index as activityLogIndex,
    print as printActivityLog,
    revert as revertActivityLog,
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
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/workspace/empty-state';
import { cn } from '@/lib/utils';
import { dashboard } from '@/routes';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';

type ActivityEntry = {
    id: number;
    timestampLocal: string;
    category: string;
    event: string;
    description: string;
    actorName: string;
    impersonatedByName?: string | null;
    subjectLabel: string;
    details: string | null;
    can_revert: boolean;
    is_reverted: boolean;
    revert_summary: string | null;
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
    { value: 'impersonation', label: 'Support (View As)' },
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
    const [pendingRevert, setPendingRevert] = useState<ActivityEntry | null>(
        null,
    );
    const [isReverting, setIsReverting] = useState(false);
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

    const handleConfirmRevert = () => {
        if (!pendingRevert) {
            return;
        }

        setIsReverting(true);
        router.post(
            revertActivityLog.url(pendingRevert.id),
            {},
            {
                preserveScroll: true,
                onFinish: () => {
                    setIsReverting(false);
                    setPendingRevert(null);
                },
            },
        );
    };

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
                                            <th
                                                className={`${headPaddingClass} text-right`}
                                            >
                                                Action
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
                                        {activities.data.map((entry) => (
                                            <tr
                                                key={entry.id}
                                                className={cn(
                                                    'align-top transition-colors hover:bg-muted/35',
                                                    isSelected(entry.id) &&
                                                        'bg-primary/[0.04]',
                                                )}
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
                                                    <div className="flex flex-col items-start gap-0.5">
                                                        <span>
                                                            {entry.actorName}
                                                        </span>
                                                        {entry.impersonatedByName && (
                                                            <Tooltip>
                                                                <TooltipTrigger
                                                                    asChild
                                                                >
                                                                    <Badge
                                                                        variant="secondary"
                                                                        className="cursor-default px-1.5 py-0 text-[10px] font-normal text-muted-foreground"
                                                                    >
                                                                        via
                                                                        Folix
                                                                        Support
                                                                    </Badge>
                                                                </TooltipTrigger>
                                                                <TooltipContent>
                                                                    Support
                                                                    admin:{' '}
                                                                    {
                                                                        entry.impersonatedByName
                                                                    }
                                                                </TooltipContent>
                                                            </Tooltip>
                                                        )}
                                                    </div>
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
                                                <td
                                                    className={`${cellPaddingClass} text-right whitespace-nowrap`}
                                                >
                                                    {entry.is_reverted ? (
                                                        <Badge
                                                            variant="secondary"
                                                            className="text-muted-foreground"
                                                        >
                                                            Reverted
                                                        </Badge>
                                                    ) : entry.can_revert ? (
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            onClick={() =>
                                                                setPendingRevert(
                                                                    entry,
                                                                )
                                                            }
                                                        >
                                                            <RotateCcw
                                                                aria-hidden="true"
                                                                className="mr-1.5 size-3.5"
                                                            />
                                                            Revert
                                                        </Button>
                                                    ) : null}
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

            <AlertDialog
                open={pendingRevert !== null}
                onOpenChange={(open) => {
                    if (!open && !isReverting) {
                        setPendingRevert(null);
                    }
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Revert this action?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {pendingRevert?.revert_summary ??
                                'This will restore the previous operational state and record a new reverted entry in the Activity Log.'}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={isReverting}>
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            disabled={isReverting}
                            onClick={(event) => {
                                event.preventDefault();
                                handleConfirmRevert();
                            }}
                        >
                            {isReverting && (
                                <Loader2
                                    aria-hidden="true"
                                    className="mr-1.5 size-4 animate-spin"
                                />
                            )}
                            Confirm Revert
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
