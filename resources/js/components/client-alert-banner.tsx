import { AlertTriangle, Pencil } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type ClientAlertBannerProps = {
    alerts: string;
    title?: string;
    compact?: boolean;
    onEdit?: () => void;
    className?: string;
};

export function ClientAlertBanner({
    alerts,
    title = 'Important Alert',
    compact = false,
    onEdit,
    className,
}: ClientAlertBannerProps) {
    const trimmed = alerts.trim();
    if (trimmed === '') {
        return null;
    }

    return (
        <Alert
            className={cn(
                'border-amber-500/35 bg-amber-500/10 text-amber-950 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-100',
                compact && 'px-3 py-2.5',
                className,
            )}
        >
            <AlertTriangle
                aria-hidden="true"
                className={cn(
                    'text-amber-600 dark:text-amber-400',
                    compact ? 'size-4' : 'size-4',
                )}
            />
            <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <AlertTitle
                        className={cn(
                            'font-semibold text-amber-900 dark:text-amber-200',
                            compact ? 'text-xs' : 'text-sm',
                        )}
                    >
                        {title}
                    </AlertTitle>
                    <AlertDescription
                        className={cn(
                            'mt-0.5 break-words whitespace-pre-wrap text-amber-900/90 dark:text-amber-100/90',
                            compact ? 'text-xs leading-snug' : 'text-sm',
                        )}
                    >
                        {trimmed}
                    </AlertDescription>
                </div>
                {onEdit && (
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 shrink-0 px-2 text-xs text-amber-900 hover:bg-amber-500/20 hover:text-amber-950 dark:text-amber-200 dark:hover:bg-amber-500/20 dark:hover:text-amber-100"
                        onClick={onEdit}
                    >
                        <Pencil aria-hidden="true" className="size-3.5" />
                        <span>Edit</span>
                    </Button>
                )}
            </div>
        </Alert>
    );
}
