import { Link, router, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    Bell,
    CheckCheck,
    CheckCircle2,
    Info,
    Settings,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { edit as editNotificationSettings } from '@/routes/settings/notifications';
import {
    index as notificationsIndex,
    read as markNotificationRead,
    readAll as markAllNotificationsRead,
} from '@/routes/workspace/notifications';
import type {
    SharedNotificationsProp,
    WorkspaceNotificationItem,
} from '@/types/notifications';

function formatRelativeTime(iso: string | null): string {
    if (!iso) {
        return '';
    }

    const diffSeconds = Math.max(
        0,
        Math.floor((Date.now() - new Date(iso).getTime()) / 1000),
    );

    if (diffSeconds < 60) {
        return 'Just now';
    }

    const diffMinutes = Math.floor(diffSeconds / 60);
    if (diffMinutes < 60) {
        return `${diffMinutes}m ago`;
    }

    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) {
        return `${diffHours}h ago`;
    }

    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) {
        return `${diffDays}d ago`;
    }

    return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
    }).format(new Date(iso));
}

function SeverityIcon({ severity }: { severity: string }) {
    if (severity === 'warning') {
        return (
            <AlertTriangle
                aria-hidden="true"
                className="size-4 shrink-0 text-amber-600 dark:text-amber-400"
            />
        );
    }

    if (severity === 'success') {
        return (
            <CheckCircle2
                aria-hidden="true"
                className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
            />
        );
    }

    return (
        <Info
            aria-hidden="true"
            className="size-4 shrink-0 text-sky-600 dark:text-sky-400"
        />
    );
}

export function NotificationBell() {
    const page = usePage();
    const notifications = page.props.notifications as
        SharedNotificationsProp | null | undefined;
    const [open, setOpen] = useState(false);

    if (!notifications) {
        return null;
    }

    const { unread_count: unreadCount, recent } = notifications;
    const badgeLabel = unreadCount > 9 ? '9+' : String(unreadCount);

    const handleMarkAllRead = () => {
        router.post(
            markAllNotificationsRead.url(),
            {},
            {
                preserveScroll: true,
                preserveState: true,
            },
        );
    };

    const handleItemClick = (item: WorkspaceNotificationItem) => {
        setOpen(false);

        if (item.read_at === null) {
            router.post(
                markNotificationRead.url(item.id),
                {},
                {
                    preserveScroll: true,
                    preserveState: true,
                    onSuccess: () => {
                        if (item.action_url) {
                            router.visit(item.action_url);
                        }
                    },
                },
            );
            return;
        }

        if (item.action_url) {
            router.visit(item.action_url);
        }
    };

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <PopoverTrigger asChild>
                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            aria-label={
                                unreadCount > 0
                                    ? `Notifications (${unreadCount} unread)`
                                    : 'Notifications'
                            }
                            className="relative size-8 shrink-0 rounded-lg print:hidden"
                        >
                            <Bell aria-hidden="true" className="size-4" />
                            {unreadCount > 0 && (
                                <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-destructive-foreground tabular-nums shadow-xs">
                                    {badgeLabel}
                                </span>
                            )}
                        </Button>
                    </PopoverTrigger>
                </TooltipTrigger>
                <TooltipContent side="bottom">Notifications</TooltipContent>
            </Tooltip>

            <PopoverContent
                align="end"
                sideOffset={8}
                collisionPadding={12}
                className="w-[calc(100vw-1.5rem)] max-w-sm p-0 print:hidden"
            >
                <div className="flex items-center justify-between gap-2 px-4 py-3">
                    <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-foreground">
                            Notifications
                        </h3>
                        {unreadCount > 0 && (
                            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                                {unreadCount} unread
                            </span>
                        )}
                    </div>

                    {unreadCount > 0 && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                            onClick={handleMarkAllRead}
                        >
                            <CheckCheck
                                aria-hidden="true"
                                className="size-3.5"
                            />
                            <span>Mark all read</span>
                        </Button>
                    )}
                </div>

                <Separator />

                {recent.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-10 text-center">
                        <Bell
                            aria-hidden="true"
                            className="size-6 text-muted-foreground/60"
                        />
                        <p className="text-sm font-medium text-foreground">
                            You&apos;re all caught up
                        </p>
                        <p className="text-xs text-muted-foreground">
                            Alerts and workspace updates will appear here.
                        </p>
                    </div>
                ) : (
                    <div className="max-h-[65dvh] divide-y overflow-y-auto">
                        {recent.map((item) => {
                            const isUnread = item.read_at === null;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => handleItemClick(item)}
                                    className={cn(
                                        'flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60',
                                        isUnread && 'bg-primary/[0.04]',
                                    )}
                                >
                                    <div className="mt-0.5">
                                        <SeverityIcon
                                            severity={item.severity}
                                        />
                                    </div>
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                        <div className="flex items-start justify-between gap-2">
                                            <p
                                                className={cn(
                                                    'text-xs leading-snug text-foreground',
                                                    isUnread
                                                        ? 'font-semibold'
                                                        : 'font-medium',
                                                )}
                                            >
                                                {item.title}
                                            </p>
                                            {isUnread && (
                                                <span
                                                    aria-label="Unread"
                                                    className="mt-1 size-2 shrink-0 rounded-full bg-primary"
                                                />
                                            )}
                                        </div>
                                        {item.body && (
                                            <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                                                {item.body}
                                            </p>
                                        )}
                                        <p className="text-[11px] text-muted-foreground/80">
                                            {formatRelativeTime(
                                                item.created_at,
                                            )}
                                        </p>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                )}

                <Separator />

                <div className="flex items-center justify-between gap-2 px-3 py-2">
                    <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => setOpen(false)}
                    >
                        <Link href={notificationsIndex.url()}>
                            View all notifications
                        </Link>
                    </Button>
                    <Button
                        asChild
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => setOpen(false)}
                    >
                        <Link href={editNotificationSettings.url()}>
                            <Settings aria-hidden="true" className="size-3.5" />
                            <span>Preferences</span>
                        </Link>
                    </Button>
                </div>
            </PopoverContent>
        </Popover>
    );
}
