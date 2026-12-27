import {
    AlertTriangle,
    Check,
    ChevronLeft,
    ChevronRight,
    Copy,
    Loader2,
    Mail,
    MessageSquare,
    Phone,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { buildSmsHref } from '@/lib/sms-link';

export type BulkReminderItem = {
    id: string;
    clientName: string;
    clientEmail: string | null;
    clientPhone: string | null;
    subtitle: string;
    statusLabel: string;
    statusVariant?: 'danger' | 'warning' | 'info' | 'success' | 'secondary';
    eligible: boolean;
    bucketKey?: string;
    bucketLabel?: string;
    recentlyReminded?: boolean;
    lastRemindedLabel?: string | null;
    defaultSubject: string;
    defaultMessage: string;
};

type BulkClientReminderDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description?: string;
    items: BulkReminderItem[];
    skippedLabel: string;
    duplicateWindowLabel: string;
    batchEmailSubmitting?: boolean;
    onSendBatchEmails: (eligibleIds: string[]) => void;
    onMarkSingleSent: (
        item: BulkReminderItem,
        channel: 'sms' | 'copy',
        message: string,
    ) => Promise<void> | void;
};

export function BulkClientReminderDialog({
    open,
    onOpenChange,
    title,
    description,
    items,
    skippedLabel,
    duplicateWindowLabel,
    batchEmailSubmitting = false,
    onSendBatchEmails,
    onMarkSingleSent,
}: BulkClientReminderDialogProps) {
    const [tab, setTab] = useState<'email' | 'queue'>('email');
    const [queueIndex, setQueueIndex] = useState(0);
    const [completedIds, setCompletedIds] = useState<string[]>([]);
    const [draftMessage, setDraftMessage] = useState('');
    const [copied, setCopied] = useState(false);
    const [markingSent, setMarkingSent] = useState(false);
    const [lastChannel, setLastChannel] = useState<'sms' | 'copy'>('copy');

    const eligibleItems = useMemo(
        () => items.filter((item) => item.eligible),
        [items],
    );
    const skippedCount = items.length - eligibleItems.length;
    const emailReadyItems = useMemo(
        () =>
            eligibleItems.filter((item) =>
                Boolean(item.clientEmail && item.clientEmail.trim() !== ''),
            ),
        [eligibleItems],
    );
    const missingEmailCount = eligibleItems.length - emailReadyItems.length;
    const recentlyRemindedCount = useMemo(
        () => eligibleItems.filter((item) => item.recentlyReminded).length,
        [eligibleItems],
    );

    const mixedBucketSummary = useMemo(() => {
        const counts = new Map<string, { label: string; count: number }>();
        for (const item of eligibleItems) {
            if (!item.bucketKey || !item.bucketLabel) {
                continue;
            }
            const existing = counts.get(item.bucketKey);
            if (existing) {
                existing.count += 1;
            } else {
                counts.set(item.bucketKey, {
                    label: item.bucketLabel,
                    count: 1,
                });
            }
        }
        if (counts.size <= 1) {
            return null;
        }
        return Array.from(counts.values())
            .map((entry) => `${entry.count} ${entry.label}`)
            .join(' · ');
    }, [eligibleItems]);

    const currentQueueItem = eligibleItems[queueIndex] ?? null;

    useEffect(() => {
        if (!open) {
            return;
        }
        setTab('email');
        setQueueIndex(0);
        setCompletedIds([]);
        setCopied(false);
        setLastChannel('copy');
    }, [open]);

    useEffect(() => {
        if (!open || !currentQueueItem) {
            return;
        }
        setDraftMessage(currentQueueItem.defaultMessage);
        setCopied(false);
    }, [open, currentQueueItem]);

    const smsHref = currentQueueItem
        ? buildSmsHref(currentQueueItem.clientPhone, draftMessage)
        : null;
    const queueProgress =
        eligibleItems.length > 0
            ? Math.round((completedIds.length / eligibleItems.length) * 100)
            : 0;

    const handleCopy = async () => {
        if (!currentQueueItem) {
            return;
        }
        try {
            await navigator.clipboard.writeText(draftMessage.trim());
            setCopied(true);
            setLastChannel('copy');
            toast.success(`Message copied for ${currentQueueItem.clientName}.`);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            toast.error('Unable to copy message. Please copy it manually.');
        }
    };

    const handleOpenSms = () => {
        if (!smsHref) {
            return;
        }
        setLastChannel('sms');
        window.location.href = smsHref;
    };

    const handleAdvance = (nextIndex: number) => {
        if (nextIndex >= 0 && nextIndex < eligibleItems.length) {
            setQueueIndex(nextIndex);
        }
    };

    const handleMarkSentAndNext = async () => {
        if (!currentQueueItem || markingSent) {
            return;
        }
        setMarkingSent(true);
        try {
            await onMarkSingleSent(
                currentQueueItem,
                lastChannel,
                draftMessage.trim(),
            );
            const nextCompleted = completedIds.includes(currentQueueItem.id)
                ? completedIds
                : [...completedIds, currentQueueItem.id];
            setCompletedIds(nextCompleted);

            if (nextCompleted.length === eligibleItems.length) {
                toast.success('Finished step-through reminder queue.');
                return;
            }

            if (queueIndex < eligibleItems.length - 1) {
                setQueueIndex((prev) => prev + 1);
            } else {
                const firstUnloggedIndex = eligibleItems.findIndex(
                    (item) => !nextCompleted.includes(item.id),
                );
                const remaining = eligibleItems.length - nextCompleted.length;
                if (firstUnloggedIndex !== -1) {
                    setQueueIndex(firstUnloggedIndex);
                }
                toast.info(
                    `${remaining} ${remaining === 1 ? 'client' : 'clients'} still unlogged in queue.`,
                );
            }
        } finally {
            setMarkingSent(false);
        }
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-xl"
            >
                <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                    <SheetTitle>{title}</SheetTitle>
                    {description && (
                        <SheetDescription>{description}</SheetDescription>
                    )}
                </SheetHeader>

                <div className="min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto px-5 py-4">
                    {mixedBucketSummary && (
                        <Alert className="border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
                            <AlertTriangle
                                aria-hidden="true"
                                className="size-4 text-amber-600 dark:text-amber-400"
                            />
                            <AlertDescription>
                                Mixed selection ({mixedBucketSummary}). Each
                                email and queued message automatically uses the
                                right wording for its status.
                            </AlertDescription>
                        </Alert>
                    )}

                    {skippedCount > 0 && (
                        <Alert>
                            <AlertDescription>
                                {skippedCount}{' '}
                                {skippedCount === 1 ? 'record' : 'records'} will
                                be skipped automatically ({skippedLabel}).
                            </AlertDescription>
                        </Alert>
                    )}

                    {recentlyRemindedCount > 0 && (
                        <Alert className="border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
                            <AlertTriangle
                                aria-hidden="true"
                                className="size-4 text-amber-600 dark:text-amber-400"
                            />
                            <AlertDescription>
                                {recentlyRemindedCount}{' '}
                                {recentlyRemindedCount === 1
                                    ? 'client was'
                                    : 'clients were'}{' '}
                                already reminded within the last{' '}
                                {duplicateWindowLabel}. You can still send
                                again.
                            </AlertDescription>
                        </Alert>
                    )}

                    {eligibleItems.length === 0 ? (
                        <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                            None of the selected records are eligible for
                            reminders.
                        </div>
                    ) : (
                        <Tabs
                            value={tab}
                            onValueChange={(value) =>
                                setTab(value === 'queue' ? 'queue' : 'email')
                            }
                        >
                            <TabsList className="grid w-full grid-cols-2">
                                <TabsTrigger value="email" className="gap-1.5">
                                    <Mail
                                        aria-hidden="true"
                                        className="size-3.5"
                                    />
                                    <span>Send Emails (Batch)</span>
                                </TabsTrigger>
                                <TabsTrigger value="queue" className="gap-1.5">
                                    <MessageSquare
                                        aria-hidden="true"
                                        className="size-3.5"
                                    />
                                    <span>SMS &amp; Messenger</span>
                                </TabsTrigger>
                            </TabsList>

                            <TabsContent
                                value="email"
                                className="mt-4 space-y-4"
                            >
                                <div className="rounded-lg border bg-muted/30 p-3.5 text-sm">
                                    <p className="font-medium text-foreground">
                                        {emailReadyItems.length} ready ·{' '}
                                        {missingEmailCount} missing email
                                    </p>
                                    <p className="mt-1 text-xs text-muted-foreground">
                                        Emails are queued individually using
                                        each record&apos;s personalized template
                                        and client name.
                                    </p>
                                </div>

                                <div className="max-h-56 divide-y overflow-y-auto rounded-lg border">
                                    {eligibleItems.map((item) => {
                                        const hasEmail = Boolean(
                                            item.clientEmail &&
                                            item.clientEmail.trim() !== '',
                                        );
                                        return (
                                            <div
                                                key={item.id}
                                                className="flex items-start justify-between gap-3 p-3 text-sm"
                                            >
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="truncate font-medium text-foreground">
                                                            {item.clientName}
                                                        </span>
                                                        <Badge
                                                            variant={
                                                                item.statusVariant ??
                                                                'secondary'
                                                            }
                                                            className="text-[11px]"
                                                        >
                                                            {item.statusLabel}
                                                        </Badge>
                                                    </div>
                                                    <p className="truncate text-xs text-muted-foreground">
                                                        {item.subtitle}
                                                    </p>
                                                    {item.lastRemindedLabel && (
                                                        <p className="text-[11px] text-amber-600 dark:text-amber-400">
                                                            Last reminded:{' '}
                                                            {
                                                                item.lastRemindedLabel
                                                            }
                                                        </p>
                                                    )}
                                                </div>
                                                <div className="shrink-0 text-right text-xs">
                                                    {hasEmail ? (
                                                        <span className="text-muted-foreground">
                                                            {item.clientEmail}
                                                        </span>
                                                    ) : (
                                                        <Badge variant="outline">
                                                            No email
                                                        </Badge>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>

                                <SheetFooter className="mt-0 flex-col-reverse gap-2 p-0 pt-2 sm:flex-row sm:items-center sm:justify-end">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => onOpenChange(false)}
                                        disabled={batchEmailSubmitting}
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        type="button"
                                        disabled={
                                            emailReadyItems.length === 0 ||
                                            batchEmailSubmitting
                                        }
                                        onClick={() =>
                                            onSendBatchEmails(
                                                emailReadyItems.map(
                                                    (item) => item.id,
                                                ),
                                            )
                                        }
                                    >
                                        {batchEmailSubmitting && (
                                            <Loader2
                                                aria-hidden="true"
                                                className="animate-spin"
                                            />
                                        )}
                                        <span>
                                            Queue {emailReadyItems.length}{' '}
                                            {emailReadyItems.length === 1
                                                ? 'Email'
                                                : 'Emails'}
                                        </span>
                                    </Button>
                                </SheetFooter>
                            </TabsContent>

                            <TabsContent
                                value="queue"
                                className="mt-4 space-y-4"
                            >
                                {currentQueueItem && (
                                    <>
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                                <span>
                                                    {queueIndex + 1} of{' '}
                                                    {eligibleItems.length}
                                                </span>
                                                <span>
                                                    {completedIds.length} of{' '}
                                                    {eligibleItems.length}{' '}
                                                    logged
                                                    {completedIds.length > 0 &&
                                                    completedIds.length <
                                                        eligibleItems.length
                                                        ? ` · ${eligibleItems.length - completedIds.length} remaining`
                                                        : ''}
                                                </span>
                                            </div>
                                            <Progress
                                                value={queueProgress}
                                                className="h-2 w-full"
                                            />
                                        </div>

                                        <div className="rounded-lg border bg-muted/20 p-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <p className="font-medium text-foreground">
                                                            {
                                                                currentQueueItem.clientName
                                                            }
                                                        </p>
                                                        <Badge
                                                            variant={
                                                                currentQueueItem.statusVariant ??
                                                                'secondary'
                                                            }
                                                            className="text-[11px]"
                                                        >
                                                            {
                                                                currentQueueItem.statusLabel
                                                            }
                                                        </Badge>
                                                        {completedIds.includes(
                                                            currentQueueItem.id,
                                                        ) && (
                                                            <Badge
                                                                variant="success"
                                                                className="text-[11px]"
                                                            >
                                                                Logged
                                                            </Badge>
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-muted-foreground">
                                                        {
                                                            currentQueueItem.subtitle
                                                        }
                                                    </p>
                                                </div>
                                                <div className="text-xs text-muted-foreground">
                                                    {currentQueueItem.clientPhone
                                                        ? formatPhPhoneDisplay(
                                                              currentQueueItem.clientPhone,
                                                          )
                                                        : 'No phone on file'}
                                                </div>
                                            </div>
                                        </div>

                                        <Textarea
                                            rows={7}
                                            value={draftMessage}
                                            onChange={(e) =>
                                                setDraftMessage(e.target.value)
                                            }
                                            className="leading-relaxed"
                                        />

                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={handleOpenSms}
                                                    disabled={!smsHref}
                                                >
                                                    <Phone aria-hidden="true" />
                                                    <span>Open SMS</span>
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={handleCopy}
                                                >
                                                    {copied ? (
                                                        <Check aria-hidden="true" />
                                                    ) : (
                                                        <Copy aria-hidden="true" />
                                                    )}
                                                    <span>
                                                        {copied
                                                            ? 'Copied!'
                                                            : 'Copy Message'}
                                                    </span>
                                                </Button>
                                            </div>

                                            <div className="flex items-center gap-1.5">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="size-8"
                                                    aria-label="Previous client"
                                                    disabled={queueIndex === 0}
                                                    onClick={() =>
                                                        handleAdvance(
                                                            queueIndex - 1,
                                                        )
                                                    }
                                                >
                                                    <ChevronLeft aria-hidden="true" />
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="size-8"
                                                    aria-label="Next client"
                                                    disabled={
                                                        queueIndex >=
                                                        eligibleItems.length - 1
                                                    }
                                                    onClick={() =>
                                                        handleAdvance(
                                                            queueIndex + 1,
                                                        )
                                                    }
                                                >
                                                    <ChevronRight aria-hidden="true" />
                                                </Button>
                                            </div>
                                        </div>

                                        <SheetFooter className="mt-0 flex-col-reverse gap-2 p-0 pt-2 sm:flex-row sm:items-center sm:justify-end">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                onClick={() =>
                                                    onOpenChange(false)
                                                }
                                            >
                                                Done
                                            </Button>
                                            <Button
                                                type="button"
                                                disabled={markingSent}
                                                onClick={handleMarkSentAndNext}
                                            >
                                                {markingSent && (
                                                    <Loader2
                                                        aria-hidden="true"
                                                        className="animate-spin"
                                                    />
                                                )}
                                                <span>
                                                    {queueIndex <
                                                    eligibleItems.length - 1
                                                        ? 'Mark Sent & Next'
                                                        : 'Mark Sent'}
                                                </span>
                                            </Button>
                                        </SheetFooter>
                                    </>
                                )}
                            </TabsContent>
                        </Tabs>
                    )}
                </div>
            </SheetContent>
        </Sheet>
    );
}
