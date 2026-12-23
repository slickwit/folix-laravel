import { router, useForm } from '@inertiajs/react';
import { Link } from '@inertiajs/react';
import { CalendarClock, Check, Loader2, Phone } from 'lucide-react';
import { useState } from 'react';
import { index as followUpsIndex } from '@/actions/App/Http/Controllers/Workspace/FollowUpController';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/Components/ui/card';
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
import { show as showClient } from '@/routes/workspace/clients';
import {
    complete as completeFollowUp,
    reschedule as rescheduleFollowUp,
} from '@/routes/workspace/service-records/follow-up';
import type { FollowUpBucket, FollowUpItem } from '@/types';

const BUCKET_META: Record<
    FollowUpBucket,
    { label: string; variant: 'danger' | 'warning' | 'info' }
> = {
    overdue: { label: 'Overdue', variant: 'danger' },
    due_today: { label: 'Due Today', variant: 'warning' },
    upcoming: { label: 'Upcoming', variant: 'info' },
};

export function FollowUpQueueCard({
    followUps,
    clientLabel,
}: {
    followUps: FollowUpItem[];
    clientLabel: string;
}) {
    const [completingItem, setCompletingItem] = useState<FollowUpItem | null>(
        null,
    );
    const [completingPending, setCompletingPending] = useState(false);
    const [reschedulingItem, setReschedulingItem] =
        useState<FollowUpItem | null>(null);

    const { data, setData, patch, processing, errors, reset, clearErrors } =
        useForm({
            next_follow_up_at: '',
            follow_up_note: '',
        });

    const openReschedule = (item: FollowUpItem) => {
        clearErrors();
        setData({
            next_follow_up_at: item.nextFollowUpAt,
            follow_up_note: item.followUpNote ?? '',
        });
        setReschedulingItem(item);
    };

    const handleMarkDoneConfirm = () => {
        if (!completingItem) {
            return;
        }

        setCompletingPending(true);
        router.post(
            completeFollowUp.url(completingItem.id),
            {},
            {
                preserveScroll: true,
                onSuccess: () => setCompletingItem(null),
                onFinish: () => setCompletingPending(false),
            },
        );
    };

    const handleRescheduleSubmit = (
        event: React.FormEvent<HTMLFormElement>,
    ) => {
        event.preventDefault();

        if (!reschedulingItem) {
            return;
        }

        patch(rescheduleFollowUp.url(reschedulingItem.id), {
            preserveScroll: true,
            onSuccess: () => {
                setReschedulingItem(null);
                reset();
            },
        });
    };

    return (
        <>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-3">
                    <div>
                        <CardTitle>Upcoming Follow-Ups</CardTitle>
                        <CardDescription>
                            Overdue, due today, or scheduled in the next 14 days
                        </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                        <Badge variant="outline" className="tabular-nums">
                            {followUps.length} open
                        </Badge>
                        <Button asChild variant="ghost" size="sm">
                            <Link href={followUpsIndex()} prefetch>
                                View all
                            </Link>
                        </Button>
                    </div>
                </CardHeader>

                <CardContent>
                    {followUps.length === 0 ? (
                        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                            No pending follow-ups for the next 14 days.
                        </p>
                    ) : (
                        <ul className="divide-y divide-border">
                            {followUps.map((item) => {
                                const bucket = BUCKET_META[item.bucket];

                                return (
                                    <li
                                        key={item.id}
                                        className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Badge
                                                    variant={bucket.variant}
                                                >
                                                    {bucket.label}
                                                </Badge>
                                                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                                    Due {item.nextFollowUpAt}
                                                </span>
                                            </div>

                                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                                                <Link
                                                    href={showClient.url(
                                                        item.clientId,
                                                    )}
                                                    className="truncate text-sm font-medium text-foreground underline-offset-4 hover:underline"
                                                >
                                                    {item.clientName}
                                                </Link>
                                                {item.clientPhone && (
                                                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                                        <Phone
                                                            aria-hidden="true"
                                                            className="size-3"
                                                        />
                                                        {item.clientPhone}
                                                    </span>
                                                )}
                                            </div>

                                            <p className="mt-0.5 text-xs text-muted-foreground">
                                                {item.title} ({item.occurredAtLocal})
                                                {item.followUpNote
                                                    ? ` — ${item.followUpNote}`
                                                    : ''}
                                            </p>
                                        </div>

                                        <div className="flex shrink-0 items-center gap-1.5">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="default"
                                                onClick={() =>
                                                    setCompletingItem(item)
                                                }
                                            >
                                                <Check aria-hidden="true" />
                                                <span>Mark Done</span>
                                            </Button>

                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() =>
                                                    openReschedule(item)
                                                }
                                            >
                                                <CalendarClock aria-hidden="true" />
                                                <span>Reschedule</span>
                                            </Button>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </CardContent>
            </Card>

            <Dialog
                open={reschedulingItem !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setReschedulingItem(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Reschedule Follow-Up</DialogTitle>
                        <DialogDescription>
                            Update the next follow-up date for{' '}
                            {reschedulingItem?.clientName ?? clientLabel}.
                        </DialogDescription>
                    </DialogHeader>

                    <form
                        onSubmit={handleRescheduleSubmit}
                        className="flex flex-col gap-4"
                    >
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="reschedule-date">
                                Next follow-up date
                            </Label>
                            <Input
                                id="reschedule-date"
                                type="date"
                                required
                                value={data.next_follow_up_at}
                                onChange={(event) =>
                                    setData(
                                        'next_follow_up_at',
                                        event.target.value,
                                    )
                                }
                            />
                            {errors.next_follow_up_at && (
                                <p className="text-xs text-destructive">
                                    {errors.next_follow_up_at}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="reschedule-note">
                                Follow-up note (optional)
                            </Label>
                            <Input
                                id="reschedule-note"
                                type="text"
                                maxLength={500}
                                placeholder="e.g. Check suture healing or crown fitting"
                                value={data.follow_up_note}
                                onChange={(event) =>
                                    setData(
                                        'follow_up_note',
                                        event.target.value,
                                    )
                                }
                            />
                            {errors.follow_up_note && (
                                <p className="text-xs text-destructive">
                                    {errors.follow_up_note}
                                </p>
                            )}
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setReschedulingItem(null)}
                                disabled={processing}
                            >
                                Cancel
                            </Button>
                            <Button type="submit" disabled={processing}>
                                {processing && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>Save Date</span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <Dialog
                open={completingItem !== null}
                onOpenChange={(open) => {
                    if (!open && !completingPending) {
                        setCompletingItem(null);
                    }
                }}
            >
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Mark Follow-Up Done</DialogTitle>
                        <DialogDescription>
                            {completingItem
                                ? `Mark the follow-up for ${completingItem.clientName} (${completingItem.title}, due ${completingItem.nextFollowUpAt}) as completed?`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setCompletingItem(null)}
                            disabled={completingPending}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            onClick={handleMarkDoneConfirm}
                            disabled={completingPending}
                        >
                            {completingPending && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            <span>Confirm Done</span>
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}
