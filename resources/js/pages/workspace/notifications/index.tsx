import { Head, Link, router } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowUpRight,
    Bell,
    Check,
    CheckCheck,
    CheckCircle2,
    Info,
    Settings,
    Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/workspace/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';
import { edit as editNotificationSettings } from '@/routes/settings/notifications';
import {
    clearRead as clearReadNotifications,
    index as notificationsIndex,
    read as markNotificationRead,
    readAll as markAllNotificationsRead,
} from '@/routes/workspace/notifications';
import type { WorkspaceNotificationItem } from '@/types/notifications';

type PaginatedNotifications = {
    data: WorkspaceNotificationItem[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from: number | null;
    to: number | null;
    prev_page_url: string | null;
    next_page_url: string | null;
};

type Props = {
    notificationsPage: PaginatedNotifications;
    filters: {
        filter: 'all' | 'unread';
        per_page: number;
    };
    unreadCount: number;
};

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

function severityBadgeVariant(
    severity: string,
): 'info' | 'warning' | 'success' {
    if (severity === 'warning') {
        return 'warning';
    }
    if (severity === 'success') {
        return 'success';
    }
    return 'info';
}

function formatInTimezone(iso: string | null, timezone: string): string {
    if (!iso) {
        return '';
    }

    try {
        return new Intl.DateTimeFormat(undefined, {
            timeZone: timezone,
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        }).format(new Date(iso));
    } catch {
        return new Intl.DateTimeFormat(undefined, {
            dateStyle: 'medium',
            timeStyle: 'short',
        }).format(new Date(iso));
    }
}

export default function NotificationsIndex({
    notificationsPage,
    filters,
    unreadCount,
}: Props) {
    const { organization } = useWorkspaceOrganization();
    const timezone = organization?.timezone || 'Asia/Manila';
    const [busyAction, setBusyAction] = useState<string | null>(null);

    const hasReadItems = notificationsPage.data.some(
        (item) => item.read_at !== null,
    );

    const handleFilterChange = (nextFilter: string) => {
        const value = nextFilter === 'unread' ? 'unread' : 'all';
        router.get(
            notificationsIndex.url({
                query: {
                    filter: value,
                    per_page: filters.per_page,
                },
            }),
            {},
            {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            },
        );
    };

    const handleMarkRead = (id: string) => {
        setBusyAction(`read-${id}`);
        router.post(
            markNotificationRead.url(id),
            {},
            {
                preserveScroll: true,
                onFinish: () => setBusyAction(null),
            },
        );
    };

    const handleMarkAllRead = () => {
        setBusyAction('read-all');
        router.post(
            markAllNotificationsRead.url(),
            {},
            {
                preserveScroll: true,
                onFinish: () => setBusyAction(null),
            },
        );
    };

    const handleClearRead = () => {
        setBusyAction('clear-read');
        router.delete(clearReadNotifications.url(), {
            preserveScroll: true,
            onFinish: () => setBusyAction(null),
        });
    };

    const handlePageVisit = (url: string | null) => {
        if (!url) {
            return;
        }
        router.visit(url, { preserveScroll: true });
    };

    return (
        <>
            <Head title="Notifications" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            Notifications
                        </h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Workspace alerts and updates ({timezone}).
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {unreadCount > 0 && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busyAction !== null}
                                onClick={handleMarkAllRead}
                            >
                                <CheckCheck
                                    aria-hidden="true"
                                    className="size-4"
                                />
                                <span>Mark all as read</span>
                            </Button>
                        )}

                        {hasReadItems && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busyAction !== null}
                                onClick={handleClearRead}
                            >
                                <Trash2 aria-hidden="true" className="size-4" />
                                <span>Clear read</span>
                            </Button>
                        )}

                        <Button asChild variant="outline" size="sm">
                            <Link href={editNotificationSettings.url()}>
                                <Settings
                                    aria-hidden="true"
                                    className="size-4"
                                />
                                <span>Preferences</span>
                            </Link>
                        </Button>
                    </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                    <Tabs
                        value={filters.filter}
                        onValueChange={handleFilterChange}
                    >
                        <TabsList>
                            <TabsTrigger value="all">All</TabsTrigger>
                            <TabsTrigger value="unread" className="gap-1.5">
                                <span>Unread</span>
                                {unreadCount > 0 && (
                                    <Badge
                                        variant="secondary"
                                        className="px-1.5 py-0 text-[10px] tabular-nums"
                                    >
                                        {unreadCount}
                                    </Badge>
                                )}
                            </TabsTrigger>
                        </TabsList>
                    </Tabs>
                </div>

                {notificationsPage.data.length === 0 ? (
                    <Card>
                        <CardContent className="py-10">
                            <EmptyState
                                icon={Bell}
                                title={
                                    filters.filter === 'unread'
                                        ? 'No unread notifications'
                                        : 'No notifications yet'
                                }
                                description={
                                    filters.filter === 'unread'
                                        ? 'You are all caught up for this workspace.'
                                        : 'Operational alerts, digests, and account reminders will appear here.'
                                }
                                action={
                                    filters.filter === 'unread' ? (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() =>
                                                handleFilterChange('all')
                                            }
                                        >
                                            View all notifications
                                        </Button>
                                    ) : (
                                        <Button
                                            asChild
                                            variant="outline"
                                            size="sm"
                                        >
                                            <Link
                                                href={editNotificationSettings.url()}
                                            >
                                                Manage Preferences
                                            </Link>
                                        </Button>
                                    )
                                }
                            />
                        </CardContent>
                    </Card>
                ) : (
                    <div className="flex flex-col gap-2.5">
                        {notificationsPage.data.map((item) => {
                            const isUnread = item.read_at === null;

                            return (
                                <Card
                                    key={item.id}
                                    className={cn(
                                        'py-0 transition-colors',
                                        isUnread &&
                                            'border-primary/30 bg-primary/[0.03]',
                                    )}
                                >
                                    <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                                        <div className="flex min-w-0 flex-1 items-start gap-3">
                                            <div className="mt-0.5">
                                                <SeverityIcon
                                                    severity={item.severity}
                                                />
                                            </div>
                                            <div className="min-w-0 flex-1 space-y-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <h2
                                                        className={cn(
                                                            'text-sm text-foreground',
                                                            isUnread
                                                                ? 'font-semibold'
                                                                : 'font-medium',
                                                        )}
                                                    >
                                                        {item.title}
                                                    </h2>
                                                    <Badge
                                                        variant={severityBadgeVariant(
                                                            item.severity,
                                                        )}
                                                        className="capitalize"
                                                    >
                                                        {item.severity}
                                                    </Badge>
                                                    <Badge
                                                        variant="outline"
                                                        className="capitalize"
                                                    >
                                                        {item.category}
                                                    </Badge>
                                                    {isUnread && (
                                                        <span className="size-2 rounded-full bg-primary" />
                                                    )}
                                                </div>

                                                {item.body && (
                                                    <p className="text-sm leading-relaxed text-muted-foreground">
                                                        {item.body}
                                                    </p>
                                                )}

                                                <p className="text-xs text-muted-foreground tabular-nums">
                                                    {formatInTimezone(
                                                        item.created_at,
                                                        timezone,
                                                    )}
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:self-center">
                                            {isUnread && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={
                                                        busyAction !== null
                                                    }
                                                    onClick={() =>
                                                        handleMarkRead(item.id)
                                                    }
                                                >
                                                    <Check
                                                        aria-hidden="true"
                                                        className="size-3.5"
                                                    />
                                                    <span>Mark as read</span>
                                                </Button>
                                            )}

                                            {item.action_url && (
                                                <Button
                                                    variant="secondary"
                                                    size="sm"
                                                    disabled={
                                                        busyAction !== null
                                                    }
                                                    onClick={() => {
                                                        const targetUrl =
                                                            item.action_url;
                                                        if (!targetUrl) {
                                                            return;
                                                        }
                                                        if (isUnread) {
                                                            setBusyAction(
                                                                `open-${item.id}`,
                                                            );
                                                            router.post(
                                                                markNotificationRead.url(
                                                                    item.id,
                                                                ),
                                                                {},
                                                                {
                                                                    preserveScroll: true,
                                                                    onSuccess:
                                                                        () =>
                                                                            router.visit(
                                                                                targetUrl,
                                                                            ),
                                                                    onFinish:
                                                                        () =>
                                                                            setBusyAction(
                                                                                null,
                                                                            ),
                                                                },
                                                            );
                                                            return;
                                                        }
                                                        router.visit(targetUrl);
                                                    }}
                                                >
                                                    <span>
                                                        {item.action_label ||
                                                            'Open'}
                                                    </span>
                                                    <ArrowUpRight
                                                        aria-hidden="true"
                                                        className="size-3.5"
                                                    />
                                                </Button>
                                            )}
                                        </div>
                                    </CardContent>
                                </Card>
                            );
                        })}

                        {notificationsPage.last_page > 1 && (
                            <div className="flex items-center justify-between gap-3 pt-2 text-xs text-muted-foreground">
                                <span className="tabular-nums">
                                    Showing {notificationsPage.from ?? 0}–
                                    {notificationsPage.to ?? 0} of{' '}
                                    {notificationsPage.total}
                                </span>
                                <div className="flex items-center gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={
                                            !notificationsPage.prev_page_url
                                        }
                                        onClick={() =>
                                            handlePageVisit(
                                                notificationsPage.prev_page_url,
                                            )
                                        }
                                    >
                                        Previous
                                    </Button>
                                    <span className="tabular-nums">
                                        Page {notificationsPage.current_page} of{' '}
                                        {notificationsPage.last_page}
                                    </span>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={
                                            !notificationsPage.next_page_url
                                        }
                                        onClick={() =>
                                            handlePageVisit(
                                                notificationsPage.next_page_url,
                                            )
                                        }
                                    >
                                        Next
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </>
    );
}
