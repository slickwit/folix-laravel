import { Link } from '@inertiajs/react';
import {
    ArrowRight,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Circle,
    QrCode,
    Share2,
} from 'lucide-react';
import { useState } from 'react';
import type { OnlineBookingSetupChecklist } from '@/components/online-booking/online-booking-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

type BookingSetupChecklistProps = {
    organizationId: string;
    checklist: OnlineBookingSetupChecklist;
    shareVisited: boolean;
    forceExpanded?: boolean;
    onJumpToStep: (tab: 'settings' | 'share', sectionId: string | null) => void;
    onMarkShared: () => void;
};

function readStoredOpenState(
    organizationId: string,
    defaultOpen: boolean,
): boolean {
    if (typeof window === 'undefined') {
        return defaultOpen;
    }
    try {
        const stored = window.localStorage.getItem(
            `folix:online-booking:checklist-open:${organizationId}`,
        );
        if (stored === 'open') {
            return true;
        }
        if (stored === 'closed') {
            return false;
        }
    } catch {
        // Ignore storage errors in private/restricted browsers
    }
    return defaultOpen;
}

export function BookingSetupChecklist({
    organizationId,
    checklist,
    shareVisited,
    forceExpanded = false,
    onJumpToStep,
    onMarkShared,
}: BookingSetupChecklistProps) {
    const [isOpen, setIsOpen] = useState<boolean>(() =>
        readStoredOpenState(organizationId, !checklist.isReady),
    );
    const expanded = forceExpanded || isOpen;

    function toggleOpen() {
        const next = !isOpen;
        setIsOpen(next);
        try {
            window.localStorage.setItem(
                `folix:online-booking:checklist-open:${organizationId}`,
                next ? 'open' : 'closed',
            );
        } catch {
            // Ignore storage errors
        }
    }

    const progressPercent =
        checklist.totalRequiredCount > 0
            ? Math.round(
                  (checklist.completedCount / checklist.totalRequiredCount) *
                      100,
              )
            : 0;

    if (!expanded) {
        return (
            <button
                type="button"
                data-tour="ob-checklist"
                onClick={toggleOpen}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-border/80 bg-card px-4 py-2.5 text-left transition-colors hover:bg-muted/30"
            >
                <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                    {checklist.isReady ? (
                        <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                    ) : (
                        <span className="size-2.5 shrink-0 rounded-full bg-amber-500" />
                    )}
                    <span className="text-sm font-medium text-foreground">
                        Setup checklist ({checklist.completedCount}/
                        {checklist.totalRequiredCount} ready)
                    </span>
                    {checklist.isReady && (
                        <Badge
                            variant="outline"
                            className="border-emerald-500/30 bg-emerald-500/15 text-[10px] font-medium text-emerald-700 dark:text-emerald-300"
                        >
                            Ready
                        </Badge>
                    )}
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
                    Expand
                    <ChevronDown className="size-3.5" />
                </span>
            </button>
        );
    }

    return (
        <Card
            data-tour="ob-checklist"
            className="overflow-hidden border-border/80 py-0"
        >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-border/70 px-4 py-3 sm:px-5">
                <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-semibold text-foreground">
                            Go-Live Checklist
                        </h2>
                        <Badge
                            variant="outline"
                            className={
                                checklist.isReady
                                    ? 'border-emerald-500/30 bg-emerald-500/15 text-[10px] font-medium text-emerald-700 tabular-nums dark:text-emerald-300'
                                    : 'border-amber-500/40 bg-amber-500/15 text-[10px] font-medium text-amber-700 tabular-nums dark:text-amber-300'
                            }
                        >
                            {checklist.completedCount} of{' '}
                            {checklist.totalRequiredCount} steps ready
                        </Badge>
                    </div>
                    <div className="h-1.5 w-48 max-w-full overflow-hidden rounded-full bg-muted">
                        <div
                            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                            style={{ width: `${progressPercent}%` }}
                        />
                    </div>
                </div>
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={toggleOpen}
                    className="h-8 text-xs text-muted-foreground"
                >
                    Collapse
                    <ChevronUp className="ml-1 size-3.5" />
                </Button>
            </div>
            <CardContent className="divide-y divide-dashed divide-border/70 p-0">
                {checklist.steps.map((step) => {
                    const isShareStep = step.key === 'share_ready';
                    const isCompleted =
                        step.completed || (isShareStep && shareVisited);

                    return (
                        <div
                            key={step.key}
                            className="flex flex-col gap-2.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                        >
                            <div className="flex min-w-0 items-center gap-2.5">
                                {isCompleted ? (
                                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                                ) : (
                                    <Circle className="size-4 shrink-0 text-muted-foreground/50" />
                                )}
                                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span
                                        className={`text-sm font-medium ${
                                            isCompleted
                                                ? 'text-foreground'
                                                : 'text-foreground/90'
                                        }`}
                                    >
                                        {step.label}
                                    </span>
                                    {!step.required && (
                                        <Badge
                                            variant="outline"
                                            className="text-[10px]"
                                        >
                                            Optional
                                        </Badge>
                                    )}
                                    <span className="truncate text-xs text-muted-foreground">
                                        {isShareStep &&
                                        shareVisited &&
                                        !step.completed
                                            ? 'Share tools visited'
                                            : step.detail}
                                    </span>
                                </div>
                            </div>

                            <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-6 sm:pl-0">
                                {isShareStep ? (
                                    <>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="h-7 px-2.5 text-xs"
                                            onClick={() => {
                                                onMarkShared();
                                                onJumpToStep('share', null);
                                            }}
                                        >
                                            <Share2 className="mr-1 size-3" />
                                            Share &amp; Embed
                                        </Button>
                                        <Button
                                            asChild
                                            size="sm"
                                            variant="outline"
                                            className="h-7 px-2.5 text-xs"
                                            onClick={onMarkShared}
                                        >
                                            <Link href="/workspace/qr-studio?preset=booking">
                                                <QrCode className="mr-1 size-3" />
                                                QR Studio
                                            </Link>
                                        </Button>
                                    </>
                                ) : (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="h-7 px-2.5 text-xs text-emerald-600 hover:bg-emerald-500/10 hover:text-emerald-700 dark:text-emerald-400 dark:hover:text-emerald-300"
                                        onClick={() =>
                                            onJumpToStep(
                                                step.tab,
                                                step.sectionId,
                                            )
                                        }
                                    >
                                        {isCompleted ? 'Review' : 'Configure'}
                                        <ArrowRight className="ml-1 size-3" />
                                    </Button>
                                )}
                            </div>
                        </div>
                    );
                })}
            </CardContent>
        </Card>
    );
}
