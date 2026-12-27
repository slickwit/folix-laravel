import { Bell, CalendarClock, Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    WorkspaceRecordSheet,
    type WorkspaceRecordSheetTab,
} from '@/components/workspace/workspace-record-sheet';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';

export type FollowUpDetailItem = {
    id: string;
    clientId: string;
    clientName: string;
    clientPhone: string | null;
    clientEmail?: string | null;
    title: string;
    summary: string | null;
    occurredAtLocal: string;
    nextFollowUpAt: string;
    followUpNote: string | null;
    followUpCompletedAt: string | null;
    followUpCompletedAtLocal: string | null;
    lastFollowUpRemindedAt?: string | null;
    lastFollowUpRemindedAtLocal?: string | null;
    bucket: 'overdue' | 'due_today' | 'upcoming' | 'completed';
};

export type FollowUpDetailSheetProps<T extends FollowUpDetailItem> = {
    item: T | null;
    open: boolean;
    initialTab?: WorkspaceRecordSheetTab;
    onOpenChange: (open: boolean) => void;
    onReopen?: () => void;
    onMarkDone: (item: T) => void;
    onRemind: (item: T) => void;
    onReschedule: (item: T) => void;
};

const BUCKET_META: Record<
    FollowUpDetailItem['bucket'],
    { label: string; variant: 'danger' | 'warning' | 'info' | 'success' }
> = {
    overdue: { label: 'Overdue', variant: 'danger' },
    due_today: { label: 'Due Today', variant: 'warning' },
    upcoming: { label: 'Upcoming', variant: 'info' },
    completed: { label: 'Completed', variant: 'success' },
};

export function FollowUpDetailSheet<T extends FollowUpDetailItem>({
    item,
    open,
    initialTab = 'details',
    onOpenChange,
    onReopen,
    onMarkDone,
    onRemind,
    onReschedule,
}: FollowUpDetailSheetProps<T>) {
    const { labels } = useWorkspaceOrganization();
    const bucket = item ? BUCKET_META[item.bucket] : null;
    const isCompleted = item?.bucket === 'completed';

    const closeThen = (fn: (entry: T) => void) => {
        if (!item) {
            return;
        }
        onOpenChange(false);
        fn(item);
    };

    const detailsContent = item ? (
        <section className="space-y-3 rounded-xl border border-border/80 bg-card p-4 text-xs">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                <CalendarClock aria-hidden="true" className="size-3.5" />
                <span>Follow-Up Details</span>
            </h3>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                    <dt className="text-muted-foreground">Due Date</dt>
                    <dd className="mt-0.5 font-semibold text-foreground tabular-nums">
                        {item.nextFollowUpAt}
                    </dd>
                </div>
                <div>
                    <dt className="text-muted-foreground">
                        Original {labels.serviceRecord} Date
                    </dt>
                    <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                        {item.occurredAtLocal}
                    </dd>
                </div>
                {item.lastFollowUpRemindedAtLocal && (
                    <div>
                        <dt className="text-muted-foreground">Last Reminded</dt>
                        <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                            {item.lastFollowUpRemindedAtLocal}
                        </dd>
                    </div>
                )}
                {item.followUpCompletedAtLocal && (
                    <div>
                        <dt className="text-muted-foreground">Completed</dt>
                        <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                            {item.followUpCompletedAtLocal}
                        </dd>
                    </div>
                )}
            </dl>

            <div className="border-t border-dashed border-border/70 pt-3">
                <p className="text-[11px] font-medium text-muted-foreground">
                    Follow-Up Note
                </p>
                <p className="mt-1 rounded-lg border border-border/70 bg-muted/20 p-2.5 whitespace-pre-wrap text-foreground">
                    {item.followUpNote ?? 'No note provided.'}
                </p>
            </div>

            {item.summary && (
                <div>
                    <p className="text-[11px] font-medium text-muted-foreground">
                        Original Visit Summary
                    </p>
                    <p className="mt-0.5 text-sm text-foreground">
                        {item.summary}
                    </p>
                </div>
            )}
        </section>
    ) : null;

    const detailsFooter =
        item && !isCompleted ? (
            <div className="flex w-full flex-wrap items-center gap-2">
                <Button
                    type="button"
                    size="sm"
                    onClick={() => closeThen(onMarkDone)}
                >
                    <Check aria-hidden="true" />
                    <span>Mark Done</span>
                </Button>
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => closeThen(onRemind)}
                >
                    <Bell aria-hidden="true" />
                    <span>Send Reminder</span>
                </Button>
                <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => closeThen(onReschedule)}
                >
                    <CalendarClock aria-hidden="true" />
                    <span>Reschedule</span>
                </Button>
            </div>
        ) : null;

    return (
        <WorkspaceRecordSheet
            open={open && item !== null}
            onOpenChange={onOpenChange}
            recordKey={item?.id ?? null}
            initialTab={initialTab}
            title={item?.title ?? 'Follow-Up'}
            badges={
                bucket ? (
                    <Badge variant={bucket.variant}>{bucket.label}</Badge>
                ) : null
            }
            subtitle={
                item ? (
                    <>
                        <span className="font-medium text-foreground">
                            {item.clientName}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">
                            Due {item.nextFollowUpAt}
                        </span>
                    </>
                ) : null
            }
            detailsTabLabel="Follow-Up"
            detailsContent={detailsContent}
            detailsFooter={detailsFooter}
            clientId={item?.clientId ?? null}
            onReopenSheet={onReopen}
        />
    );
}
