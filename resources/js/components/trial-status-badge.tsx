import { Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';

function formatTrialEndDate(
    endsAt: string | null,
    timezone: string,
): string | null {
    if (!endsAt) {
        return null;
    }

    const parsed = new Date(endsAt);
    if (Number.isNaN(parsed.getTime())) {
        return null;
    }

    try {
        return new Intl.DateTimeFormat('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            timeZone: timezone || 'Asia/Manila',
        }).format(parsed);
    } catch {
        return parsed.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
        });
    }
}

export function TrialStatusBadge() {
    const { organization } = useWorkspaceOrganization();
    const subscription = organization?.subscription;

    if (
        !organization ||
        !subscription ||
        subscription.status !== 'trialing' ||
        subscription.trialDaysRemaining === null
    ) {
        return null;
    }

    const days = Math.max(0, subscription.trialDaysRemaining);
    const isUrgent = days <= 3;
    const isWarning = days > 3 && days <= 7;

    const toneClass = isUrgent
        ? 'border-red-500/30 bg-red-500/10 text-red-700 hover:bg-red-500/15 dark:border-red-400/30 dark:text-red-300 dark:hover:bg-red-500/20'
        : isWarning
          ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 hover:bg-amber-500/15 dark:border-amber-400/30 dark:text-amber-300 dark:hover:bg-amber-500/20'
          : 'border-primary/25 bg-primary/10 text-primary hover:bg-primary/15 dark:border-primary/35 dark:bg-primary/15 dark:hover:bg-primary/20';

    const badgeVariant = isUrgent
        ? 'danger'
        : isWarning
          ? 'warning'
          : 'success';

    const compactLabel = days === 0 ? 'Ends today' : `${days}d left`;
    const fullLabel =
        days === 0
            ? 'Trial ends today'
            : `${days} ${days === 1 ? 'day' : 'days'} left in trial`;
    const summaryLabel =
        days === 0
            ? 'Ends today'
            : `${days} ${days === 1 ? 'day' : 'days'} remaining`;

    const formattedEndDate = formatTrialEndDate(
        subscription.endsAt,
        organization.timezone,
    );

    return (
        <Popover>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    aria-label={fullLabel}
                    className={cn(
                        'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
                        toneClass,
                    )}
                >
                    <Clock aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="tabular-nums md:hidden">
                        {compactLabel}
                    </span>
                    <span className="hidden tabular-nums md:inline">
                        {fullLabel}
                    </span>
                </button>
            </PopoverTrigger>
            <PopoverContent
                align="end"
                collisionPadding={12}
                className="w-64 space-y-2.5 p-3.5"
            >
                <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">
                        Free Trial
                    </span>
                    <Badge variant={badgeVariant} className="tabular-nums">
                        {summaryLabel}
                    </Badge>
                </div>

                {formattedEndDate && (
                    <p className="text-xs font-medium text-foreground">
                        Ends {formattedEndDate}
                    </p>
                )}

                <p className="text-xs leading-relaxed text-muted-foreground">
                    Contact your Folix administrator or support before your
                    trial ends to activate your plan without interruption.
                </p>
            </PopoverContent>
        </Popover>
    );
}
