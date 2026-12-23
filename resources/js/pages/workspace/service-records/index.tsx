import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import { FileText, Phone, Printer, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    index as clientsIndex,
    show as showClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { index as serviceRecordsIndex } from '@/actions/App/Http/Controllers/Workspace/ServiceRecordController';
import { show as printServiceRecord } from '@/actions/App/Http/Controllers/Workspace/ServiceRecordPrintController';
import { DentalServiceRecordBadge } from '@/components/modules/dental/dental-service-record-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EmptyState } from '@/components/workspace/empty-state';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';
import type { MetadataMap } from '@/types';

type FollowUpFilter = 'all' | 'open' | 'completed' | 'none';

type ServiceRecordListItem = {
    id: string;
    clientId: string;
    clientName: string;
    clientPhone: string | null;
    title: string;
    summary: string | null;
    occurredAt: string;
    occurredAtLocal: string;
    metadata: MetadataMap | null;
    recordedByName: string | null;
    nextFollowUpAt: string | null;
    followUpCompletedAt: string | null;
    followUpBucket: 'overdue' | 'due_today' | 'upcoming' | 'completed' | 'none';
    paymentSummary: {
        confirmedMinor: number;
        pendingMinor: number;
        voidedCount: number;
        currency: string;
        status: 'paid' | 'pending' | 'voided' | 'unpaid';
    };
};

type ServiceRecordsIndexProps = {
    filters: {
        search: string;
        date_from: string;
        date_to: string;
        follow_up: FollowUpFilter;
    };
    counts: {
        all: number;
        open: number;
        completed: number;
        none: number;
    };
    timezone: string;
    records: {
        data: ServiceRecordListItem[];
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

const FOLLOW_UP_META: Record<
    Exclude<ServiceRecordListItem['followUpBucket'], 'none'>,
    { label: string; variant: 'danger' | 'warning' | 'info' | 'success' }
> = {
    overdue: { label: 'Overdue', variant: 'danger' },
    due_today: { label: 'Due Today', variant: 'warning' },
    upcoming: { label: 'Upcoming', variant: 'info' },
    completed: { label: 'Completed', variant: 'success' },
};

export default function ServiceRecordsIndex({
    filters,
    counts,
    timezone,
    records,
}: ServiceRecordsIndexProps) {
    const { organization, labels } = useWorkspaceOrganization();
    const isDental = organization?.presetKey === 'dental';
    const [searchInput, setSearchInput] = useState(filters.search);
    const [dateFromInput, setDateFromInput] = useState(filters.date_from);
    const [dateToInput, setDateToInput] = useState(filters.date_to);

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: labels.serviceRecords,
                    href: serviceRecordsIndex(),
                },
            ],
        });
    }, [labels.serviceRecords]);

    useEffect(() => {
        setSearchInput(filters.search);
        setDateFromInput(filters.date_from);
        setDateToInput(filters.date_to);
    }, [filters.search, filters.date_from, filters.date_to]);

    const buildQuery = (overrides: Record<string, string | undefined> = {}) => {
        const query: Record<string, string> = {};
        const nextFollowUp = overrides.follow_up ?? filters.follow_up;
        const nextSearch = overrides.search ?? searchInput;
        const nextDateFrom = overrides.date_from ?? dateFromInput;
        const nextDateTo = overrides.date_to ?? dateToInput;

        if (nextFollowUp && nextFollowUp !== 'all') {
            query.follow_up = nextFollowUp;
        }
        if (nextSearch.trim() !== '') {
            query.search = nextSearch.trim();
        }
        if (nextDateFrom !== '') {
            query.date_from = nextDateFrom;
        }
        if (nextDateTo !== '') {
            query.date_to = nextDateTo;
        }

        return query;
    };

    const applyFilters = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        router.get(serviceRecordsIndex.url({ query: buildQuery() }), {}, {
            preserveState: true,
            preserveScroll: true,
            replace: true,
        });
    };

    const clearFilters = () => {
        setSearchInput('');
        setDateFromInput('');
        setDateToInput('');
        router.get(
            serviceRecordsIndex.url({
                query:
                    filters.follow_up !== 'all'
                        ? { follow_up: filters.follow_up }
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

    const tabs: Array<{ key: FollowUpFilter; label: string; count: number }> = [
        { key: 'all', label: 'All', count: counts.all },
        { key: 'open', label: 'Has Open Follow-Up', count: counts.open },
        {
            key: 'completed',
            label: 'Completed Follow-Up',
            count: counts.completed,
        },
        { key: 'none', label: 'None', count: counts.none },
    ];

    const hasActiveSearchOrDates =
        filters.search !== '' ||
        filters.date_from !== '' ||
        filters.date_to !== '';

    return (
        <>
            <Head title={labels.serviceRecords} />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                        {labels.serviceRecords}
                    </h1>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                        Chronological log of all{' '}
                        {labels.serviceRecords.toLowerCase()} across{' '}
                        {labels.clients.toLowerCase()} ({timezone}).
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {tabs.map((tab) => {
                        const isActive = filters.follow_up === tab.key;

                        return (
                            <Link
                                key={tab.key}
                                href={serviceRecordsIndex.url({
                                    query: buildQuery({ follow_up: tab.key }),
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
                            className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_160px_160px_auto] sm:items-end"
                        >
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="sr-search">Search</Label>
                                <div className="relative">
                                    <Search
                                        aria-hidden="true"
                                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                    />
                                    <Input
                                        id="sr-search"
                                        type="search"
                                        placeholder={`Search by ${labels.client.toLowerCase()} name, phone, or notes…`}
                                        value={searchInput}
                                        onChange={(event) =>
                                            setSearchInput(event.target.value)
                                        }
                                        className="pl-9"
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="sr-date-from">From</Label>
                                <Input
                                    id="sr-date-from"
                                    type="date"
                                    value={dateFromInput}
                                    onChange={(event) =>
                                        setDateFromInput(event.target.value)
                                    }
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="sr-date-to">To</Label>
                                <Input
                                    id="sr-date-to"
                                    type="date"
                                    value={dateToInput}
                                    onChange={(event) =>
                                        setDateToInput(event.target.value)
                                    }
                                />
                            </div>

                            <div className="flex items-center gap-2">
                                <Button type="submit">Apply</Button>
                                {hasActiveSearchOrDates && (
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
                        {records.data.length === 0 ? (
                            <EmptyState
                                icon={FileText}
                                title={`No ${labels.serviceRecords.toLowerCase()} yet`}
                                description={`Open a ${labels.client.toLowerCase()} profile to log their first ${labels.serviceRecord.toLowerCase()}.`}
                                action={
                                    <Button asChild size="sm" variant="outline">
                                        <Link href={clientsIndex()}>
                                            <span>
                                                Go to {labels.clients}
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
                                                Date / Time
                                            </th>
                                            <th className="px-4 py-3">
                                                {labels.client}
                                            </th>
                                            <th className="px-4 py-3">
                                                {labels.serviceRecord}
                                            </th>
                                            <th className="px-4 py-3">
                                                Follow-Up
                                            </th>
                                            <th className="px-4 py-3">
                                                Payment
                                            </th>
                                            <th className="px-4 py-3 text-right">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
                                        {records.data.map((record) => {
                                            const fuMeta =
                                                record.followUpBucket !== 'none'
                                                    ? FOLLOW_UP_META[
                                                          record.followUpBucket
                                                      ]
                                                    : null;

                                            return (
                                                <tr
                                                    key={record.id}
                                                    className="align-top"
                                                >
                                                    <td className="px-4 py-3 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                                                        <FormattedTimestamp
                                                            iso={
                                                                record.occurredAt
                                                            }
                                                        />
                                                        {record.recordedByName && (
                                                            <p className="mt-0.5 text-[11px]">
                                                                {
                                                                    record.recordedByName
                                                                }
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <Link
                                                            href={showClient.url(
                                                                record.clientId,
                                                            )}
                                                            prefetch
                                                            className="font-medium text-foreground underline-offset-4 hover:underline"
                                                        >
                                                            {record.clientName}
                                                        </Link>
                                                        {record.clientPhone && (
                                                            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                                                <Phone
                                                                    aria-hidden="true"
                                                                    className="size-3"
                                                                />
                                                                {
                                                                    record.clientPhone
                                                                }
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="max-w-sm px-4 py-3">
                                                        <p className="font-medium text-foreground">
                                                            {record.title}
                                                        </p>
                                                        {isDental && (
                                                            <div className="mt-1">
                                                                <DentalServiceRecordBadge
                                                                    metadata={
                                                                        record.metadata
                                                                    }
                                                                    verticalConfig={
                                                                        organization?.verticalConfig ??
                                                                        null
                                                                    }
                                                                    hideFindingsIfMatchesSummary={
                                                                        record.summary
                                                                    }
                                                                />
                                                            </div>
                                                        )}
                                                        {record.summary && (
                                                            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                                                                {record.summary}
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        {fuMeta &&
                                                        record.nextFollowUpAt ? (
                                                            <div className="flex flex-col items-start gap-1">
                                                                <Badge
                                                                    variant={
                                                                        fuMeta.variant
                                                                    }
                                                                >
                                                                    {
                                                                        fuMeta.label
                                                                    }
                                                                </Badge>
                                                                <span className="text-xs text-muted-foreground tabular-nums">
                                                                    {
                                                                        record.nextFollowUpAt
                                                                    }
                                                                </span>
                                                            </div>
                                                        ) : (
                                                            <span className="text-xs text-muted-foreground">
                                                                —
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        {record.paymentSummary
                                                            .status ===
                                                        'paid' ? (
                                                            <div className="flex flex-col items-start gap-1">
                                                                <Badge variant="success">
                                                                    Paid
                                                                </Badge>
                                                                <span className="text-xs font-medium text-foreground tabular-nums">
                                                                    {formatMinorAmount(
                                                                        record
                                                                            .paymentSummary
                                                                            .confirmedMinor,
                                                                        record
                                                                            .paymentSummary
                                                                            .currency,
                                                                    )}
                                                                </span>
                                                            </div>
                                                        ) : record
                                                              .paymentSummary
                                                              .status ===
                                                          'pending' ? (
                                                            <div className="flex flex-col items-start gap-1">
                                                                <Badge variant="warning">
                                                                    Pending
                                                                </Badge>
                                                                <span className="text-xs text-muted-foreground tabular-nums">
                                                                    {formatMinorAmount(
                                                                        record
                                                                            .paymentSummary
                                                                            .pendingMinor,
                                                                        record
                                                                            .paymentSummary
                                                                            .currency,
                                                                    )}
                                                                </span>
                                                            </div>
                                                        ) : record
                                                              .paymentSummary
                                                              .status ===
                                                          'voided' ? (
                                                            <Badge variant="danger">
                                                                Voided
                                                            </Badge>
                                                        ) : (
                                                            <span className="text-xs text-muted-foreground">
                                                                Unbilled
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                                        <div className="inline-flex items-center justify-end gap-1.5">
                                                            <Button
                                                                asChild
                                                                variant="outline"
                                                                size="sm"
                                                            >
                                                                <Link
                                                                    href={showClient.url(
                                                                        record.clientId,
                                                                    )}
                                                                    prefetch
                                                                >
                                                                    Open Profile
                                                                </Link>
                                                            </Button>
                                                            <Button
                                                                asChild
                                                                variant="ghost"
                                                                size="icon"
                                                                title="Print Summary"
                                                            >
                                                                <Link
                                                                    href={printServiceRecord.url(
                                                                        record.id,
                                                                    )}
                                                                    aria-label="Print Summary"
                                                                >
                                                                    <Printer aria-hidden="true" />
                                                                </Link>
                                                            </Button>
                                                        </div>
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

                {records.total > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                        <span className="tabular-nums">
                            Showing {records.from ?? 0}–{records.to ?? 0} of{' '}
                            {records.total}{' '}
                            {labels.serviceRecords.toLowerCase()}
                        </span>

                        <div className="flex items-center gap-2">
                            {records.prevPageUrl ? (
                                <Button asChild variant="outline" size="sm">
                                    <Link
                                        href={records.prevPageUrl}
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

                            {records.nextPageUrl ? (
                                <Button asChild variant="outline" size="sm">
                                    <Link
                                        href={records.nextPageUrl}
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
