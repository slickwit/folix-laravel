import { Head, Link, router, setLayoutProps, useForm } from '@inertiajs/react';
import { CalendarClock, Check, Loader2, Phone, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    index as clientsIndex,
    show as showClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { index as followUpsIndex } from '@/actions/App/Http/Controllers/Workspace/FollowUpController';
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
import { EmptyState } from '@/Components/workspace/empty-state';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';
import {
    complete as completeFollowUp,
    reschedule as rescheduleFollowUp,
} from '@/routes/workspace/service-records/follow-up';

type FollowUpTab =
    | 'overdue'
    | 'due_today'
    | 'upcoming'
    | 'all_open'
    | 'completed';

type FollowUpPageItem = {
    id: string;
    clientId: string;
    clientName: string;
    clientPhone: string | null;
    title: string;
    summary: string | null;
    occurredAtLocal: string;
    nextFollowUpAt: string;
    followUpNote: string | null;
    followUpCompletedAt: string | null;
    followUpCompletedAtLocal: string | null;
    bucket: 'overdue' | 'due_today' | 'upcoming' | 'completed';
};

type FollowUpsIndexProps = {
    filters: {
        tab: FollowUpTab;
        search: string;
    };
    counts: {
        overdue: number;
        due_today: number;
        upcoming: number;
        all_open: number;
        completed: number;
    };
    timezone: string;
    todayDateLocal: string;
    followUps: {
        data: FollowUpPageItem[];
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

const BUCKET_META: Record<
    FollowUpPageItem['bucket'],
    { label: string; variant: 'danger' | 'warning' | 'info' | 'success' }
> = {
    overdue: { label: 'Overdue', variant: 'danger' },
    due_today: { label: 'Due Today', variant: 'warning' },
    upcoming: { label: 'Upcoming', variant: 'info' },
    completed: { label: 'Completed', variant: 'success' },
};

export default function FollowUpsIndex({
    filters,
    counts,
    timezone,
    todayDateLocal,
    followUps,
}: FollowUpsIndexProps) {
    const { labels } = useWorkspaceOrganization();
    const [searchInput, setSearchInput] = useState(filters.search);
    const [completingItem, setCompletingItem] =
        useState<FollowUpPageItem | null>(null);
    const [completingPending, setCompletingPending] = useState(false);
    const [reschedulingItem, setReschedulingItem] =
        useState<FollowUpPageItem | null>(null);

    const { data, setData, patch, processing, errors, reset, clearErrors } =
        useForm({
            next_follow_up_at: '',
            follow_up_note: '',
        });

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Follow-Ups',
                    href: followUpsIndex(),
                },
            ],
        });
    }, []);

    useEffect(() => {
        setSearchInput(filters.search);
    }, [filters.search]);

    const buildQuery = (overrides: { tab?: FollowUpTab; search?: string } = {}) => {
        const merged: Record<string, string> = {};
        const nextTab = overrides.tab ?? filters.tab;
        const nextSearch = overrides.search ?? searchInput;

        if (nextTab && nextTab !== 'all_open') {
            merged.tab = nextTab;
        }
        if (nextSearch.trim() !== '') {
            merged.search = nextSearch.trim();
        }

        return merged;
    };

    const handleSearch = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        router.get(followUpsIndex.url({ query: buildQuery() }), {}, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    const clearSearch = () => {
        setSearchInput('');
        router.get(
            followUpsIndex.url({ query: buildQuery({ search: '' }) }),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };

    const openReschedule = (item: FollowUpPageItem) => {
        clearErrors();
        setData({
            next_follow_up_at: item.nextFollowUpAt,
            follow_up_note: item.followUpNote ?? '',
        });
        setReschedulingItem(item);
    };

    const handleRescheduleSubmit = (
        event: React.FormEvent<HTMLFormElement>,
    ) => {
        event.preventDefault();

        if (!reschedulingItem) {
            return;
        }

        patch(rescheduleFollowUp.url(reschedulingItem.id), {
            preserveScroll: true,
            onSuccess: () => {
                setReschedulingItem(null);
                reset();
            },
        });
    };

    const handleMarkDoneConfirm = () => {
        if (!completingItem) {
            return;
        }

        setCompletingPending(true);
        router.post(
            completeFollowUp.url(completingItem.id),
            {},
            {
                preserveScroll: true,
                onSuccess: () => setCompletingItem(null),
                onFinish: () => setCompletingPending(false),
            },
        );
    };

    const tabs: Array<{ key: FollowUpTab; label: string; count: number }> = [
        { key: 'overdue', label: 'Overdue', count: counts.overdue },
        { key: 'due_today', label: 'Due Today', count: counts.due_today },
        { key: 'upcoming', label: 'Upcoming', count: counts.upcoming },
        { key: 'all_open', label: 'All Open', count: counts.all_open },
        { key: 'completed', label: 'Completed', count: counts.completed },
    ];

    const isCompletedTab = filters.tab === 'completed';

    return (
        <>
            <Head title="Follow-Ups" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                        Follow-Ups
                    </h1>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                        Scheduled follow-ups based on today ({todayDateLocal},{' '}
                        {timezone}).
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {tabs.map((tab) => {
                        const isActive = filters.tab === tab.key;

                        return (
                            <Link
                                key={tab.key}
                                href={followUpsIndex.url({
                                    query: buildQuery({ tab: tab.key }),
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
                            onSubmit={handleSearch}
                            className="flex flex-col gap-3 sm:flex-row sm:items-center"
                        >
                            <div className="relative flex-1 sm:max-w-md">
                                <Search
                                    aria-hidden="true"
                                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                />
                                <Input
                                    type="search"
                                    placeholder={`Search by ${labels.client.toLowerCase()} name, phone, or note…`}
                                    value={searchInput}
                                    onChange={(event) =>
                                        setSearchInput(event.target.value)
                                    }
                                    className="pl-9"
                                />
                            </div>
                            <div className="flex items-center gap-2">
                                <Button type="submit">Search</Button>
                                {filters.search !== '' && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        onClick={clearSearch}
                                        title="Clear search"
                                        aria-label="Clear search"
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
                        {followUps.data.length === 0 ? (
                            <EmptyState
                                icon={CalendarClock}
                                title="No follow-ups in this queue"
                                description={`Schedule a follow-up date when logging or revising a ${labels.serviceRecord.toLowerCase()}.`}
                                action={
                                    <Button asChild size="sm" variant="outline">
                                        <Link href={clientsIndex()}>
                                            <span>
                                                Open {labels.clients}
                                            </span>
                                        </Link>
                                    </Button>
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                                        <tr>
                                            <th className="px-4 py-3">
                                                {labels.client}
                                            </th>
                                            <th className="px-4 py-3">
                                                {labels.serviceRecord}
                                            </th>
                                            <th className="px-4 py-3">
                                                Follow-Up Date
                                            </th>
                                            <th className="px-4 py-3">Note</th>
                                            <th className="px-4 py-3 text-right">
                                                {isCompletedTab
                                                    ? 'Completed'
                                                    : 'Actions'}
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
                                        {followUps.data.map((item) => {
                                            const bucket =
                                                BUCKET_META[item.bucket];

                                            return (
                                                <tr
                                                    key={item.id}
                                                    className="align-top"
                                                >
                                                    <td className="px-4 py-3">
                                                        <Link
                                                            href={showClient.url(
                                                                item.clientId,
                                                            )}
                                                            prefetch
                                                            className="font-medium text-foreground underline-offset-4 hover:underline"
                                                        >
                                                            {item.clientName}
                                                        </Link>
                                                        {item.clientPhone && (
                                                            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                                                <Phone
                                                                    aria-hidden="true"
                                                                    className="size-3"
                                                                />
                                                                {
                                                                    item.clientPhone
                                                                }
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <p className="font-medium text-foreground">
                                                            {item.title}
                                                        </p>
                                                        <p className="text-xs text-muted-foreground tabular-nums">
                                                            {
                                                                item.occurredAtLocal
                                                            }
                                                        </p>
                                                        {item.summary && (
                                                            <p className="mt-0.5 line-clamp-1 max-w-xs text-xs text-muted-foreground">
                                                                {item.summary}
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        <div className="flex flex-col items-start gap-1">
                                                            <span className="text-xs font-medium text-foreground tabular-nums">
                                                                {
                                                                    item.nextFollowUpAt
                                                                }
                                                            </span>
                                                            <Badge
                                                                variant={
                                                                    bucket.variant
                                                                }
                                                            >
                                                                {bucket.label}
                                                            </Badge>
                                                        </div>
                                                    </td>
                                                    <td className="max-w-xs px-4 py-3 text-xs text-muted-foreground">
                                                        {item.followUpNote ??
                                                            '—'}
                                                    </td>
                                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                                        {isCompletedTab ? (
                                                            <span className="text-xs text-muted-foreground tabular-nums">
                                                                {item.followUpCompletedAtLocal ??
                                                                    '—'}
                                                            </span>
                                                        ) : (
                                                            <div className="inline-flex items-center justify-end gap-1.5">
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    onClick={() =>
                                                                        setCompletingItem(
                                                                            item,
                                                                        )
                                                                    }
                                                                >
                                                                    <Check aria-hidden="true" />
                                                                    <span>
                                                                        Mark
                                                                        Done
                                                                    </span>
                                                                </Button>
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    onClick={() =>
                                                                        openReschedule(
                                                                            item,
                                                                        )
                                                                    }
                                                                >
                                                                    <CalendarClock aria-hidden="true" />
                                                                    <span>
                                                                        Reschedule
                                                                    </span>
                                                                </Button>
                                                            </div>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {followUps.total > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                        <span className="tabular-nums">
                            Showing {followUps.from ?? 0}–{followUps.to ?? 0} of{' '}
                            {followUps.total} follow-ups
                        </span>

                        <div className="flex items-center gap-2">
                            {followUps.prevPageUrl ? (
                                <Button asChild variant="outline" size="sm">
                                    <Link
                                        href={followUps.prevPageUrl}
                                        preserveScroll
                                    >
                                        Previous
                                    </Link>
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled
                                >
                                    Previous
                                </Button>
                            )}

                            {followUps.nextPageUrl ? (
                                <Button asChild variant="outline" size="sm">
                                    <Link
                                        href={followUps.nextPageUrl}
                                        preserveScroll
                                    >
                                        Next
                                    </Link>
                                </Button>
                            ) : (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    disabled
                                >
                                    Next
                                </Button>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <Dialog
                open={reschedulingItem !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setReschedulingItem(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Reschedule Follow-Up</DialogTitle>
                        <DialogDescription>
                            Update the next follow-up date for{' '}
                            {reschedulingItem?.clientName ?? labels.client}.
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={handleRescheduleSubmit}
                        className="flex flex-col gap-4"
                    >
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="fu-reschedule-date">
                                Next follow-up date
                            </Label>
                            <Input
                                id="fu-reschedule-date"
                                type="date"
                                required
                                value={data.next_follow_up_at}
                                onChange={(event) =>
                                    setData(
                                        'next_follow_up_at',
                                        event.target.value,
                                    )
                                }
                            />
                            {errors.next_follow_up_at && (
                                <p className="text-xs text-destructive">
                                    {errors.next_follow_up_at}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="fu-reschedule-note">
                                Follow-up note (optional)
                            </Label>
                            <Input
                                id="fu-reschedule-note"
                                type="text"
                                maxLength={500}
                                placeholder="e.g. Confirm appointment or check progress"
                                value={data.follow_up_note}
                                onChange={(event) =>
                                    setData(
                                        'follow_up_note',
                                        event.target.value,
                                    )
                                }
                            />
                            {errors.follow_up_note && (
                                <p className="text-xs text-destructive">
                                    {errors.follow_up_note}
                                </p>
                            )}
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setReschedulingItem(null)}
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
                                <span>Save Date</span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog
                open={completingItem !== null}
                onOpenChange={(open) => {
                    if (!open && !completingPending) {
                        setCompletingItem(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Mark Follow-Up Done</DialogTitle>
                        <DialogDescription>
                            {completingItem
                                ? `Mark the follow-up for ${completingItem.clientName} (${completingItem.title}, due ${completingItem.nextFollowUpAt}) as completed?`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setCompletingItem(null)}
                            disabled={completingPending}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={handleMarkDoneConfirm}
                            disabled={completingPending}
                        >
                            {completingPending && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            <span>Confirm Done</span>
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
