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
    Search,
    UserPlus,
    X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
    destroy as restoreClient,
    store as archiveClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientArchiveController';
import {
    index as clientsIndex,
    show as showClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { DentalClientSummary } from '@/components/modules/dental/dental-client-summary';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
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
    const { organization, labels } = useWorkspaceOrganization();
    const isDental = organization?.presetKey === 'dental';

    const [searchText, setSearchText] = useState(filters.search);
    const [createOpen, setCreateOpen] = useState(false);
    const [prefillSubmission, setPrefillSubmission] =
        useState<IntakeSubmissionItem | null>(null);
    const [activeSubmission, setActiveSubmission] =
        useState<IntakeSubmissionItem | null>(null);
    const [intakeTab, setIntakeTab] = useState<'unlinked' | 'recent'>(
        'unlinked',
    );
    const [showIntakesPanel, setShowIntakesPanel] = useState(
        unlinkedCount > 0,
    );
    const [archiveTarget, setArchiveTarget] = useState<DirectoryClient | null>(
        null,
    );
    const [isArchiving, setIsArchiving] = useState(false);
    const [copiedLink, setCopiedLink] = useState(false);
    const [qrOpen, setQrOpen] = useState(false);
    const isFirstRender = useRef(true);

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

    useEffect(() => {
        if (isFirstRender.current) {
            isFirstRender.current = false;
            return;
        }

        const trimmed = searchText.trim();

        if (trimmed === filters.search) {
            return;
        }

        const timer = window.setTimeout(() => {
            router.get(
                clientsIndex.url(),
                {
                    ...(trimmed !== '' ? { search: trimmed } : {}),
                    ...(filters.status !== 'active'
                        ? { status: filters.status }
                        : {}),
                },
                {
                    preserveState: true,
                    preserveScroll: true,
                    replace: true,
                },
            );
        }, 280);

        return () => window.clearTimeout(timer);
    }, [searchText, filters.search, filters.status]);

    const applyStatusFilter = (nextStatus: 'active' | 'archived' | 'all') => {
        const trimmed = searchText.trim();

        router.get(
            clientsIndex.url(),
            {
                ...(trimmed !== '' ? { search: trimmed } : {}),
                ...(nextStatus !== 'active' ? { status: nextStatus } : {}),
                ...(filters.balance === 'with_balance'
                    ? { balance: 'with_balance' }
                    : {}),
            },
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };

    const applyBalanceFilter = (nextBalance: 'all' | 'with_balance') => {
        const trimmed = searchText.trim();

        router.get(
            clientsIndex.url(),
            {
                ...(trimmed !== '' ? { search: trimmed } : {}),
                ...(filters.status !== 'active'
                    ? { status: filters.status }
                    : {}),
                ...(nextBalance === 'with_balance'
                    ? { balance: 'with_balance' }
                    : {}),
            },
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };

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
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            {labels.clients}
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Search by name or phone, review walk-in intakes, and
                            open {labels.serviceRecords.toLowerCase()}.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {publicIntakeUrl && (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={handleCopyIntakeLink}
                                >
                                    {copiedLink ? (
                                        <Check aria-hidden="true" />
                                    ) : (
                                        <Copy aria-hidden="true" />
                                    )}
                                    <span>
                                        {copiedLink
                                            ? 'Copied Intake URL'
                                            : 'Copy Public Intake Link'}
                                    </span>
                                </Button>

                                {publicIntakeQrSvg && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => setQrOpen(true)}
                                    >
                                        <QrCode aria-hidden="true" />
                                        <span>Show QR Code</span>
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
                                    setShowIntakesPanel(
                                        (previous) => !previous,
                                    )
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
                    <div className="flex flex-col justify-between gap-3 border-b p-4 sm:flex-row sm:items-center sm:px-5">
                        <div className="relative flex-1 sm:max-w-md">
                            <label
                                htmlFor="directory-search"
                                className="sr-only"
                            >
                                Search {labels.clients.toLowerCase()} by name or
                                phone
                            </label>
                            <Search
                                aria-hidden="true"
                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                            />
                            <Input
                                id="directory-search"
                                name="search"
                                type="search"
                                autoComplete="off"
                                placeholder="Search by name or phone number…"
                                value={searchText}
                                onChange={(event) =>
                                    setSearchText(event.target.value)
                                }
                                className="h-10 pr-9 pl-9"
                            />
                            {searchText !== '' && (
                                <button
                                    type="button"
                                    aria-label="Clear search"
                                    onClick={() => setSearchText('')}
                                    className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                                >
                                    <X aria-hidden="true" className="size-4" />
                                </button>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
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
                        </div>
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
                                    className="flex flex-col justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center sm:px-5"
                                >
                                    <Link
                                        href={showClient.url(client.id)}
                                        prefetch
                                        className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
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
                                            aria-label={`Open ${client.displayName}`}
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

                    {clients.lastPage > 1 && (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3.5 sm:px-5">
                            <p className="text-xs text-muted-foreground tabular-nums">
                                Showing {clients.from ?? 0}–{clients.to ?? 0} of{' '}
                                {clients.total}
                            </p>

                            <div className="flex items-center gap-2">
                                {clients.prevPageUrl ? (
                                    <Button asChild variant="outline" size="sm">
                                        <Link
                                            href={clients.prevPageUrl}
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

                                {clients.nextPageUrl ? (
                                    <Button asChild variant="outline" size="sm">
                                        <Link
                                            href={clients.nextPageUrl}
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
        </>
    );
}
