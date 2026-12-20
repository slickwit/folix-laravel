import { Head, Link, router } from '@inertiajs/react';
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
import { DentalClientSummary } from '@/Components/Modules/Dental/DentalClientSummary';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import { ClientFormDialog } from '@/Components/workspace/client-form-dialog';
import { FormattedTimestamp } from '@/Components/workspace/format-date';
import { IntakeSubmissionDrawer } from '@/Components/workspace/intake-submission-drawer';
import WorkspaceLayout, {
    useWorkspaceOrganization,
} from '@/Layouts/WorkspaceLayout';
import type {
    DirectoryClient,
    IntakeSubmissionItem,
    LinkableClient,
    PaginatedClients,
} from '@/types';

type ClientsIndexProps = {
    filters: {
        search: string;
        status: 'active' | 'archived' | 'all';
    };
    counts: {
        active: number;
        archived: number;
        all: number;
    };
    clients: PaginatedClients;
    unlinkedCount: number;
    unlinkedSubmissions: IntakeSubmissionItem[];
    recentSubmissions: IntakeSubmissionItem[];
    linkableClients: LinkableClient[];
    publicIntakeUrl: string | null;
};

export default function ClientsIndex({
    filters,
    counts,
    clients,
    unlinkedCount,
    unlinkedSubmissions,
    recentSubmissions,
    linkableClients,
    publicIntakeUrl,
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
    const isFirstRender = useRef(true);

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
        <WorkspaceLayout title={labels.clients}>
            <Head title={labels.clients} />

            <div className="flex flex-col gap-5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-[#10201E] dark:text-[#ECF3F2]">
                            {labels.clients}
                        </h1>
                        <p className="mt-0.5 text-sm text-[#4E6360] dark:text-[#97ACA8]">
                            Search by name or phone, review walk-in intakes, and
                            open {labels.serviceRecords.toLowerCase()}.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {publicIntakeUrl && (
                            <button
                                type="button"
                                onClick={handleCopyIntakeLink}
                                className="inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-2 text-xs font-medium text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                            >
                                {copiedLink ? (
                                    <Check
                                        aria-hidden="true"
                                        className="size-4 text-[#0F766E] dark:text-teal-400"
                                    />
                                ) : (
                                    <Copy
                                        aria-hidden="true"
                                        className="size-4 text-[#0F766E] dark:text-teal-400"
                                    />
                                )}
                                <span>
                                    {copiedLink
                                        ? 'Copied Intake URL'
                                        : 'Copy Public Intake Link'}
                                </span>
                            </button>
                        )}

                        {(unlinkedCount > 0 ||
                            recentSubmissions.length > 0) && (
                            <button
                                type="button"
                                aria-expanded={showIntakesPanel}
                                onClick={() =>
                                    setShowIntakesPanel(
                                        (previous) => !previous,
                                    )
                                }
                                className="inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-2 text-xs font-semibold text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                            >
                                <Inbox
                                    aria-hidden="true"
                                    className="size-4 text-[#0F766E] dark:text-teal-400"
                                />
                                <span>Intakes</span>
                                {unlinkedCount > 0 && (
                                    <span className="rounded-full bg-[#0F766E] px-2 py-0.5 text-xs font-semibold text-white tabular-nums dark:bg-teal-600">
                                        {unlinkedCount}
                                    </span>
                                )}
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() => {
                                setPrefillSubmission(null);
                                setCreateOpen(true);
                            }}
                            className="inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#0D655E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                            <Plus aria-hidden="true" className="size-4" />
                            <span>New {labels.client}</span>
                        </button>
                    </div>
                </div>

                {showIntakesPanel &&
                    (unlinkedSubmissions.length > 0 ||
                        recentSubmissions.length > 0) && (
                        <section
                            aria-labelledby="walk-in-intakes-heading"
                            className="overflow-hidden rounded-2xl border border-[#DCE4E2] border-l-4 border-l-[#0F766E] bg-white shadow-xs dark:border-[#233230] dark:border-l-teal-500 dark:bg-[#131C1B]"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E6ECEB] px-4 py-3.5 sm:px-5 dark:border-[#233230]">
                                <div className="flex items-center gap-2">
                                    <ClipboardList
                                        aria-hidden="true"
                                        className="size-4 text-[#0F766E] dark:text-teal-400"
                                    />
                                    <h2
                                        id="walk-in-intakes-heading"
                                        className="text-sm font-semibold text-[#10201E] dark:text-[#ECF3F2]"
                                    >
                                        Intake Responses
                                    </h2>
                                </div>

                                <div
                                    role="group"
                                    aria-label="Filter intake responses"
                                    className="inline-flex rounded-xl border border-[#DCE4E2] bg-[#F4F7F6] p-0.5 dark:border-[#2A3C39] dark:bg-[#0C1211]"
                                >
                                    <button
                                        type="button"
                                        aria-pressed={intakeTab === 'unlinked'}
                                        onClick={() => setIntakeTab('unlinked')}
                                        className={`min-h-8 touch-manipulation rounded-lg px-3 py-1 text-xs font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none ${
                                            intakeTab === 'unlinked'
                                                ? 'bg-white font-semibold text-[#10201E] shadow-2xs dark:bg-[#1C2A28] dark:text-[#ECF3F2]'
                                                : 'text-[#4E6360] dark:text-[#97ACA8]'
                                        }`}
                                    >
                                        Needs Linking ({unlinkedCount})
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={intakeTab === 'recent'}
                                        onClick={() => setIntakeTab('recent')}
                                        className={`min-h-8 touch-manipulation rounded-lg px-3 py-1 text-xs font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none ${
                                            intakeTab === 'recent'
                                                ? 'bg-white font-semibold text-[#10201E] shadow-2xs dark:bg-[#1C2A28] dark:text-[#ECF3F2]'
                                                : 'text-[#4E6360] dark:text-[#97ACA8]'
                                        }`}
                                    >
                                        Recently Linked (
                                        {recentSubmissions.length})
                                    </button>
                                </div>
                            </div>

                            {visibleSubmissions.length === 0 ? (
                                <p className="px-5 py-6 text-sm text-[#4E6360] dark:text-[#97ACA8]">
                                    All submitted intake responses are currently
                                    linked.
                                </p>
                            ) : (
                                <ul className="divide-y divide-[#E6ECEB] dark:divide-[#233230]">
                                    {visibleSubmissions.map((submission) => (
                                        <li
                                            key={submission.id}
                                            className="flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <p className="font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                                                        {submission
                                                            .suggestedClient
                                                            .displayName ||
                                                            submission.signerName ||
                                                            'Unnamed Respondent'}
                                                    </p>
                                                    {submission.suggestedClient
                                                        .phone && (
                                                        <span className="text-xs text-[#4E6360] tabular-nums dark:text-[#97ACA8]">
                                                            {
                                                                submission
                                                                    .suggestedClient
                                                                    .phone
                                                            }
                                                        </span>
                                                    )}
                                                </div>

                                                <p className="mt-0.5 text-xs text-[#4E6360] dark:text-[#97ACA8]">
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
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setPrefillSubmission(
                                                                submission,
                                                            );
                                                            setCreateOpen(true);
                                                        }}
                                                        className="inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0D655E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:bg-teal-600"
                                                    >
                                                        <UserPlus
                                                            aria-hidden="true"
                                                            className="size-3.5"
                                                        />
                                                        <span>
                                                            Create & Link{' '}
                                                            {labels.client}
                                                        </span>
                                                    </button>
                                                )}

                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setActiveSubmission(
                                                            submission,
                                                        )
                                                    }
                                                    className="inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-2 text-xs font-medium text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]"
                                                >
                                                    <Link2
                                                        aria-hidden="true"
                                                        className="size-3.5 text-[#0F766E] dark:text-teal-400"
                                                    />
                                                    <span>
                                                        {submission.linkedClient
                                                            ? 'Inspect / Re-link'
                                                            : 'Inspect / Link Existing'}
                                                    </span>
                                                </button>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    )}

                <section
                    aria-label={`${labels.clients} directory`}
                    className="overflow-hidden rounded-2xl border border-[#DCE4E2] bg-white shadow-xs dark:border-[#233230] dark:bg-[#131C1B]"
                >
                    <div className="flex flex-col justify-between gap-3 border-b border-[#E6ECEB] p-4 sm:flex-row sm:items-center sm:px-5 dark:border-[#233230]">
                        <div className="relative flex-1 sm:max-w-md">
                            <label htmlFor="directory-search" className="sr-only">
                                Search {labels.clients.toLowerCase()} by name or
                                phone
                            </label>
                            <Search
                                aria-hidden="true"
                                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#4E6360] dark:text-[#97ACA8]"
                            />
                            <input
                                id="directory-search"
                                name="search"
                                type="search"
                                autoComplete="off"
                                placeholder="Search by name or phone number…"
                                value={searchText}
                                onChange={(event) =>
                                    setSearchText(event.target.value)
                                }
                                className="min-h-11 w-full rounded-xl border border-[#C5D3D0] bg-[#F8FAFA] pr-10 pl-10 text-base text-[#10201E] transition-colors placeholder:text-[#738A86] focus:bg-white focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]"
                            />
                            {searchText !== '' && (
                                <button
                                    type="button"
                                    aria-label="Clear search"
                                    onClick={() => setSearchText('')}
                                    className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 touch-manipulation items-center justify-center rounded-lg text-[#4E6360] hover:bg-[#E6ECEB] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:text-[#97ACA8] dark:hover:bg-[#1C2A28]"
                                >
                                    <X aria-hidden="true" className="size-4" />
                                </button>
                            )}
                        </div>

                        <div
                            role="group"
                            aria-label={`Filter ${labels.clients.toLowerCase()} by archive status`}
                            className="inline-flex self-start rounded-xl border border-[#DCE4E2] bg-[#F4F7F6] p-1 sm:self-auto dark:border-[#2A3C39] dark:bg-[#0C1211]"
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
                                        className={`min-h-9 touch-manipulation rounded-lg px-3 py-1.5 text-xs font-medium tabular-nums transition-colors focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none ${
                                            active
                                                ? 'bg-white font-semibold text-[#10201E] shadow-2xs dark:bg-[#1C2A28] dark:text-[#ECF3F2]'
                                                : 'text-[#4E6360] hover:text-[#10201E] dark:text-[#97ACA8] dark:hover:text-[#ECF3F2]'
                                        }`}
                                    >
                                        {label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {clients.data.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
                            <p className="text-base font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                                {filters.search !== ''
                                    ? `No ${labels.clients.toLowerCase()} match “${filters.search}”`
                                    : filters.status === 'archived'
                                      ? `No archived ${labels.clients.toLowerCase()}`
                                      : `No ${labels.clients.toLowerCase()} recorded yet`}
                            </p>
                            <p className="max-w-md text-sm text-[#4E6360] dark:text-[#97ACA8]">
                                {filters.search !== ''
                                    ? 'Check the spelling or try searching with the last 4 digits of their mobile number.'
                                    : `Add your first ${labels.client.toLowerCase()} or share the public intake link to check someone in.`}
                            </p>
                        </div>
                    ) : (
                        <ul className="divide-y divide-[#E6ECEB] dark:divide-[#233230]">
                            {clients.data.map((client) => (
                                <li
                                    key={client.id}
                                    className="flex flex-col justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[#F8FAFA] sm:flex-row sm:items-center sm:px-5 dark:hover:bg-[#172220]"
                                >
                                    <Link
                                        href={showClient.url(client.id)}
                                        prefetch
                                        className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-lg focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none"
                                    >
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="truncate text-base font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                                                {client.displayName}
                                            </span>

                                            {client.isArchived && (
                                                <span className="rounded-md border border-amber-500/35 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 dark:border-amber-500/35 dark:bg-amber-950/40 dark:text-amber-200">
                                                    Archived
                                                </span>
                                            )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4E6360] dark:text-[#97ACA8]">
                                            {client.phone && (
                                                <span className="font-medium tabular-nums">
                                                    {client.phone}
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
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleRestore(client)
                                                }
                                                className="inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border border-[#C5D3D0] bg-white px-3 py-1.5 text-xs font-medium text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]"
                                            >
                                                <ArchiveRestore
                                                    aria-hidden="true"
                                                    className="size-3.5 text-[#0F766E] dark:text-teal-400"
                                                />
                                                <span>Restore</span>
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                aria-label={`Archive ${client.displayName}`}
                                                onClick={() =>
                                                    setArchiveTarget(client)
                                                }
                                                className="inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border border-transparent px-2.5 py-1.5 text-xs font-medium text-[#4E6360] transition-colors hover:border-[#DCE4E2] hover:bg-white hover:text-[#10201E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:text-[#97ACA8] dark:hover:border-[#2D403D] dark:hover:bg-[#101817] dark:hover:text-[#ECF3F2]"
                                            >
                                                <Archive
                                                    aria-hidden="true"
                                                    className="size-3.5"
                                                />
                                                <span>Archive</span>
                                            </button>
                                        )}

                                        <Link
                                            href={showClient.url(client.id)}
                                            prefetch
                                            aria-label={`Open ${client.displayName}`}
                                            className="inline-flex size-10 touch-manipulation items-center justify-center rounded-xl border border-[#DCE4E2] bg-white text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]"
                                        >
                                            <ChevronRight
                                                aria-hidden="true"
                                                className="size-4"
                                            />
                                        </Link>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}

                    {clients.lastPage > 1 && (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6ECEB] px-4 py-3.5 sm:px-5 dark:border-[#233230]">
                            <p className="text-xs text-[#4E6360] tabular-nums dark:text-[#97ACA8]">
                                Showing {clients.from ?? 0}–{clients.to ?? 0} of{' '}
                                {clients.total}
                            </p>

                            <div className="flex items-center gap-2">
                                {clients.prevPageUrl ? (
                                    <Link
                                        href={clients.prevPageUrl}
                                        preserveScroll
                                        className="inline-flex min-h-10 touch-manipulation items-center rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]"
                                    >
                                        Previous
                                    </Link>
                                ) : (
                                    <span className="inline-flex min-h-10 items-center rounded-xl border border-[#E6ECEB] px-3.5 py-1.5 text-xs text-[#97ACA8] dark:border-[#233230]">
                                        Previous
                                    </span>
                                )}

                                {clients.nextPageUrl ? (
                                    <Link
                                        href={clients.nextPageUrl}
                                        preserveScroll
                                        className="inline-flex min-h-10 touch-manipulation items-center rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-1.5 text-xs font-medium text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]"
                                    >
                                        Next
                                    </Link>
                                ) : (
                                    <span className="inline-flex min-h-10 items-center rounded-xl border border-[#E6ECEB] px-3.5 py-1.5 text-xs text-[#97ACA8] dark:border-[#233230]">
                                        Next
                                    </span>
                                )}
                            </div>
                        </div>
                    )}
                </section>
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
                linkableClients={linkableClients}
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
                <DialogContent className="border-[#DCE4E2] bg-white sm:max-w-md dark:border-[#243331] dark:bg-[#131C1B]">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                            Archive {archiveTarget?.displayName}?
                        </DialogTitle>
                        <DialogDescription className="text-sm text-[#4E6360] dark:text-[#97ACA8]">
                            Their past {labels.serviceRecords.toLowerCase()} and
                            signed intake history remain preserved. Restore them
                            anytime before logging new visits.
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter className="gap-2 pt-2">
                        <button
                            type="button"
                            onClick={() => setArchiveTarget(null)}
                            disabled={isArchiving}
                            className="inline-flex min-h-11 touch-manipulation items-center justify-center rounded-xl border border-[#C5D3D0] bg-white px-4 py-2 text-sm font-medium text-[#10201E] hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={confirmArchive}
                            disabled={isArchiving}
                            className="inline-flex min-h-11 touch-manipulation items-center justify-center rounded-xl bg-[#B91C1C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#991B1B] focus-visible:ring-2 focus-visible:ring-[#B91C1C] focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-60"
                        >
                            {isArchiving
                                ? 'Archiving…'
                                : `Archive ${labels.client}`}
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </WorkspaceLayout>
    );
}
