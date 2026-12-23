import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import {
    Check,
    ClipboardCheck,
    Copy,
    Link2,
    Printer,
    QrCode,
    Search,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { index as checkInsIndex } from '@/actions/App/Http/Controllers/Workspace/CheckInController';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { index as intakeFormsIndex } from '@/actions/App/Http/Controllers/Workspace/IntakeFormController';
import { show as printIntakeSubmission } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionPrintController';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ClientFormDialog } from '@/components/workspace/client-form-dialog';
import { EmptyState } from '@/components/workspace/empty-state';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { IntakeQrDialog } from '@/components/workspace/intake-qr-dialog';
import { IntakeSubmissionDrawer } from '@/components/workspace/intake-submission-drawer';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { cn } from '@/lib/utils';
import type { IntakeSubmissionItem } from '@/types';

type CheckInsIndexProps = {
    filters: {
        status: 'all' | 'unlinked' | 'linked';
        search: string;
        date_from: string;
        date_to: string;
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
}: CheckInsIndexProps) {
    const { labels, permissions } = useWorkspaceOrganization();
    const [searchInput, setSearchInput] = useState(filters.search);
    const [dateFromInput, setDateFromInput] = useState(filters.date_from);
    const [dateToInput, setDateToInput] = useState(filters.date_to);
    const [copiedLink, setCopiedLink] = useState(false);
    const [qrOpen, setQrOpen] = useState(false);
    const [activeSubmission, setActiveSubmission] =
        useState<IntakeSubmissionItem | null>(inspectedSubmission);
    const [prefillSubmission, setPrefillSubmission] =
        useState<IntakeSubmissionItem | null>(null);
    const [createClientOpen, setCreateClientOpen] = useState(false);

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Check-Ins',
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
        const merged: Record<string, string> = {};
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

        return merged;
    };

    const applyFilters = (event?: React.FormEvent<HTMLFormElement>) => {
        event?.preventDefault();
        router.get(checkInsIndex.url({ query: buildQuery() }), {}, {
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
            checkInsIndex.url({
                query: filters.status !== 'all' ? { status: filters.status } : {},
            }),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };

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

    const hasActiveSearchOrDates =
        filters.search !== '' ||
        filters.date_from !== '' ||
        filters.date_to !== '';

    return (
        <>
            <Head title="Check-Ins" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            Check-Ins
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Review signed intake submissions, link waiting-room
                            check-ins to {labels.clients.toLowerCase()}, and
                            print consent copies ({timezone}).
                        </p>
                    </div>

                    {publicIntakeUrl && (
                        <div className="flex flex-wrap items-center gap-2">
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
                                <Label htmlFor="check-ins-search">Search</Label>
                                <div className="relative">
                                    <Search
                                        aria-hidden="true"
                                        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                    />
                                    <Input
                                        id="check-ins-search"
                                        type="search"
                                        placeholder={`Search by ${labels.client.toLowerCase()} name or phone…`}
                                        value={searchInput}
                                        onChange={(event) =>
                                            setSearchInput(event.target.value)
                                        }
                                        className="pl-9"
                                    />
                                </div>
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="check-ins-date-from">
                                    From
                                </Label>
                                <Input
                                    id="check-ins-date-from"
                                    type="date"
                                    value={dateFromInput}
                                    onChange={(event) =>
                                        setDateFromInput(event.target.value)
                                    }
                                />
                            </div>

                            <div className="flex flex-col gap-1.5">
                                <Label htmlFor="check-ins-date-to">To</Label>
                                <Input
                                    id="check-ins-date-to"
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
                        {submissions.data.length === 0 ? (
                            <EmptyState
                                icon={ClipboardCheck}
                                title="No check-ins yet"
                                description="Share your public intake link or QR code so respondents can check in from their phone or waiting-room tablet."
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
                                            <th className="px-4 py-3">
                                                Submitted
                                            </th>
                                            <th className="px-4 py-3">
                                                Respondent
                                            </th>
                                            <th className="px-4 py-3">
                                                Form &amp; Version
                                            </th>
                                            <th className="px-4 py-3">
                                                Status
                                            </th>
                                            <th className="px-4 py-3 text-right">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-dashed divide-border/80">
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
                                                    className="align-middle"
                                                >
                                                    <td className="px-4 py-3 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                                                        <FormattedTimestamp
                                                            iso={
                                                                submission.submittedAt
                                                            }
                                                        />
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        <p className="font-medium text-foreground">
                                                            {displayName}
                                                        </p>
                                                        {phone && (
                                                            <p className="text-xs text-muted-foreground tabular-nums">
                                                                {formatPhPhoneDisplay(
                                                                    phone,
                                                                )}
                                                            </p>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 whitespace-nowrap">
                                                        <div className="flex items-center gap-2">
                                                            <span className="text-foreground">
                                                                {
                                                                    submission.formName
                                                                }
                                                            </span>
                                                            {submission.versionNumber !==
                                                                null && (
                                                                <Badge
                                                                    variant="outline"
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
                                                                            setActiveSubmission(
                                                                                submission,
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
                                                                size="icon"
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
                    </CardContent>
                </Card>

                {submissions.total > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                        <span className="tabular-nums">
                            Showing {submissions.from ?? 0}–
                            {submissions.to ?? 0} of {submissions.total}{' '}
                            check-ins
                        </span>

                        <div className="flex items-center gap-2">
                            {submissions.prevPageUrl ? (
                                <Button asChild variant="outline" size="sm">
                                    <Link
                                        href={submissions.prevPageUrl}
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

                            {submissions.nextPageUrl ? (
                                <Button asChild variant="outline" size="sm">
                                    <Link
                                        href={submissions.nextPageUrl}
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
                    setCreateClientOpen(true);
                }}
            />

            <ClientFormDialog
                open={createClientOpen}
                onOpenChange={setCreateClientOpen}
                fromSubmission={prefillSubmission}
                stayOnCheckIns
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
