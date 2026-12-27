import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import {
    Archive,
    ArchiveRestore,
    Check,
    ChevronRight,
    ClipboardList,
    Copy,
    Inbox,
    Link2,
    Plus,
    QrCode,
    Upload,
    UserPlus,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    destroy as restoreClient,
    store as archiveClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientArchiveController';
import {
    index as clientsIndex,
    print as printClients,
    show as showClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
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
    preview as previewClientsImport,
    store as storeClientsImport,
    template as clientsImportTemplate,
} from '@/actions/App/Http/Controllers/Workspace/ClientImportController';
import { CsvImportDialog } from '@/components/csv-import-dialog';
import {
    ClientQuickViewSheet,
    shouldInterceptClientPreviewClick,
} from '@/components/workspace/client-quick-view-sheet';
import { DentalClientSummary } from '@/components/modules/dental/dental-client-summary';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { isInteractiveRowClick } from '@/lib/row-click';
import { isTourSampleId } from '@/lib/workflow-sample-data';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { ClientFormDialog } from '@/components/workspace/client-form-dialog';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { IntakeQrDialog } from '@/components/workspace/intake-qr-dialog';
import { IntakeSubmissionDrawer } from '@/components/workspace/intake-submission-drawer';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import type {
    DirectoryClient,
    IntakeSubmissionItem,
    PaginatedClients,
} from '@/types';

type ClientsIndexProps = {
    filters: {
        search: string;
        status: 'active' | 'archived' | 'all';
        balance: 'all' | 'with_balance';
        perPage?: number;
    };
    counts: {
        active: number;
        archived: number;
        all: number;
    };
    currency: string;
    clients: PaginatedClients;
    unlinkedCount: number;
    unlinkedSubmissions: IntakeSubmissionItem[];
    recentSubmissions: IntakeSubmissionItem[];
    publicIntakeUrl: string | null;
    publicIntakeQrSvg: string | null;
    publicIntakeFormName: string | null;
};

export default function ClientsIndex({
    filters,
    counts,
    currency,
    clients,
    unlinkedCount,
    unlinkedSubmissions,
    recentSubmissions,
    publicIntakeUrl,
    publicIntakeQrSvg,
    publicIntakeFormName,
}: ClientsIndexProps) {
    const { organization, labels, permissions } = useWorkspaceOrganization();
    const isDental = organization?.enabledModules
        ? organization.enabledModules.includes('dental')
        : organization?.presetKey === 'dental';

    const [searchText, setSearchText] = useState(filters.search);
    const [createOpen, setCreateOpen] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const [prefillSubmission, setPrefillSubmission] =
        useState<IntakeSubmissionItem | null>(null);
    const [activeSubmission, setActiveSubmission] =
        useState<IntakeSubmissionItem | null>(null);
    const [intakeTab, setIntakeTab] = useState<'unlinked' | 'recent'>(
        'unlinked',
    );
    const [showIntakesPanel, setShowIntakesPanel] = useState(unlinkedCount > 0);
    const [archiveTarget, setArchiveTarget] = useState<DirectoryClient | null>(
        null,
    );
    const [isArchiving, setIsArchiving] = useState(false);
    const [copiedLink, setCopiedLink] = useState(false);
    const [qrOpen, setQrOpen] = useState(false);
    const [isFetching, setIsFetching] = useState(false);
    const [quickViewClientId, setQuickViewClientId] = useState<string | null>(
        null,
    );

    const { isDense } = useTableDensity();
    const clientIds = clients.data.map((c) => c.id);
    const {
        selectedIds,
        allSelected,
        someSelected,
        isSelected,
        toggleRow,
        toggleAll,
        clearSelection,
    } = useTableSelection(clientIds);

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: labels.clients,
                    href: clientsIndex(),
                },
            ],
        });
    }, [labels.clients]);

    useEffect(() => {
        setSearchText(filters.search);
    }, [filters.search]);

    const visitClients = (overrides: {
        search?: string;
        status?: 'active' | 'archived' | 'all';
        balance?: 'all' | 'with_balance';
        perPage?: number;
    }) => {
        const nextSearch = (overrides.search ?? searchText).trim();
        const nextStatus = overrides.status ?? filters.status;
        const nextBalance = overrides.balance ?? filters.balance;
        const nextPerPage = overrides.perPage ?? filters.perPage ?? 10;

        router.get(
            clientsIndex.url(),
            {
                ...(nextSearch !== '' ? { search: nextSearch } : {}),
                ...(nextStatus !== 'active' ? { status: nextStatus } : {}),
                ...(nextBalance === 'with_balance'
                    ? { balance: 'with_balance' }
                    : {}),
                ...(nextPerPage !== 10 ? { per_page: nextPerPage } : {}),
            },
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
                onStart: () => setIsFetching(true),
                onFinish: () => setIsFetching(false),
            },
        );
    };

    const applyStatusFilter = (nextStatus: 'active' | 'archived' | 'all') => {
        visitClients({ status: nextStatus });
    };

    const applyBalanceFilter = (nextBalance: 'all' | 'with_balance') => {
        visitClients({ balance: nextBalance });
    };

    const activeFilterChips: ActiveFilterChip[] = [];
    if (filters.search !== '') {
        activeFilterChips.push({
            key: 'search',
            label: 'Search',
            value: `"${filters.search}"`,
            onRemove: () => {
                setSearchText('');
                visitClients({ search: '' });
            },
        });
    }
    if (filters.status !== 'active') {
        activeFilterChips.push({
            key: 'status',
            label: 'Status',
            value: filters.status === 'archived' ? 'Archived' : 'All',
            onRemove: () => visitClients({ status: 'active' }),
        });
    }
    if (filters.balance === 'with_balance') {
        activeFilterChips.push({
            key: 'balance',
            label: 'Balance',
            value: 'With Balance',
            onRemove: () => visitClients({ balance: 'all' }),
        });
    }

    const buildPrintUrl = (ids?: (string | number)[]) =>
        printClients.url({
            query: ids
                ? { ids: ids.join(',') }
                : {
                      ...(filters.search !== ''
                          ? { search: filters.search }
                          : {}),
                      ...(filters.status !== 'active'
                          ? { status: filters.status }
                          : {}),
                      ...(filters.balance === 'with_balance'
                          ? { balance: 'with_balance' }
                          : {}),
                  },
        });

    const handleCopyIntakeLink = async () => {
        if (!publicIntakeUrl || !navigator.clipboard) {
            return;
        }

        await navigator.clipboard.writeText(publicIntakeUrl);
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
    };

    const confirmArchive = () => {
        if (!archiveTarget) {
            return;
        }

        setIsArchiving(true);
        router.post(
            archiveClient.url(archiveTarget.id),
            {},
            {
                preserveScroll: true,
                onFinish: () => {
                    setIsArchiving(false);
                    setArchiveTarget(null);
                },
            },
        );
    };

    const handleRestore = (client: DirectoryClient) => {
        router.delete(restoreClient.url(client.id), {
            preserveScroll: true,
        });
    };

    const visibleSubmissions =
        intakeTab === 'unlinked' ? unlinkedSubmissions : recentSubmissions;

    return (
        <>
            <Head title={labels.clients} />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div
                    data-tour="clients-page-header"
                    className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center"
                >
                    <div className="min-w-0">
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            {labels.clients}
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Search by name or phone, review walk-in intakes, and
                            open {labels.serviceRecords.toLowerCase()}.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
                        {publicIntakeUrl && (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    title="Copy public intake link"
                                    aria-label="Copy public intake link"
                                    onClick={handleCopyIntakeLink}
                                    className="whitespace-nowrap"
                                >
                                    {copiedLink ? (
                                        <Check aria-hidden="true" />
                                    ) : (
                                        <Copy aria-hidden="true" />
                                    )}
                                    <span>
                                        {copiedLink ? 'Copied' : 'Copy Link'}
                                    </span>
                                </Button>

                                {publicIntakeQrSvg && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => setQrOpen(true)}
                                        className="whitespace-nowrap"
                                    >
                                        <QrCode aria-hidden="true" />
                                        <span>QR Code</span>
                                    </Button>
                                )}
                            </>
                        )}

                        {(unlinkedCount > 0 ||
                            recentSubmissions.length > 0) && (
                            <Button
                                type="button"
                                variant="outline"
                                aria-expanded={showIntakesPanel}
                                onClick={() =>
                                    setShowIntakesPanel((previous) => !previous)
                                }
                            >
                                <Inbox aria-hidden="true" />
                                <span>Intakes</span>
                                {unlinkedCount > 0 && (
                                    <Badge
                                        variant="warning"
                                        className="tabular-nums"
                                    >
                                        {unlinkedCount}
                                    </Badge>
                                )}
                            </Button>
                        )}

                        {permissions.manageClients && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setImportOpen(true)}
                            >
                                <Upload aria-hidden="true" />
                                <span>Import CSV</span>
                            </Button>
                        )}

                        <Button
                            type="button"
                            onClick={() => {
                                setPrefillSubmission(null);
                                setCreateOpen(true);
                            }}
                        >
                            <Plus aria-hidden="true" />
                            <span>New {labels.client}</span>
                        </Button>
                    </div>
                </div>

                {showIntakesPanel &&
                    (unlinkedSubmissions.length > 0 ||
                        recentSubmissions.length > 0) && (
                        <Card className="gap-0 py-0">
                            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5">
                                <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                                    <ClipboardList
                                        aria-hidden="true"
                                        className="size-4 text-muted-foreground"
                                    />
                                    <span>Intake Responses</span>
                                </CardTitle>

                                <div
                                    role="group"
                                    aria-label="Filter intake responses"
                                    className="inline-flex rounded-md border bg-muted p-0.5"
                                >
                                    <button
                                        type="button"
                                        aria-pressed={intakeTab === 'unlinked'}
                                        onClick={() => setIntakeTab('unlinked')}
                                        className={`min-h-8 touch-manipulation rounded-sm px-3 py-1 text-xs font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                                            intakeTab === 'unlinked'
                                                ? 'bg-background text-foreground shadow-xs'
                                                : 'text-muted-foreground hover:text-foreground'
                                        }`}
                                    >
                                        Needs Linking ({unlinkedCount})
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={intakeTab === 'recent'}
                                        onClick={() => setIntakeTab('recent')}
                                        className={`min-h-8 touch-manipulation rounded-sm px-3 py-1 text-xs font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                                            intakeTab === 'recent'
                                                ? 'bg-background text-foreground shadow-xs'
                                                : 'text-muted-foreground hover:text-foreground'
                                        }`}
                                    >
                                        Recently Linked (
                                        {recentSubmissions.length})
                                    </button>
                                </div>
                            </CardHeader>

                            <CardContent className="px-0">
                                {visibleSubmissions.length === 0 ? (
                                    <p className="px-5 py-6 text-sm text-muted-foreground">
                                        All submitted intake responses are
                                        currently linked.
                                    </p>
                                ) : (
                                    <ul className="divide-y divide-dashed divide-border/80">
                                        {visibleSubmissions.map(
                                            (submission) => (
                                                <li
                                                    key={submission.id}
                                                    className="flex flex-col justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center"
                                                >
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <p className="font-medium text-foreground">
                                                                {submission
                                                                    .suggestedClient
                                                                    .displayName ||
                                                                    submission.signerName ||
                                                                    'Unnamed Respondent'}
                                                            </p>
                                                            {submission
                                                                .suggestedClient
                                                                .phone && (
                                                                <span className="text-xs text-muted-foreground tabular-nums">
                                                                    {
                                                                        submission
                                                                            .suggestedClient
                                                                            .phone
                                                                    }
                                                                </span>
                                                            )}
                                                        </div>

                                                        <p className="mt-0.5 text-xs text-muted-foreground">
                                                            Submitted{' '}
                                                            <FormattedTimestamp
                                                                iso={
                                                                    submission.submittedAt
                                                                }
                                                                className="tabular-nums"
                                                            />
                                                            {submission.linkedClient
                                                                ? ` — Linked to ${submission.linkedClient.displayName}`
                                                                : ''}
                                                        </p>
                                                    </div>

                                                    <div className="flex flex-wrap items-center gap-2">
                                                        {!submission.linkedClient && (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                onClick={() => {
                                                                    setPrefillSubmission(
                                                                        submission,
                                                                    );
                                                                    setCreateOpen(
                                                                        true,
                                                                    );
                                                                }}
                                                            >
                                                                <UserPlus aria-hidden="true" />
                                                                <span>
                                                                    Create &amp;
                                                                    Link{' '}
                                                                    {
                                                                        labels.client
                                                                    }
                                                                </span>
                                                            </Button>
                                                        )}

                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() =>
                                                                setActiveSubmission(
                                                                    submission,
                                                                )
                                                            }
                                                        >
                                                            <Link2 aria-hidden="true" />
                                                            <span>
                                                                {submission.linkedClient
                                                                    ? 'Inspect / Re-link'
                                                                    : 'Inspect / Link Existing'}
                                                            </span>
                                                        </Button>
                                                    </div>
                                                </li>
                                            ),
                                        )}
                                    </ul>
                                )}
                            </CardContent>
                        </Card>
                    )}

                <Card className="gap-0 py-0">
                    <div className="relative flex flex-col gap-3 border-b p-4 sm:px-5">
                        <TableFilterBar
                            searchValue={searchText}
                            onSearchChange={setSearchText}
                            onDebouncedSearch={(value) =>
                                visitClients({ search: value })
                            }
                            searchPlaceholder="Search by name or phone number…"
                            searchAriaLabel={`Search ${labels.clients.toLowerCase()} by name or phone`}
                            isLoading={isFetching}
                            selectedCount={selectedIds.length}
                            onClearSelection={clearSelection}
                            onPrintSelected={() =>
                                router.visit(buildPrintUrl(selectedIds))
                            }
                            printMenu={
                                <TablePrintMenu
                                    currentViewIds={clientIds}
                                    selectedIds={selectedIds}
                                    buildPrintUrl={buildPrintUrl}
                                />
                            }
                        >
                            <div
                                role="group"
                                aria-label={`Filter ${labels.clients.toLowerCase()} by balance`}
                                className="inline-flex self-start rounded-md border bg-muted p-0.5 sm:self-auto"
                            >
                                {(
                                    [
                                        ['all', 'All Balances'],
                                        ['with_balance', 'With Balance'],
                                    ] as const
                                ).map(([balanceKey, label]) => {
                                    const active =
                                        filters.balance === balanceKey;

                                    return (
                                        <button
                                            key={balanceKey}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() =>
                                                applyBalanceFilter(balanceKey)
                                            }
                                            className={`min-h-8 touch-manipulation rounded-sm px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                                                active
                                                    ? 'bg-background text-foreground shadow-xs'
                                                    : 'text-muted-foreground hover:text-foreground'
                                            }`}
                                        >
                                            {label}
                                        </button>
                                    );
                                })}
                            </div>

                            <div
                                role="group"
                                aria-label={`Filter ${labels.clients.toLowerCase()} by archive status`}
                                className="inline-flex self-start rounded-md border bg-muted p-0.5 sm:self-auto"
                            >
                                {(
                                    [
                                        ['active', `Active (${counts.active})`],
                                        [
                                            'archived',
                                            `Archived (${counts.archived})`,
                                        ],
                                        ['all', `All (${counts.all})`],
                                    ] as const
                                ).map(([statusKey, label]) => {
                                    const active = filters.status === statusKey;

                                    return (
                                        <button
                                            key={statusKey}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() =>
                                                applyStatusFilter(statusKey)
                                            }
                                            className={`min-h-8 touch-manipulation rounded-sm px-3 py-1 text-xs font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                                                active
                                                    ? 'bg-background text-foreground shadow-xs'
                                                    : 'text-muted-foreground hover:text-foreground'
                                            }`}
                                        >
                                            {label}
                                        </button>
                                    );
                                })}
                            </div>
                        </TableFilterBar>

                        <TableActiveFilters
                            filters={activeFilterChips}
                            totalResults={clients.total}
                            onClearAll={() => {
                                setSearchText('');
                                visitClients({
                                    search: '',
                                    status: 'active',
                                    balance: 'all',
                                });
                            }}
                        />

                        {clients.data.length > 0 && (
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                <Checkbox
                                    id="clients-select-all"
                                    checked={
                                        allSelected
                                            ? true
                                            : someSelected
                                              ? 'indeterminate'
                                              : false
                                    }
                                    onCheckedChange={(checked) =>
                                        toggleAll(checked === true)
                                    }
                                    aria-label="Select all on page"
                                />
                                <label htmlFor="clients-select-all">
                                    Select all on page
                                    {selectedIds.length > 0
                                        ? ` (${selectedIds.length} selected)`
                                        : ''}
                                </label>
                            </div>
                        )}
                    </div>

                    {clients.data.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
                            <p className="text-base font-semibold text-foreground">
                                {filters.search !== ''
                                    ? `No ${labels.clients.toLowerCase()} match “${filters.search}”`
                                    : filters.status === 'archived'
                                      ? `No archived ${labels.clients.toLowerCase()}`
                                      : `No ${labels.clients.toLowerCase()} recorded yet`}
                            </p>
                            <p className="max-w-md text-sm text-muted-foreground">
                                {filters.search !== ''
                                    ? 'Check the spelling or try searching with the last 4 digits of their mobile number.'
                                    : `Add your first ${labels.client.toLowerCase()} or share the public intake link to check someone in.`}
                            </p>
                        </div>
                    ) : (
                        <ul className="divide-y divide-dashed divide-border/80">
                            {clients.data.map((client) => (
                                <li
                                    key={client.id}
                                    onClick={(event) => {
                                        if (
                                            isInteractiveRowClick(event) ||
                                            isTourSampleId(client.id)
                                        ) {
                                            return;
                                        }
                                        setQuickViewClientId(client.id);
                                    }}
                                    className={`flex cursor-pointer flex-col justify-between gap-3 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center ${
                                        isDense
                                            ? 'px-3 py-2 sm:px-4'
                                            : 'px-4 py-3.5 sm:px-5'
                                    }`}
                                >
                                    <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                                        <Checkbox
                                            checked={isSelected(client.id)}
                                            onCheckedChange={(checked) =>
                                                toggleRow(
                                                    client.id,
                                                    checked === true,
                                                )
                                            }
                                            aria-label={`Select ${client.displayName}`}
                                            className="mt-1 sm:mt-0"
                                        />
                                        <Link
                                            href={showClient.url(client.id)}
                                            prefetch
                                            onClick={(event) => {
                                                if (
                                                    shouldInterceptClientPreviewClick(
                                                        event,
                                                        client.id,
                                                    )
                                                ) {
                                                    setQuickViewClientId(
                                                        client.id,
                                                    );
                                                }
                                            }}
                                            className="flex min-w-0 flex-1 flex-col gap-1 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                                        >
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="truncate text-sm font-semibold text-foreground sm:text-base">
                                                    {client.displayName}
                                                </span>

                                                {client.isArchived && (
                                                    <Badge variant="warning">
                                                        Archived
                                                    </Badge>
                                                )}

                                                {(client.balanceDueMinor ?? 0) >
                                                    0 && (
                                                    <Badge
                                                        variant="warning"
                                                        className="tabular-nums"
                                                    >
                                                        Balance:{' '}
                                                        {formatMinorAmount(
                                                            client.balanceDueMinor ??
                                                                0,
                                                            currency,
                                                        )}
                                                    </Badge>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                                {client.phone && (
                                                    <span className="font-medium tabular-nums">
                                                        {formatPhPhoneDisplay(
                                                            client.phone,
                                                        )}
                                                    </span>
                                                )}

                                                {client.email && (
                                                    <span className="truncate">
                                                        {client.email}
                                                    </span>
                                                )}

                                                <span className="tabular-nums">
                                                    {client.serviceRecordsCount}{' '}
                                                    {client.serviceRecordsCount ===
                                                    1
                                                        ? labels.serviceRecord.toLowerCase()
                                                        : labels.serviceRecords.toLowerCase()}
                                                </span>

                                                {client.lastServiceAt && (
                                                    <span>
                                                        Last visit:{' '}
                                                        <FormattedTimestamp
                                                            iso={
                                                                client.lastServiceAt
                                                            }
                                                            includeTime={false}
                                                            className="tabular-nums"
                                                        />
                                                    </span>
                                                )}
                                            </div>

                                            {isDental && (
                                                <DentalClientSummary
                                                    metadata={client.metadata}
                                                    variant="compact"
                                                />
                                            )}
                                        </Link>
                                    </div>

                                    <div className="flex shrink-0 items-center justify-end gap-2">
                                        {client.isArchived ? (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() =>
                                                    handleRestore(client)
                                                }
                                            >
                                                <ArchiveRestore aria-hidden="true" />
                                                <span>Restore</span>
                                            </Button>
                                        ) : (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                aria-label={`Archive ${client.displayName}`}
                                                onClick={() =>
                                                    setArchiveTarget(client)
                                                }
                                            >
                                                <Archive aria-hidden="true" />
                                                <span>Archive</span>
                                            </Button>
                                        )}

                                        <Button
                                            asChild
                                            variant="outline"
                                            size="icon"
                                            title="Open Full Profile"
                                            aria-label={`Open full profile for ${client.displayName}`}
                                        >
                                            <Link
                                                href={showClient.url(client.id)}
                                                prefetch
                                            >
                                                <ChevronRight aria-hidden="true" />
                                            </Link>
                                        </Button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}

                    <TablePaginationBar
                        currentPage={clients.currentPage}
                        lastPage={clients.lastPage}
                        total={clients.total}
                        from={clients.from}
                        to={clients.to}
                        perPage={filters.perPage ?? 10}
                        onPerPageChange={(perPage) => visitClients({ perPage })}
                        onPageChange={(url) => {
                            if (url) {
                                router.visit(url, { preserveScroll: true });
                            }
                        }}
                        prevPageUrl={clients.prevPageUrl}
                        nextPageUrl={clients.nextPageUrl}
                        itemLabel={labels.clients.toLowerCase()}
                    />
                </Card>
            </div>

            <ClientFormDialog
                open={createOpen}
                onOpenChange={setCreateOpen}
                fromSubmission={prefillSubmission}
            />

            <IntakeSubmissionDrawer
                submission={activeSubmission}
                open={activeSubmission !== null}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setActiveSubmission(null);
                    }
                }}
                onCreateAndLink={(submission) => {
                    setPrefillSubmission(submission);
                    setCreateOpen(true);
                }}
            />

            <Dialog
                open={archiveTarget !== null}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setArchiveTarget(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            Archive {archiveTarget?.displayName}?
                        </DialogTitle>
                        <DialogDescription>
                            Their past {labels.serviceRecords.toLowerCase()} and
                            signed intake history remain preserved. Restore them
                            anytime before logging new visits.
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter className="gap-2 pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setArchiveTarget(null)}
                            disabled={isArchiving}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={confirmArchive}
                            disabled={isArchiving}
                        >
                            {isArchiving
                                ? 'Archiving…'
                                : `Archive ${labels.client}`}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {publicIntakeUrl && publicIntakeQrSvg && (
                <IntakeQrDialog
                    open={qrOpen}
                    onOpenChange={setQrOpen}
                    url={publicIntakeUrl}
                    qrSvg={publicIntakeQrSvg}
                    formName={publicIntakeFormName}
                />
            )}

            <CsvImportDialog
                open={importOpen}
                onOpenChange={setImportOpen}
                title={`Import ${labels.clients} from CSV`}
                description={`Upload a CSV file to bulk-add ${labels.clients.toLowerCase()}. Preview and check for duplicates before saving.`}
                entityLabel={labels.clients}
                templateUrl={clientsImportTemplate.url()}
                previewUrl={previewClientsImport.url()}
                importUrl={storeClientsImport.url()}
                expectedColumns={['display_name', 'phone', 'email', 'notes']}
                previewColumns={[
                    { key: 'display_name', label: 'Name' },
                    { key: 'phone', label: 'Phone' },
                    { key: 'email', label: 'Email' },
                ]}
            />

            <ClientQuickViewSheet
                clientId={quickViewClientId}
                open={quickViewClientId !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setQuickViewClientId(null);
                    }
                }}
            />
        </>
    );
}
