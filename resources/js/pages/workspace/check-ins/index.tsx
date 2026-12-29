import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import {
    Check,
    ClipboardCheck,
    Copy,
    Link2,
    Printer,
    QrCode,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
    index as checkInsIndex,
    print as printCheckIns,
} from '@/actions/App/Http/Controllers/Workspace/CheckInController';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { index as intakeFormsIndex } from '@/actions/App/Http/Controllers/Workspace/IntakeFormController';
import { show as printIntakeSubmission } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionPrintController';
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
import { Input } from '@/components/ui/input';
import { ClientFormDialog } from '@/components/workspace/client-form-dialog';
import { EmptyState } from '@/components/workspace/empty-state';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { IntakeQrDialog } from '@/components/workspace/intake-qr-dialog';
import {
    IntakeSubmissionDrawer,
    type UnlinkedAppointmentOption,
} from '@/components/workspace/intake-submission-drawer';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { isModifiedClick } from '@/components/workspace/client-quick-view-sheet';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { isInteractiveRowClick } from '@/lib/row-click';
import {
    getVerticalSampleService,
    notifyTourSampleAction,
    shouldShowTourSample,
    TOUR_SAMPLE_CLIENT_NAME,
    TOUR_SAMPLE_CLIENT_PHONE,
} from '@/lib/workflow-sample-data';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';
import { cn } from '@/lib/utils';
import type { IntakeSubmissionItem } from '@/types';

type CheckInsIndexProps = {
    filters: {
        status: 'all' | 'unlinked' | 'linked';
        search: string;
        date_from: string;
        date_to: string;
        perPage?: number;
    };
    counts: {
        all: number;
        unlinked: number;
        linked: number;
    };
    timezone: string;
    submissions: {
        data: IntakeSubmissionItem[];
        currentPage: number;
        lastPage: number;
        perPage: number;
        total: number;
        from: number | null;
        to: number | null;
        prevPageUrl: string | null;
        nextPageUrl: string | null;
    };
    inspectedSubmission: IntakeSubmissionItem | null;
    publicIntakeUrl: string | null;
    publicIntakeQrSvg: string | null;
    publicIntakeFormName: string | null;
    todaysUnlinkedAppointments?: UnlinkedAppointmentOption[];
};

export default function CheckInsIndex({
    filters,
    counts,
    timezone,
    submissions,
    inspectedSubmission,
    publicIntakeUrl,
    publicIntakeQrSvg,
    publicIntakeFormName,
    todaysUnlinkedAppointments = [],
}: CheckInsIndexProps) {
    const { organization, labels, permissions } = useWorkspaceOrganization();
    const [searchInput, setSearchInput] = useState(filters.search);
    const [dateFromInput, setDateFromInput] = useState(filters.date_from);
    const [dateToInput, setDateToInput] = useState(filters.date_to);
    const [copiedLink, setCopiedLink] = useState(false);
    const [qrOpen, setQrOpen] = useState(false);
    const [activeSubmission, setActiveSubmission] =
        useState<IntakeSubmissionItem | null>(inspectedSubmission);
    const [activeSubmissionTab, setActiveSubmissionTab] = useState<
        'details' | 'client'
    >('details');
    const [prefillSubmission, setPrefillSubmission] =
        useState<IntakeSubmissionItem | null>(null);
    const [createClientOpen, setCreateClientOpen] = useState(false);

    const openSubmissionDrawer = (
        submission: IntakeSubmissionItem,
        tab: 'details' | 'client' = 'details',
    ) => {
        setActiveSubmissionTab(tab);
        setActiveSubmission(submission);
    };

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Intake Queue',
                    href: checkInsIndex(),
                },
            ],
        });
    }, []);

    useEffect(() => {
        setSearchInput(filters.search);
        setDateFromInput(filters.date_from);
        setDateToInput(filters.date_to);
    }, [filters.search, filters.date_from, filters.date_to]);

    useEffect(() => {
        if (inspectedSubmission) {
            setActiveSubmission(inspectedSubmission);
        }
    }, [inspectedSubmission]);

    const buildQuery = (overrides: Record<string, string | undefined> = {}) => {
        const merged: Record<string, string | number> = {};
        const nextStatus = overrides.status ?? filters.status;
        const nextSearch = overrides.search ?? searchInput;
        const nextDateFrom = overrides.date_from ?? dateFromInput;
        const nextDateTo = overrides.date_to ?? dateToInput;

        if (nextStatus && nextStatus !== 'all') {
            merged.status = nextStatus;
        }
        if (nextSearch.trim() !== '') {
            merged.search = nextSearch.trim();
        }
        if (nextDateFrom !== '') {
            merged.date_from = nextDateFrom;
        }
        if (nextDateTo !== '') {
            merged.date_to = nextDateTo;
        }
        if (overrides.inspect) {
            merged.inspect = overrides.inspect;
        }
        const nextPerPage = filters.perPage ?? 10;
        if (nextPerPage !== 10) {
            merged.per_page = nextPerPage;
        }

        return merged;
    };

    const [isFetching, setIsFetching] = useState(false);
    const { cellPaddingClass, headPaddingClass } = useTableDensity();
    const submissionIds = submissions.data.map((s) => s.id);
    const {
        selectedIds,
        allSelected,
        someSelected,
        isSelected,
        toggleRow,
        toggleAll,
        clearSelection,
    } = useTableSelection(submissionIds);

    const visitWithFilters = (
        overrides?: Partial<{
            status: 'all' | 'unlinked' | 'linked';
            search: string;
            date_from: string;
            date_to: string;
            per_page: number;
        }>,
    ) => {
        const query = buildQuery({
            status: overrides?.status,
            search: overrides?.search,
            date_from: overrides?.date_from,
            date_to: overrides?.date_to,
        });
        if (overrides?.per_page !== undefined) {
            if (overrides.per_page !== 10) {
                query.per_page = overrides.per_page;
            } else {
                delete query.per_page;
            }
        }

        router.get(
            checkInsIndex.url({ query }),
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
        setDateFromInput('');
        setDateToInput('');
        router.get(
            checkInsIndex.url(),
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

    const tourActive = useWorkflowTourStore((state) => state.tourActive);
    const activeTourId = useWorkflowTourStore((state) => state.activeTourId);
    const showTourSample = shouldShowTourSample(tourActive, activeTourId, [
        'receive-client',
    ]);
    const sampleService = getVerticalSampleService(organization?.presetKey);

    const activeFilterChips: ActiveFilterChip[] = [];
    if (filters.status !== 'all') {
        activeFilterChips.push({
            key: 'status',
            label: 'Status',
            value: filters.status === 'unlinked' ? 'Needs Link' : 'Linked',
            onRemove: () => visitWithFilters({ status: 'all' }),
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
    if (filters.date_from !== '' || filters.date_to !== '') {
        activeFilterChips.push({
            key: 'dates',
            label: 'Dates',
            value: `${filters.date_from || '…'} to ${filters.date_to || '…'}`,
            onRemove: () => {
                setDateFromInput('');
                setDateToInput('');
                visitWithFilters({ date_from: '', date_to: '' });
            },
        });
    }

    const buildPrintUrl = (ids?: (string | number)[]) =>
        printCheckIns.url({
            query: ids
                ? { ids: ids.join(',') }
                : buildQuery({
                      status: filters.status,
                      search: filters.search,
                      date_from: filters.date_from,
                      date_to: filters.date_to,
                  }),
        });

    const handleCopyIntakeLink = async () => {
        if (!publicIntakeUrl) {
            return;
        }

        try {
            await navigator.clipboard.writeText(publicIntakeUrl);
            setCopiedLink(true);
            window.setTimeout(() => setCopiedLink(false), 2000);
        } catch {
            // Clipboard API may be unavailable in non-secure contexts.
        }
    };

    const statusTabs: Array<{
        key: 'all' | 'unlinked' | 'linked';
        label: string;
        count: number;
    }> = [
        { key: 'all', label: 'All', count: counts.all },
        { key: 'unlinked', label: 'Needs Link', count: counts.unlinked },
        { key: 'linked', label: 'Linked', count: counts.linked },
    ];

    return (
        <>
            <Head title="Intake Queue" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
                    <div className="min-w-0">
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            Intake Queue
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Review signed intake submissions, match waiting-room
                            forms to {labels.clients.toLowerCase()}, and print
                            consent copies ({timezone}).
                        </p>
                    </div>

                    {publicIntakeUrl ? (
                        <div
                            data-tour="intake-qr-button"
                            className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end"
                        >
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
                        </div>
                    ) : permissions.manageIntakeForms ? (
                        <div
                            data-tour="intake-qr-button"
                            className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end"
                        >
                            <Button asChild variant="outline">
                                <Link href={intakeFormsIndex()}>
                                    <QrCode aria-hidden="true" />
                                    <span>Publish Intake Form &amp; QR</span>
                                </Link>
                            </Button>
                        </div>
                    ) : (
                        <div
                            data-tour="intake-qr-button"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-dashed px-3 py-1.5 text-xs text-muted-foreground lg:shrink-0"
                        >
                            <QrCode aria-hidden="true" className="size-3.5" />
                            <span>No published intake QR yet</span>
                        </div>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {statusTabs.map((tab) => {
                        const isActive = filters.status === tab.key;

                        return (
                            <Link
                                key={tab.key}
                                href={checkInsIndex.url({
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
                            searchPlaceholder={`Search by ${labels.client.toLowerCase()} name or phone…`}
                            searchAriaLabel="Search intake queue"
                            isLoading={isFetching}
                            selectedCount={selectedIds.length}
                            onClearSelection={clearSelection}
                            onPrintSelected={() =>
                                router.visit(buildPrintUrl(selectedIds))
                            }
                            printMenu={
                                <TablePrintMenu
                                    currentViewIds={submissionIds}
                                    selectedIds={selectedIds}
                                    buildPrintUrl={buildPrintUrl}
                                />
                            }
                        >
                            <Input
                                id="check-ins-date-from"
                                type="date"
                                aria-label="From date"
                                value={dateFromInput}
                                onChange={(event) => {
                                    const next = event.target.value;
                                    setDateFromInput(next);
                                    visitWithFilters({ date_from: next });
                                }}
                                className="h-9 min-w-[136px] flex-1 sm:w-[150px] sm:flex-none"
                            />

                            <Input
                                id="check-ins-date-to"
                                type="date"
                                aria-label="To date"
                                value={dateToInput}
                                onChange={(event) => {
                                    const next = event.target.value;
                                    setDateToInput(next);
                                    visitWithFilters({ date_to: next });
                                }}
                                className="h-9 min-w-[136px] flex-1 sm:w-[150px] sm:flex-none"
                            />
                        </TableFilterBar>

                        <TableActiveFilters
                            filters={activeFilterChips}
                            totalResults={submissions.total}
                            onClearAll={clearFilters}
                        />
                    </CardContent>
                </Card>

                <Card className="overflow-hidden py-0">
                    <CardContent className="p-0">
                        {submissions.data.length === 0 && !showTourSample ? (
                            <EmptyState
                                icon={ClipboardCheck}
                                title="No intake submissions yet"
                                description="Share your public intake link or QR code so respondents can submit their form from a phone or waiting-room tablet."
                                action={
                                    publicIntakeUrl ? (
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => setQrOpen(true)}
                                        >
                                            <QrCode aria-hidden="true" />
                                            <span>Show QR Code</span>
                                        </Button>
                                    ) : permissions.manageIntakeForms ? (
                                        <Button asChild size="sm">
                                            <Link href={intakeFormsIndex()}>
                                                <span>
                                                    Configure Intake Form
                                                </span>
                                            </Link>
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
                                                    aria-label="Select all intake submissions on page"
                                                />
                                            </th>
                                            <th className={headPaddingClass}>
                                                Submitted
                                            </th>
                                            <th className={headPaddingClass}>
                                                Respondent
                                            </th>
                                            <th className={headPaddingClass}>
                                                Form &amp; Version
                                            </th>
                                            <th className={headPaddingClass}>
                                                Status
                                            </th>
                                            <th
                                                className={`${headPaddingClass} text-right`}
                                            >
                                                Actions
                                            </th>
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
                                                        aria-label="Sample tour row"
                                                    />
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} text-xs whitespace-nowrap text-muted-foreground`}
                                                >
                                                    Just now
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <div className="flex flex-col gap-0.5">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <span className="font-medium text-foreground">
                                                                {
                                                                    TOUR_SAMPLE_CLIENT_NAME
                                                                }
                                                            </span>
                                                            <Badge variant="tagAccent">
                                                                Tour Sample
                                                            </Badge>
                                                        </div>
                                                        <span className="text-xs text-muted-foreground tabular-nums">
                                                            {
                                                                TOUR_SAMPLE_CLIENT_PHONE
                                                            }
                                                        </span>
                                                    </div>
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} whitespace-nowrap`}
                                                >
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-foreground">
                                                            {
                                                                sampleService.intakeFormName
                                                            }
                                                        </span>
                                                        <Badge variant="tag">
                                                            v1
                                                        </Badge>
                                                    </div>
                                                </td>
                                                <td
                                                    className={cellPaddingClass}
                                                >
                                                    <Badge variant="warning">
                                                        Needs Link
                                                    </Badge>
                                                </td>
                                                <td
                                                    className={`${cellPaddingClass} text-right`}
                                                >
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            variant="outline"
                                                            data-tour="sample-intake-inspect-btn"
                                                            onClick={
                                                                notifyTourSampleAction
                                                            }
                                                        >
                                                            <Link2 aria-hidden="true" />
                                                            <span>
                                                                Inspect / Link
                                                            </span>
                                                        </Button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                        {submissions.data.map((submission) => {
                                            const displayName =
                                                submission.suggestedClient
                                                    .displayName ||
                                                submission.signerName ||
                                                'Unnamed Respondent';
                                            const phone =
                                                submission.suggestedClient
                                                    .phone;

                                            return (
                                                <tr
                                                    key={submission.id}
                                                    onClick={(event) => {
                                                        if (
                                                            isInteractiveRowClick(
                                                                event,
                                                            )
                                                        ) {
                                                            return;
                                                        }
                                                        openSubmissionDrawer(
                                                            submission,
                                                            'details',
                                                        );
                                                    }}
                                                    className={cn(
                                                        'cursor-pointer align-middle transition-colors hover:bg-muted/35',
                                                        inspectedSubmission?.id ===
                                                            submission.id
                                                            ? 'border-l-2 border-l-emerald-500 bg-emerald-500/[0.06]'
                                                            : isSelected(
                                                                  submission.id,
                                                              ) &&
                                                                  'bg-primary/[0.04]',
                                                    )}
                                                >
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <Checkbox
                                                            checked={isSelected(
                                                                submission.id,
                                                            )}
                                                            onCheckedChange={(
                                                                checked,
                                                            ) =>
                                                                toggleRow(
                                                                    submission.id,
                                                                    checked ===
                                                                        true,
                                                                )
                                                            }
                                                            aria-label={`Select ${displayName}`}
                                                        />
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} text-xs whitespace-nowrap text-muted-foreground tabular-nums`}
                                                    >
                                                        <FormattedTimestamp
                                                            iso={
                                                                submission.submittedAt
                                                            }
                                                        />
                                                    </td>
                                                    <td
                                                        className={
                                                            cellPaddingClass
                                                        }
                                                    >
                                                        <div className="flex flex-col gap-0.5">
                                                            <span className="font-medium text-foreground">
                                                                {displayName}
                                                            </span>
                                                            {phone && (
                                                                <span className="text-xs text-muted-foreground tabular-nums">
                                                                    {formatPhPhoneDisplay(
                                                                        phone,
                                                                    )}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td
                                                        className={`${cellPaddingClass} whitespace-nowrap`}
                                                    >
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-foreground">
                                                                {
                                                                    submission.formName
                                                                }
                                                            </span>
                                                            {submission.versionNumber !==
                                                                null && (
                                                                <Badge
                                                                    variant="tag"
                                                                    className="tabular-nums"
                                                                >
                                                                    v
                                                                    {
                                                                        submission.versionNumber
                                                                    }
                                                                </Badge>
                                                            )}
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        {submission.linkedClient ? (
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <Badge variant="success">
                                                                    Linked
                                                                </Badge>
                                                                <Link
                                                                    href={showClient.url(
                                                                        submission
                                                                            .linkedClient
                                                                            .id,
                                                                    )}
                                                                    prefetch
                                                                    onClick={(
                                                                        event,
                                                                    ) => {
                                                                        if (
                                                                            !isModifiedClick(
                                                                                event,
                                                                            )
                                                                        ) {
                                                                            event.preventDefault();
                                                                            openSubmissionDrawer(
                                                                                submission,
                                                                                'client',
                                                                            );
                                                                        }
                                                                    }}
                                                                    className="text-xs font-medium text-foreground underline-offset-4 hover:underline"
                                                                >
                                                                    {
                                                                        submission
                                                                            .linkedClient
                                                                            .displayName
                                                                    }
                                                                </Link>
                                                            </div>
                                                        ) : (
                                                            <Badge variant="warning">
                                                                Needs Link
                                                            </Badge>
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
                                                                    href={checkInsIndex.url(
                                                                        {
                                                                            query: buildQuery(
                                                                                {
                                                                                    inspect:
                                                                                        submission.id,
                                                                                },
                                                                            ),
                                                                        },
                                                                    )}
                                                                    preserveScroll
                                                                    onClick={(
                                                                        event,
                                                                    ) => {
                                                                        if (
                                                                            !event.metaKey &&
                                                                            !event.ctrlKey &&
                                                                            !event.shiftKey &&
                                                                            !event.altKey &&
                                                                            event.button ===
                                                                                0
                                                                        ) {
                                                                            event.preventDefault();
                                                                            openSubmissionDrawer(
                                                                                submission,
                                                                                'details',
                                                                            );
                                                                        }
                                                                    }}
                                                                >
                                                                    <Link2 aria-hidden="true" />
                                                                    <span>
                                                                        Inspect
                                                                        / Link
                                                                    </span>
                                                                </Link>
                                                            </Button>

                                                            <Button
                                                                asChild
                                                                variant="ghost"
                                                                size="icon-sm"
                                                                title="Print Consent"
                                                            >
                                                                <Link
                                                                    href={printIntakeSubmission.url(
                                                                        submission.id,
                                                                    )}
                                                                    aria-label="Print Consent"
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
                        <TablePaginationBar
                            currentPage={submissions.currentPage}
                            lastPage={submissions.lastPage}
                            total={submissions.total}
                            from={submissions.from}
                            to={submissions.to}
                            perPage={
                                filters.perPage ?? submissions.perPage ?? 10
                            }
                            onPerPageChange={(perPage) =>
                                visitWithFilters({ per_page: perPage })
                            }
                            onPageChange={(url) => {
                                if (url) {
                                    router.visit(url, { preserveScroll: true });
                                }
                            }}
                            prevPageUrl={submissions.prevPageUrl}
                            nextPageUrl={submissions.nextPageUrl}
                            itemLabel="submissions"
                        />
                    </CardContent>
                </Card>
            </div>

            <IntakeSubmissionDrawer
                submission={activeSubmission}
                open={activeSubmission !== null}
                initialTab={activeSubmissionTab}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setActiveSubmission(null);
                    }
                }}
                todaysUnlinkedAppointments={todaysUnlinkedAppointments}
                onCreateAndLink={(submission) => {
                    setPrefillSubmission(submission);
                    setCreateClientOpen(true);
                }}
            />

            <ClientFormDialog
                open={createClientOpen}
                onOpenChange={setCreateClientOpen}
                fromSubmission={prefillSubmission}
                stayOnCheckIns
                todaysUnlinkedAppointments={todaysUnlinkedAppointments}
            />

            {publicIntakeUrl && publicIntakeQrSvg && (
                <IntakeQrDialog
                    open={qrOpen}
                    onOpenChange={setQrOpen}
                    url={publicIntakeUrl}
                    qrSvg={publicIntakeQrSvg}
                    formName={publicIntakeFormName}
                />
            )}
        </>
    );
}
