import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import { History } from 'lucide-react';
import { useEffect } from 'react';
import { index as activityLogIndex } from '@/actions/App/Http/Controllers/Workspace/ActivityLogController';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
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

    const applyFilter = (next: Partial<ActivityLogProps['filters']>) => {
        router.get(
            activityLogIndex.url({
                query: {
                    category: next.category ?? filters.category,
                    actor: next.actor ?? filters.actor,
                },
            }),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };

    return (
        <>
            <Head title="Activity Log" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            Activity Log
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Org-scoped audit trail in {timezone}. Sensitive
                            intake answers, raw signatures, and invite tokens
                            are never logged.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:w-auto sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5 sm:min-w-44">
                            <Label htmlFor="activity-category">Category</Label>
                            <Select
                                value={filters.category}
                                onValueChange={(value) =>
                                    applyFilter({ category: value })
                                }
                            >
                                <SelectTrigger id="activity-category">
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
                        </div>

                        <div className="flex flex-col gap-1.5 sm:min-w-44">
                            <Label htmlFor="activity-actor">Actor</Label>
                            <Select
                                value={filters.actor}
                                onValueChange={(value) =>
                                    applyFilter({ actor: value })
                                }
                            >
                                <SelectTrigger id="activity-actor">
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
                        </div>
                    </div>
                </div>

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
                                            <th className="px-4 py-3">
                                                Timestamp
                                            </th>
                                            <th className="px-4 py-3">Actor</th>
                                            <th className="px-4 py-3">Event</th>
                                            <th className="px-4 py-3">
                                                Subject
                                            </th>
                                            <th className="px-4 py-3">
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
                                                <td className="px-4 py-3 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                                                    {entry.timestampLocal}
                                                </td>
                                                <td className="px-4 py-3 font-medium whitespace-nowrap text-foreground">
                                                    {entry.actorName}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <Badge variant="outline">
                                                            {entry.category}
                                                        </Badge>
                                                        <span className="text-foreground">
                                                            {entry.description}
                                                        </span>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                                                    {entry.subjectLabel}
                                                </td>
                                                <td className="max-w-sm px-4 py-3 text-xs break-words text-muted-foreground">
                                                    {entry.details ?? '—'}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {activities.total > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                        <span className="tabular-nums">
                            Showing {activities.from ?? 0}–{activities.to ?? 0}{' '}
                            of {activities.total} entries
                        </span>

                        <div className="flex items-center gap-2">
                            {activities.prevPageUrl ? (
                                <Button asChild variant="outline" size="sm">
                                    <Link
                                        href={activities.prevPageUrl}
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

                            {activities.nextPageUrl ? (
                                <Button asChild variant="outline" size="sm">
                                    <Link
                                        href={activities.nextPageUrl}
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
        </>
    );
}
