import { Head, Link, setLayoutProps } from '@inertiajs/react';
import {
    ArrowLeft,
    ChevronDown,
    ChevronUp,
    Clock,
    Loader2,
    RotateCcw,
    ShieldBan,
    StopCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { index as adminIndex } from '@/actions/App/Http/Controllers/Admin/AdminOrganizationController';
import {
    campaignProgress as campaignProgressRoute,
    cancelCampaign,
    index as adminOutreachIndex,
    retryFailed as retryFailedRoute,
    showCampaign,
    storeSuppression,
} from '@/actions/App/Http/Controllers/Admin/AdminOutreachController';
import {
    campaignStatusBadgeClass,
    formatDateTime,
    formatDuration,
    recipientStatusBadgeClass,
    SKIP_REASON_LABELS,
    type OutreachProgressPayload,
    type OutreachRecipientItem,
} from '@/components/outreach/outreach-types';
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
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { postJson } from '@/lib/csrf-fetch';

type AdminOutreachShowProps = {
    initialProgress: OutreachProgressPayload;
};

type RecipientFilter = 'all' | 'sent' | 'pending' | 'failed' | 'skipped';

export default function AdminOutreachShowPage({
    initialProgress,
}: AdminOutreachShowProps) {
    const [progress, setProgress] =
        useState<OutreachProgressPayload>(initialProgress);
    const [statusFilter, setStatusFilter] = useState<RecipientFilter>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const [showCopy, setShowCopy] = useState(false);
    const [cancelOpen, setCancelOpen] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [retrying, setRetrying] = useState(false);
    const [suppressingId, setSuppressingId] = useState<string | null>(null);

    const { campaign, recipients } = progress;
    const isActive =
        campaign.status === 'queued' || campaign.status === 'sending';

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Super Admin',
                    href: adminIndex(),
                },
                {
                    title: 'Outreach',
                    href: adminOutreachIndex(),
                },
                {
                    title: campaign.name,
                    href: showCampaign(campaign.id),
                },
            ],
        });
    }, [campaign.id, campaign.name]);

    const fetchProgress = useCallback(async () => {
        try {
            const response = await fetch(
                campaignProgressRoute.url(campaign.id),
                {
                    headers: {
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    credentials: 'same-origin',
                },
            );
            if (!response.ok) {
                return;
            }
            const data = (await response.json()) as OutreachProgressPayload;
            setProgress(data);
        } catch {
            // Silent retry on next poll tick
        }
    }, [campaign.id]);

    useEffect(() => {
        if (!isActive) {
            return;
        }
        const timer = window.setInterval(() => {
            void fetchProgress();
        }, 2500);

        return () => {
            window.clearInterval(timer);
        };
    }, [fetchProgress, isActive]);

    const filteredRecipients = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();

        return recipients.filter((row) => {
            if (statusFilter === 'pending') {
                if (row.status !== 'pending' && row.status !== 'queued') {
                    return false;
                }
            } else if (statusFilter !== 'all' && row.status !== statusFilter) {
                return false;
            }

            if (!q) {
                return true;
            }

            return (
                row.email.toLowerCase().includes(q) ||
                (row.business_name ?? '').toLowerCase().includes(q) ||
                (row.city ?? '').toLowerCase().includes(q)
            );
        });
    }, [recipients, searchQuery, statusFilter]);

    async function handleCancel() {
        setCancelling(true);
        const result = await postJson<OutreachProgressPayload>(
            cancelCampaign.url(campaign.id),
            {},
        );
        setCancelling(false);
        setCancelOpen(false);
        if (!result.ok || !result.data) {
            toast.error(result.message ?? 'Could not cancel campaign.');
            return;
        }
        setProgress(result.data);
        toast.success('Remaining queued emails have been cancelled.');
    }

    async function handleRetryFailed() {
        setRetrying(true);
        const result = await postJson<OutreachProgressPayload>(
            retryFailedRoute.url(campaign.id),
            {},
        );
        setRetrying(false);
        if (!result.ok || !result.data) {
            toast.error(result.message ?? 'Could not retry failed recipients.');
            return;
        }
        setProgress(result.data);
        toast.success('Failed recipients have been re-queued.');
    }

    async function handleSuppress(recipient: OutreachRecipientItem) {
        setSuppressingId(recipient.id);
        const result = await postJson<{ message: string }>(
            storeSuppression.url(),
            {
                email: recipient.email,
                reason: 'manual',
                notes: `Suppressed from campaign: ${campaign.name}`,
            },
        );
        setSuppressingId(null);
        if (!result.ok) {
            toast.error(result.message ?? 'Could not suppress email.');
            return;
        }
        setProgress((prev) => ({
            ...prev,
            recipients: prev.recipients.map((row) =>
                row.email === recipient.email
                    ? { ...row, is_suppressed: true }
                    : row,
            ),
        }));
        toast.success(result.data?.message ?? 'Email suppressed.');
    }

    return (
        <>
            <Head title={`${campaign.name} — Outreach`} />

            <div className="space-y-6 p-4 md:p-6">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="space-y-1.5">
                        <Link
                            href={adminOutreachIndex()}
                            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
                        >
                            <ArrowLeft className="size-3.5" />
                            Back to Outreach
                        </Link>
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h1 className="text-2xl font-semibold tracking-tight">
                                {campaign.name}
                            </h1>
                            <Badge
                                variant="outline"
                                className={`gap-1.5 capitalize ${campaignStatusBadgeClass(campaign.status)}`}
                            >
                                {isActive && (
                                    <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
                                )}
                                {campaign.status}
                            </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            From{' '}
                            <span className="font-medium text-foreground">
                                {campaign.sender.label}
                            </span>{' '}
                            ({campaign.sender.from_email}) · Pacing every{' '}
                            <span className="tabular-nums">
                                {campaign.delay_seconds}s
                            </span>{' '}
                            · Started {formatDateTime(campaign.started_at)}
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {campaign.failed_count > 0 &&
                            campaign.status !== 'sending' && (
                                <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={retrying}
                                    onClick={() => void handleRetryFailed()}
                                >
                                    {retrying ? (
                                        <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                                    ) : (
                                        <RotateCcw className="mr-1.5 size-3.5" />
                                    )}
                                    Retry Failed ({campaign.failed_count})
                                </Button>
                            )}
                        {isActive && (
                            <Button
                                size="sm"
                                variant="destructive"
                                onClick={() => setCancelOpen(true)}
                            >
                                <StopCircle className="mr-1.5 size-3.5" />
                                Cancel Remaining
                            </Button>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <Card className="border-border/80">
                        <CardContent className="p-4">
                            <p className="text-xs text-muted-foreground">
                                Total
                            </p>
                            <p className="mt-1 text-2xl font-semibold tabular-nums">
                                {campaign.total_count}
                            </p>
                        </CardContent>
                    </Card>
                    <Card className="border-emerald-500/25 bg-emerald-500/[0.04]">
                        <CardContent className="p-4">
                            <p className="text-xs text-emerald-700 dark:text-emerald-300">
                                Sent
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">
                                {campaign.sent_count}
                            </p>
                        </CardContent>
                    </Card>
                    <Card className="border-border/80">
                        <CardContent className="p-4">
                            <p className="text-xs text-muted-foreground">
                                Queued / Pending
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-sky-600 tabular-nums dark:text-sky-400">
                                {campaign.pending_count}
                            </p>
                        </CardContent>
                    </Card>
                    <Card className="border-border/80">
                        <CardContent className="p-4">
                            <p className="text-xs text-muted-foreground">
                                Failed
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-red-600 tabular-nums dark:text-red-400">
                                {campaign.failed_count}
                            </p>
                        </CardContent>
                    </Card>
                    <Card className="col-span-2 border-border/80 sm:col-span-1">
                        <CardContent className="p-4">
                            <p className="text-xs text-muted-foreground">
                                Skipped
                            </p>
                            <p className="mt-1 text-2xl font-semibold text-amber-600 tabular-nums dark:text-amber-400">
                                {campaign.skipped_count}
                            </p>
                        </CardContent>
                    </Card>
                </div>

                <Card className="border-border/80">
                    <CardContent className="space-y-3 p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-sm font-medium tabular-nums">
                                <span>{campaign.percent}% complete</span>
                                <span className="text-muted-foreground">
                                    ({campaign.processed_count} /{' '}
                                    {campaign.total_count} processed)
                                </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                                <Clock className="size-3.5" />
                                {isActive ? (
                                    <span>
                                        ETA ~
                                        {formatDuration(campaign.eta_seconds)} ·
                                        Auto-updating every 2.5s
                                    </span>
                                ) : (
                                    <span>
                                        Finished{' '}
                                        {formatDateTime(campaign.completed_at)}
                                    </span>
                                )}
                            </div>
                        </div>
                        <Progress
                            value={campaign.percent}
                            className="h-3 bg-muted [&>[data-slot=progress-indicator]]:bg-emerald-500 [&>[data-slot=progress-indicator]]:duration-500"
                        />
                    </CardContent>
                </Card>

                <Card className="border-border/80">
                    <CardHeader
                        className="cursor-pointer py-4"
                        onClick={() => setShowCopy((prev) => !prev)}
                    >
                        <div className="flex items-center justify-between gap-2">
                            <div>
                                <CardTitle className="text-sm font-semibold">
                                    Campaign Message Copy
                                </CardTitle>
                                <CardDescription className="text-xs">
                                    Subject: {campaign.subject}
                                </CardDescription>
                            </div>
                            {showCopy ? (
                                <ChevronUp className="size-4 text-muted-foreground" />
                            ) : (
                                <ChevronDown className="size-4 text-muted-foreground" />
                            )}
                        </div>
                    </CardHeader>
                    {showCopy && (
                        <CardContent className="space-y-3 border-t border-dashed border-border/70 pt-4">
                            {campaign.cta_label && (
                                <Badge
                                    variant="outline"
                                    className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                >
                                    CTA Button: {campaign.cta_label}
                                </Badge>
                            )}
                            <div className="rounded-lg border border-slate-200 bg-white p-4 text-[13.5px] leading-relaxed whitespace-pre-wrap text-slate-800">
                                {campaign.body_text}
                            </div>
                        </CardContent>
                    )}
                </Card>

                <Card className="border-border/80">
                    <CardHeader className="border-b border-dashed border-border/70 pb-4">
                        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                            <Tabs
                                value={statusFilter}
                                onValueChange={(value) =>
                                    setStatusFilter(value as RecipientFilter)
                                }
                            >
                                <TabsList>
                                    <TabsTrigger
                                        value="all"
                                        className="text-xs"
                                    >
                                        All ({recipients.length})
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="sent"
                                        className="text-xs"
                                    >
                                        Sent ({campaign.sent_count})
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="pending"
                                        className="text-xs"
                                    >
                                        Pending ({campaign.pending_count})
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="failed"
                                        className="text-xs"
                                    >
                                        Failed ({campaign.failed_count})
                                    </TabsTrigger>
                                    <TabsTrigger
                                        value="skipped"
                                        className="text-xs"
                                    >
                                        Skipped ({campaign.skipped_count})
                                    </TabsTrigger>
                                </TabsList>
                            </Tabs>
                            <Input
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="Search email, business, or city..."
                                className="h-9 w-full md:w-64"
                            />
                        </div>
                    </CardHeader>

                    <CardContent className="p-0">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm">
                                <thead className="border-b border-dashed border-border/70 bg-muted/25 text-xs text-muted-foreground">
                                    <tr>
                                        <th className="px-4 py-3 font-medium">
                                            Recipient
                                        </th>
                                        <th className="px-4 py-3 font-medium">
                                            Status
                                        </th>
                                        <th className="px-4 py-3 font-medium">
                                            Details / Error
                                        </th>
                                        <th className="px-4 py-3 font-medium">
                                            Sent At
                                        </th>
                                        <th className="px-4 py-3 text-right font-medium">
                                            Actions
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-dashed divide-border/70">
                                    {filteredRecipients.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={5}
                                                className="px-4 py-10 text-center text-xs text-muted-foreground"
                                            >
                                                No recipients match this filter.
                                            </td>
                                        </tr>
                                    ) : (
                                        filteredRecipients.map((row) => (
                                            <tr
                                                key={row.id}
                                                className="transition-colors hover:bg-muted/35"
                                            >
                                                <td className="px-4 py-3">
                                                    <p className="font-mono text-xs font-medium text-foreground">
                                                        {row.email}
                                                    </p>
                                                    {(row.business_name ||
                                                        row.city) && (
                                                        <p className="text-xs text-muted-foreground">
                                                            {[
                                                                row.business_name,
                                                                row.city,
                                                            ]
                                                                .filter(Boolean)
                                                                .join(' · ')}
                                                        </p>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <Badge
                                                        variant="outline"
                                                        className={`capitalize ${recipientStatusBadgeClass(row.status)}`}
                                                    >
                                                        {row.status}
                                                    </Badge>
                                                </td>
                                                <td className="max-w-xs px-4 py-3 text-xs text-muted-foreground">
                                                    {row.error_message ? (
                                                        <span className="text-red-600 dark:text-red-400">
                                                            {row.error_message}
                                                        </span>
                                                    ) : row.skip_reason ? (
                                                        (SKIP_REASON_LABELS[
                                                            row.skip_reason
                                                        ] ?? row.skip_reason)
                                                    ) : (
                                                        '—'
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">
                                                    {formatDateTime(
                                                        row.sent_at,
                                                    )}
                                                </td>
                                                <td className="px-4 py-3 text-right">
                                                    {row.is_suppressed ? (
                                                        <Badge
                                                            variant="outline"
                                                            className="border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-300"
                                                        >
                                                            Suppressed
                                                        </Badge>
                                                    ) : (
                                                        <Button
                                                            size="sm"
                                                            variant="ghost"
                                                            className="h-7 text-xs text-muted-foreground hover:text-amber-600"
                                                            disabled={
                                                                suppressingId ===
                                                                row.id
                                                            }
                                                            onClick={() =>
                                                                void handleSuppress(
                                                                    row,
                                                                )
                                                            }
                                                        >
                                                            <ShieldBan className="mr-1 size-3.5" />
                                                            Suppress
                                                        </Button>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Cancel remaining queued emails?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            Already-sent emails are unaffected. The{' '}
                            {campaign.pending_count} remaining queued
                            recipient(s) will be marked as skipped (cancelled).
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={cancelling}>
                            Keep Sending
                        </AlertDialogCancel>
                        <AlertDialogAction
                            disabled={cancelling}
                            onClick={(event) => {
                                event.preventDefault();
                                void handleCancel();
                            }}
                            className="bg-destructive text-white hover:bg-destructive/90"
                        >
                            {cancelling && (
                                <Loader2 className="mr-2 size-4 animate-spin" />
                            )}
                            Cancel Remaining
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
