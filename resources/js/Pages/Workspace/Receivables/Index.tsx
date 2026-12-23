import { Head, Link, router, setLayoutProps, useForm } from '@inertiajs/react';
import {
    Building2,
    CheckCheck,
    Clock,
    Loader2,
    Pencil,
    Search,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { index as paymentsIndex } from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import {
    batchConfirm,
    index as receivablesIndex,
    updateReference,
} from '@/actions/App/Http/Controllers/Workspace/ReceivablesController';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { Checkbox } from '@/Components/ui/checkbox';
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
import { FormattedTimestamp } from '@/Components/workspace/format-date';
import { formatMinorAmount } from '@/Components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';

type PayerSummary = {
    payerName: string;
    pendingCount: number;
    totalPendingMinor: number;
    oldestCreatedAt: string | null;
    oldestDays: number;
};

type ReceivableItem = {
    id: string;
    clientId: string;
    clientName: string | null;
    serviceRecordId: string | null;
    serviceRecordTitle: string | null;
    amountMinor: number;
    currency: string;
    method: string;
    methodLabel: string;
    payerName: string;
    providerReference: string | null;
    status: 'pending' | 'confirmed' | 'failed' | 'voided';
    paidAtLocal: string | null;
    createdAt: string | null;
    ageDays: number;
};

type ReceivablesIndexProps = {
    filters: {
        status: string;
        payer: string;
        aging: string;
        search: string;
    };
    currency: string;
    timezone: string;
    defaultPaidAtLocal: string;
    summary: {
        totalPendingCount: number;
        totalPendingMinor: number;
    };
    payerSummaries: PayerSummary[];
    availablePayers: string[];
    receivables: {
        data: ReceivableItem[];
        currentPage: number;
        lastPage: number;
        total: number;
        from: number | null;
        to: number | null;
        prevPageUrl: string | null;
        nextPageUrl: string | null;
    };
};

function statusBadgeVariant(
    status: ReceivableItem['status'],
): 'warning' | 'success' | 'danger' | 'outline' {
    switch (status) {
        case 'pending':
            return 'warning';
        case 'confirmed':
            return 'success';
        case 'voided':
        case 'failed':
            return 'danger';
    }
}

export default function ReceivablesIndex({
    filters,
    currency,
    timezone,
    defaultPaidAtLocal,
    summary,
    payerSummaries,
    availablePayers,
    receivables,
}: ReceivablesIndexProps) {
    const { labels, permissions } = useWorkspaceOrganization();
    const [statusInput, setStatusInput] = useState(filters.status);
    const [payerInput, setPayerInput] = useState(filters.payer);
    const [agingInput, setAgingInput] = useState(filters.aging);
    const [searchInput, setSearchInput] = useState(filters.search);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);

    const [editingRefItem, setEditingRefItem] = useState<ReceivableItem | null>(
        null,
    );
    const refForm = useForm({
        provider_reference: '',
    });

    const batchForm = useForm({
        payment_ids: [] as string[],
        payout_reference: '',
        paid_at: defaultPaidAtLocal,
    });

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: labels.receivables,
                    href: receivablesIndex(),
                },
            ],
        });
    }, [labels.receivables]);

    useEffect(() => {
        setStatusInput(filters.status);
        setPayerInput(filters.payer);
        setAgingInput(filters.aging);
        setSearchInput(filters.search);
        setSelectedIds([]);
    }, [filters.status, filters.payer, filters.aging, filters.search]);

    const pendingOnPage = useMemo(
        () => receivables.data.filter((item) => item.status === 'pending'),
        [receivables.data],
    );

    const allPendingSelected =
        pendingOnPage.length > 0 &&
        pendingOnPage.every((item) => selectedIds.includes(item.id));

    const selectedTotalMinor = useMemo(
        () =>
            receivables.data
                .filter((item) => selectedIds.includes(item.id))
                .reduce((sum, item) => sum + item.amountMinor, 0),
        [receivables.data, selectedIds],
    );

    const buildQuery = (overrides: Record<string, string | undefined> = {}) => {
        const query: Record<string, string> = {};
        const nextStatus = overrides.status ?? statusInput;
        const nextPayer = overrides.payer ?? payerInput;
        const nextAging = overrides.aging ?? agingInput;
        const nextSearch = overrides.search ?? searchInput;

        if (nextStatus && nextStatus !== 'pending') {
            query.status = nextStatus;
        }
        if (nextPayer && nextPayer !== 'all') {
            query.payer = nextPayer;
        }
        if (nextAging && nextAging !== 'all') {
            query.aging = nextAging;
        }
        if (nextSearch.trim() !== '') {
            query.search = nextSearch.trim();
        }

        return query;
    };

    const navigateFilters = (
        overrides: Record<string, string | undefined> = {},
    ) => {
        router.get(
            receivablesIndex.url({ query: buildQuery(overrides) }),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };

    const applyFilters = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        navigateFilters();
    };

    const clearFilters = () => {
        setStatusInput('pending');
        setPayerInput('all');
        setAgingInput('all');
        setSearchInput('');
        router.get(
            receivablesIndex.url(),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };

    const hasActiveFilters =
        filters.status !== 'pending' ||
        filters.payer !== 'all' ||
        filters.aging !== 'all' ||
        filters.search !== '';

    const toggleSelectAll = () => {
        if (allPendingSelected) {
            setSelectedIds([]);
            return;
        }
        setSelectedIds(pendingOnPage.map((item) => item.id));
    };

    const toggleSelectOne = (id: string) => {
        setSelectedIds((previous) =>
            previous.includes(id)
                ? previous.filter((entry) => entry !== id)
                : [...previous, id],
        );
    };

    const openEditRef = (item: ReceivableItem) => {
        refForm.clearErrors();
        refForm.setData('provider_reference', item.providerReference ?? '');
        setEditingRefItem(item);
    };

    const handleSaveRef = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!editingRefItem) {
            return;
        }

        refForm.patch(updateReference.url(editingRefItem.id), {
            preserveScroll: true,
            onSuccess: () => setEditingRefItem(null),
        });
    };

    const handleBatchConfirm = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (selectedIds.length === 0) {
            return;
        }

        batchForm.transform((data) => ({
            ...data,
            payment_ids: selectedIds,
        }));

        batchForm.post(batchConfirm.url(), {
            preserveScroll: true,
            onSuccess: () => {
                setSelectedIds([]);
                batchForm.setData('payout_reference', '');
            },
        });
    };

    return (
        <>
            <Head title={labels.receivables} />

            <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-6">
                {/* Header */}
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight text-foreground">
                            {labels.receivables}
                        </h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Track third-party claims, update approval / LOA
                            references, and confirm batch payouts ({timezone}).
                        </p>
                    </div>

                    <div className="flex items-center gap-2 rounded-lg border bg-card px-4 py-2.5 text-sm shadow-xs">
                        <span className="text-muted-foreground">
                            Open Pending:
                        </span>
                        <span className="font-semibold text-foreground tabular-nums">
                            {formatMinorAmount(
                                summary.totalPendingMinor,
                                currency,
                            )}
                        </span>
                        <Badge variant="warning" className="tabular-nums">
                            {summary.totalPendingCount}
                        </Badge>
                    </div>
                </div>

                {/* Top Payer Rollup Cards */}
                {payerSummaries.length > 0 && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {payerSummaries.map((payer) => {
                            const isSelected =
                                filters.payer.toLowerCase() ===
                                payer.payerName.toLowerCase();

                            return (
                                <button
                                    key={payer.payerName}
                                    type="button"
                                    onClick={() => {
                                        const nextPayer = isSelected
                                            ? 'all'
                                            : payer.payerName;
                                        setPayerInput(nextPayer);
                                        navigateFilters({
                                            payer: nextPayer,
                                            status: 'pending',
                                        });
                                    }}
                                    className={cn(
                                        'flex flex-col gap-2 rounded-xl border bg-card p-4 text-left transition-all hover:border-primary/50 hover:shadow-xs focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                                        isSelected &&
                                            'border-primary ring-2 ring-primary/20',
                                    )}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                                            <Building2
                                                aria-hidden="true"
                                                className="size-4 text-muted-foreground"
                                            />
                                            {payer.payerName}
                                        </span>
                                        <Badge
                                            variant="warning"
                                            className="tabular-nums"
                                        >
                                            {payer.pendingCount} pending
                                        </Badge>
                                    </div>

                                    <div className="flex items-baseline justify-between gap-2">
                                        <span className="text-xl font-bold text-foreground tabular-nums">
                                            {formatMinorAmount(
                                                payer.totalPendingMinor,
                                                currency,
                                            )}
                                        </span>
                                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                            <Clock
                                                aria-hidden="true"
                                                className="size-3.5"
                                            />
                                            Oldest:{' '}
                                            {payer.oldestDays === 0
                                                ? 'Today'
                                                : `${payer.oldestDays}d`}
                                        </span>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* Filters */}
                <Card>
                    <CardContent>
                        <form
                            onSubmit={applyFilters}
                            className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_150px_170px_160px_auto] sm:items-end"
                        >
                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="rec-search">Search</Label>
                                <div className="relative">
                                    <Search
                                        aria-hidden="true"
                                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                    />
                                    <Input
                                        id="rec-search"
                                        type="search"
                                        placeholder={`Search ${labels.client.toLowerCase()}, payer, or reference / LOA…`}
                                        value={searchInput}
                                        onChange={(event) =>
                                            setSearchInput(event.target.value)
                                        }
                                        className="pl-9"
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="rec-status">Status</Label>
                                <Select
                                    value={statusInput}
                                    onValueChange={setStatusInput}
                                >
                                    <SelectTrigger id="rec-status">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="pending">
                                            Pending
                                        </SelectItem>
                                        <SelectItem value="confirmed">
                                            Confirmed
                                        </SelectItem>
                                        <SelectItem value="all">
                                            All statuses
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="rec-payer">Payer</Label>
                                <Select
                                    value={payerInput}
                                    onValueChange={setPayerInput}
                                >
                                    <SelectTrigger id="rec-payer">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            All payers
                                        </SelectItem>
                                        {availablePayers.map((payerName) => (
                                            <SelectItem
                                                key={payerName}
                                                value={payerName}
                                            >
                                                {payerName}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="rec-aging">Aging</Label>
                                <Select
                                    value={agingInput}
                                    onValueChange={setAgingInput}
                                >
                                    <SelectTrigger id="rec-aging">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            All ages
                                        </SelectItem>
                                        <SelectItem value="over_7">
                                            Over 7 Days
                                        </SelectItem>
                                        <SelectItem value="over_30">
                                            Over 30 Days
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex items-center gap-2">
                                <Button type="submit">Apply</Button>
                                {hasActiveFilters && (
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

                {/* Batch Confirm Bar */}
                {permissions.confirmPayments && selectedIds.length > 0 && (
                    <Card className="border-primary/40 bg-primary/5 py-3">
                        <CardContent className="px-4">
                            <form
                                onSubmit={handleBatchConfirm}
                                className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between"
                            >
                                <div className="flex flex-wrap items-center gap-2 text-sm">
                                    <CheckCheck
                                        aria-hidden="true"
                                        className="size-4 text-primary"
                                    />
                                    <span className="font-semibold text-foreground tabular-nums">
                                        {selectedIds.length} selected
                                    </span>
                                    <span className="text-muted-foreground tabular-nums">
                                        · Total:{' '}
                                        <strong className="text-foreground">
                                            {formatMinorAmount(
                                                selectedTotalMinor,
                                                currency,
                                            )}
                                        </strong>
                                    </span>
                                </div>

                                <div className="flex flex-wrap items-end gap-2">
                                    <div className="flex flex-col gap-1">
                                        <Label
                                            htmlFor="batch-payout-ref"
                                            className="text-xs"
                                        >
                                            Payout / Remittance Ref (optional)
                                        </Label>
                                        <Input
                                            id="batch-payout-ref"
                                            placeholder="e.g. BATCH-DEC-2026"
                                            value={
                                                batchForm.data.payout_reference
                                            }
                                            onChange={(event) =>
                                                batchForm.setData(
                                                    'payout_reference',
                                                    event.target.value,
                                                )
                                            }
                                            className="h-9 w-52 bg-background"
                                        />
                                    </div>

                                    <div className="flex flex-col gap-1">
                                        <Label
                                            htmlFor="batch-paid-at"
                                            className="text-xs"
                                        >
                                            Received Date
                                        </Label>
                                        <Input
                                            id="batch-paid-at"
                                            type="datetime-local"
                                            value={batchForm.data.paid_at}
                                            onChange={(event) =>
                                                batchForm.setData(
                                                    'paid_at',
                                                    event.target.value,
                                                )
                                            }
                                            className="h-9 bg-background"
                                        />
                                    </div>

                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setSelectedIds([])}
                                        disabled={batchForm.processing}
                                    >
                                        Clear
                                    </Button>
                                    <Button
                                        type="submit"
                                        size="sm"
                                        disabled={batchForm.processing}
                                    >
                                        {batchForm.processing && (
                                            <Loader2
                                                aria-hidden="true"
                                                className="animate-spin"
                                            />
                                        )}
                                        <span>Batch Confirm Payout</span>
                                    </Button>
                                </div>
                            </form>
                        </CardContent>
                    </Card>
                )}

                {/* Receivables Table */}
                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {receivables.data.length === 0 ? (
                            <EmptyState
                                icon={Building2}
                                title="No third-party receivables"
                                description="Pending or confirmed third-party payer claims will appear here once recorded."
                                action={
                                    <Button asChild size="sm" variant="outline">
                                        <Link href={paymentsIndex()}>
                                            <span>Open Payment Ledger</span>
                                        </Link>
                                    </Button>
                                }
                            />
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-sm">
                                    <thead className="border-b bg-muted/40 text-xs font-medium text-muted-foreground">
                                        <tr>
                                            {permissions.confirmPayments && (
                                                <th className="w-10 px-4 py-3">
                                                    <Checkbox
                                                        aria-label="Select all pending receivables on page"
                                                        checked={
                                                            allPendingSelected
                                                        }
                                                        disabled={
                                                            pendingOnPage.length ===
                                                            0
                                                        }
                                                        onCheckedChange={
                                                            toggleSelectAll
                                                        }
                                                    />
                                                </th>
                                            )}
                                            <th className="px-4 py-3">
                                                Date &amp; Age
                                            </th>
                                            <th className="px-4 py-3">
                                                {labels.client}
                                            </th>
                                            <th className="px-4 py-3">
                                                {labels.serviceRecord}
                                            </th>
                                            <th className="px-4 py-3">Payer</th>
                                            <th className="px-4 py-3">
                                                Reference / LOA
                                            </th>
                                            <th className="px-4 py-3">
                                                Status
                                            </th>
                                            <th className="px-4 py-3 text-right">
                                                Amount
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
                                        {receivables.data.map((item) => (
                                            <tr
                                                key={item.id}
                                                className="align-middle"
                                            >
                                                {permissions.confirmPayments && (
                                                    <td className="px-4 py-3">
                                                        {item.status ===
                                                            'pending' && (
                                                            <Checkbox
                                                                aria-label={`Select receivable for ${item.clientName ?? item.payerName}`}
                                                                checked={selectedIds.includes(
                                                                    item.id,
                                                                )}
                                                                onCheckedChange={() =>
                                                                    toggleSelectOne(
                                                                        item.id,
                                                                    )
                                                                }
                                                            />
                                                        )}
                                                    </td>
                                                )}
                                                <td className="px-4 py-3 text-xs whitespace-nowrap tabular-nums">
                                                    {item.createdAt && (
                                                        <FormattedTimestamp
                                                            iso={item.createdAt}
                                                            includeTime={false}
                                                            className="font-medium text-foreground"
                                                        />
                                                    )}
                                                    {item.status ===
                                                        'pending' && (
                                                        <p className="mt-0.5 text-muted-foreground">
                                                            {item.ageDays === 0
                                                                ? 'Today'
                                                                : `${item.ageDays} days`}
                                                        </p>
                                                    )}
                                                    {item.status ===
                                                        'confirmed' &&
                                                        item.paidAtLocal && (
                                                            <p className="mt-0.5 text-muted-foreground">
                                                                Paid{' '}
                                                                {
                                                                    item.paidAtLocal
                                                                }
                                                            </p>
                                                        )}
                                                </td>
                                                <td className="px-4 py-3">
                                                    {item.clientName ? (
                                                        <Link
                                                            href={showClient.url(
                                                                item.clientId,
                                                            )}
                                                            prefetch
                                                            className="font-medium text-foreground underline-offset-4 hover:underline"
                                                        >
                                                            {item.clientName}
                                                        </Link>
                                                    ) : (
                                                        '—'
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 text-muted-foreground">
                                                    {item.serviceRecordTitle ??
                                                        'General payment'}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <p className="font-medium text-foreground">
                                                        {item.payerName}
                                                    </p>
                                                    <p className="text-xs text-muted-foreground">
                                                        {item.methodLabel}
                                                    </p>
                                                </td>
                                                <td className="px-4 py-3">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="text-xs text-foreground tabular-nums">
                                                            {item.providerReference ?? (
                                                                <span className="text-muted-foreground">
                                                                    None
                                                                </span>
                                                            )}
                                                        </span>
                                                        {item.status ===
                                                            'pending' &&
                                                            permissions.confirmPayments && (
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    className="size-7"
                                                                    title="Edit Reference / LOA"
                                                                    aria-label="Edit Reference / LOA"
                                                                    onClick={() =>
                                                                        openEditRef(
                                                                            item,
                                                                        )
                                                                    }
                                                                >
                                                                    <Pencil
                                                                        aria-hidden="true"
                                                                        className="size-3.5"
                                                                    />
                                                                </Button>
                                                            )}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3 whitespace-nowrap">
                                                    <Badge
                                                        variant={statusBadgeVariant(
                                                            item.status,
                                                        )}
                                                    >
                                                        {item.status
                                                            .charAt(0)
                                                            .toUpperCase() +
                                                            item.status.slice(
                                                                1,
                                                            )}
                                                    </Badge>
                                                </td>
                                                <td className="px-4 py-3 text-right font-semibold whitespace-nowrap text-foreground tabular-nums">
                                                    {formatMinorAmount(
                                                        item.amountMinor,
                                                        item.currency,
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </CardContent>

                    {receivables.lastPage > 1 && (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-xs text-muted-foreground">
                            <span className="tabular-nums">
                                Showing {receivables.from ?? 0}–
                                {receivables.to ?? 0} of {receivables.total}
                            </span>
                            <div className="flex items-center gap-2">
                                {receivables.prevPageUrl && (
                                    <Button asChild size="sm" variant="outline">
                                        <Link href={receivables.prevPageUrl}>
                                            Previous
                                        </Link>
                                    </Button>
                                )}
                                {receivables.nextPageUrl && (
                                    <Button asChild size="sm" variant="outline">
                                        <Link href={receivables.nextPageUrl}>
                                            Next
                                        </Link>
                                    </Button>
                                )}
                            </div>
                        </div>
                    )}
                </Card>
            </div>

            {/* Edit Reference / LOA Dialog */}
            <Dialog
                open={editingRefItem !== null}
                onOpenChange={(open) => {
                    if (!open && !refForm.processing) {
                        setEditingRefItem(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Update Reference / LOA Number</DialogTitle>
                        <DialogDescription>
                            {editingRefItem
                                ? `Update approval or LOA code for ${editingRefItem.clientName ?? editingRefItem.payerName} (${editingRefItem.payerName}).`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={handleSaveRef}
                        className="flex flex-col gap-4"
                    >
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="rec-provider-ref">
                                Reference / LOA Number
                            </Label>
                            <Input
                                id="rec-provider-ref"
                                value={refForm.data.provider_reference}
                                onChange={(event) =>
                                    refForm.setData(
                                        'provider_reference',
                                        event.target.value,
                                    )
                                }
                                placeholder="e.g. LOA-2026-00918"
                            />
                            {refForm.errors.provider_reference && (
                                <p className="text-xs text-destructive">
                                    {refForm.errors.provider_reference}
                                </p>
                            )}
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setEditingRefItem(null)}
                                disabled={refForm.processing}
                            >
                                Cancel
                            </Button>
                            <Button type="submit" disabled={refForm.processing}>
                                {refForm.processing && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>Save Reference</span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}
