import { Link, router } from '@inertiajs/react';
import {
    AlertCircle,
    AlertTriangle,
    ArrowLeft,
    ChevronLeft,
    ChevronRight,
    ClipboardCopy,
    ExternalLink,
    Inbox,
    Loader2,
    Lock,
    Mail,
    MessageSquare,
    Monitor,
    RefreshCw,
    Search,
    Send,
    Smartphone,
    X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { postJson } from '@/lib/csrf-fetch';
import { cn } from '@/lib/utils';

export type SentMailListItem = {
    id: string;
    organization_id: string | null;
    organization_name: string | null;
    client_id: string | null;
    triggered_by_name: string | null;
    resent_from_id: string | null;
    channel: 'email' | 'sms' | 'copy' | string;
    category: string;
    template_key: string | null;
    status: 'sent' | 'failed' | string;
    recipient_name: string | null;
    recipient_address: string;
    from_address: string | null;
    reply_to_address: string | null;
    subject: string;
    excerpt: string | null;
    is_sensitive: boolean;
    mailer: string | null;
    provider_message_id: string | null;
    error_message: string | null;
    sent_at: string | null;
    body_pruned_at: string | null;
};

export type SentMailDetail = SentMailListItem & {
    html_body: string | null;
    text_body: string | null;
    metadata: Record<string, unknown> | null;
    can_resend: boolean;
    resent_from_summary: {
        id: string;
        subject: string;
        sent_at: string | null;
    } | null;
};

export type SentMailPaginated = {
    data: SentMailListItem[];
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    from: number | null;
    to: number | null;
    prev_page_url: string | null;
    next_page_url: string | null;
};

export type SentMailCounts = {
    all: number;
    sent: number;
    failed: number;
    categories: Record<string, number>;
};

export type SentMailOrganizationOption = {
    id: string;
    name: string;
    slug: string;
};

type SentMailViewerProps = {
    mode: 'admin' | 'workspace';
    title: string;
    description: string;
    baseUrl: string;
    messages: SentMailPaginated;
    counts: SentMailCounts;
    filters: {
        scope?: string;
        status: string;
        category: string;
        search: string;
    };
    initialSelected: SentMailDetail | null;
    categories: string[];
    timezone: string;
    organizations?: SentMailOrganizationOption[];
    templatesUrl?: string;
};

const CATEGORY_LABELS: Record<string, string> = {
    onboarding: 'Onboarding',
    auth: 'Auth & Security',
    reminders: 'Reminders',
    follow_ups: 'Follow-Ups',
    billing: 'Billing & Receipts',
    team: 'Team & Invites',
    system: 'System Alerts',
    general: 'General',
};

function categoryLabel(category: string): string {
    return CATEGORY_LABELS[category] ?? category.replace(/_/g, ' ');
}

function getInitials(name: string | null, email: string): string {
    const source = (name && name.trim() !== '' ? name : email).trim();
    if (!source) {
        return '?';
    }
    const parts = source.split(/[\s@._-]+/).filter(Boolean);
    if (parts.length >= 2) {
        return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
}

function formatRelativeTime(iso: string | null, timezone: string): string {
    if (!iso) {
        return '—';
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return '—';
    }
    const diffMs = Date.now() - date.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) {
        return 'Just now';
    }
    if (diffMin < 60) {
        return `${diffMin}m ago`;
    }
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) {
        return `${diffHr}h ago`;
    }
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7) {
        return `${diffDay}d ago`;
    }
    try {
        return new Intl.DateTimeFormat('en-US', {
            timeZone: timezone,
            month: 'short',
            day: 'numeric',
        }).format(date);
    } catch {
        return date.toLocaleDateString();
    }
}

function formatFullTimestamp(iso: string | null, timezone: string): string {
    if (!iso) {
        return '—';
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return '—';
    }
    try {
        return new Intl.DateTimeFormat('en-US', {
            timeZone: timezone,
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
        }).format(date);
    } catch {
        return date.toLocaleString();
    }
}

function channelBadge(channel: string) {
    if (channel === 'sms') {
        return (
            <Badge
                variant="outline"
                className="gap-1 border-sky-500/30 bg-sky-500/10 text-[10px] font-medium text-sky-700 dark:text-sky-300"
            >
                <MessageSquare className="size-2.5" aria-hidden="true" />
                SMS
            </Badge>
        );
    }
    if (channel === 'copy') {
        return (
            <Badge
                variant="outline"
                className="gap-1 border-violet-500/30 bg-violet-500/10 text-[10px] font-medium text-violet-700 dark:text-violet-300"
            >
                <ClipboardCopy className="size-2.5" aria-hidden="true" />
                Copy
            </Badge>
        );
    }
    return null;
}

export function SentMailViewer({
    mode,
    title,
    description,
    baseUrl,
    messages,
    counts,
    filters,
    initialSelected,
    categories,
    timezone,
    organizations = [],
    templatesUrl,
}: SentMailViewerProps) {
    const [selected, setSelected] = useState<SentMailDetail | null>(
        initialSelected,
    );
    const [selectedId, setSelectedId] = useState<string | null>(
        initialSelected?.id ?? null,
    );
    const [loadingDetail, setLoadingDetail] = useState(false);
    const [mobileShowDetail, setMobileShowDetail] = useState(false);
    const [searchInput, setSearchInput] = useState(filters.search ?? '');
    const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
    const [paneTab, setPaneTab] = useState<'preview' | 'text'>('preview');
    const [resendConfirmOpen, setResendConfirmOpen] = useState(false);
    const [resending, setResending] = useState(false);
    const searchTimerRef = useRef<number | null>(null);
    const requestCounterRef = useRef(0);

    useEffect(() => {
        setSearchInput(filters.search ?? '');
    }, [filters.search]);

    useEffect(() => {
        if (messages.data.length === 0) {
            setSelected(null);
            setSelectedId(null);
            return;
        }
        const stillInPage = messages.data.some((m) => m.id === selectedId);
        if (!stillInPage && initialSelected) {
            setSelected(initialSelected);
            setSelectedId(initialSelected.id);
        }
    }, [messages.data, initialSelected, selectedId]);

    const applyFilters = useCallback(
        (
            patch: Partial<SentMailViewerProps['filters']> & { page?: number },
        ) => {
            const next: Record<string, string> = {};
            const scope = patch.scope ?? filters.scope;
            const status = patch.status ?? filters.status;
            const category = patch.category ?? filters.category;
            const search = patch.search ?? filters.search;

            if (mode === 'admin' && scope && scope !== 'all') {
                next.scope = scope;
            }
            if (status && status !== 'all') {
                next.status = status;
            }
            if (category && category !== 'all') {
                next.category = category;
            }
            if (search && search.trim() !== '') {
                next.search = search.trim();
            }
            if (patch.page && patch.page > 1) {
                next.page = String(patch.page);
            }

            router.get(baseUrl, next, {
                preserveState: true,
                preserveScroll: true,
                replace: true,
            });
        },
        [
            baseUrl,
            filters.category,
            filters.scope,
            filters.search,
            filters.status,
            mode,
        ],
    );

    const handleSearchChange = (value: string) => {
        setSearchInput(value);
        if (searchTimerRef.current !== null) {
            window.clearTimeout(searchTimerRef.current);
        }
        searchTimerRef.current = window.setTimeout(() => {
            applyFilters({ search: value, page: 1 });
        }, 300);
    };

    useEffect(() => {
        return () => {
            if (searchTimerRef.current !== null) {
                window.clearTimeout(searchTimerRef.current);
            }
        };
    }, []);

    const selectMessage = useCallback(
        async (id: string, openOnMobile = true) => {
            setSelectedId(id);
            if (openOnMobile) {
                setMobileShowDetail(true);
            }
            const reqId = ++requestCounterRef.current;
            setLoadingDetail(true);

            try {
                const res = await fetch(`${baseUrl}/${id}`, {
                    headers: {
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    credentials: 'same-origin',
                });
                if (!res.ok) {
                    toast.error('Could not load message details.');
                    return;
                }
                const payload = (await res.json()) as {
                    message: SentMailDetail;
                };
                if (reqId !== requestCounterRef.current) {
                    return;
                }
                setSelected(payload.message);
                setPaneTab(
                    payload.message.html_body &&
                        payload.message.channel === 'email'
                        ? 'preview'
                        : 'text',
                );
            } catch {
                if (reqId === requestCounterRef.current) {
                    toast.error('Network error while loading message.');
                }
            } finally {
                if (reqId === requestCounterRef.current) {
                    setLoadingDetail(false);
                }
            }
        },
        [baseUrl],
    );

    const handleConfirmResend = async () => {
        if (!selected) {
            return;
        }
        setResending(true);
        try {
            const result = await postJson<{ message: string }>(
                `${baseUrl}/${selected.id}/resend`,
                {},
            );
            if (!result.ok) {
                toast.error(
                    result.errors.resend?.[0] ??
                        result.message ??
                        'Unable to resend this message.',
                );
                return;
            }
            toast.success(
                result.data?.message ??
                    `Queued resend to ${selected.recipient_address}.`,
            );
            setResendConfirmOpen(false);
            router.reload({ only: ['messages', 'counts'] });
        } finally {
            setResending(false);
        }
    };

    const resendDisabledReason = useMemo(() => {
        if (!selected) {
            return null;
        }
        if (selected.channel !== 'email') {
            return 'Only emails can be resent from Sent Mail.';
        }
        if (selected.is_sensitive) {
            return 'Sensitive emails containing passwords or one-time links cannot be resent.';
        }
        if (selected.body_pruned_at) {
            return 'Message body was pruned under retention policy.';
        }
        if (!selected.html_body && !selected.text_body) {
            return 'Message body is unavailable.';
        }
        return null;
    }, [selected]);

    return (
        <div className="flex h-full min-h-0 flex-1 flex-col gap-4 p-4 md:p-6">
            {/* Header */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <h1 className="truncate text-2xl font-semibold tracking-tight text-foreground">
                            {title}
                        </h1>
                        <Badge variant="secondary" className="shrink-0">
                            Read-only
                        </Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {description}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {mode === 'admin' && templatesUrl && (
                        <Button variant="outline" size="sm" asChild>
                            <Link
                                href={templatesUrl}
                                className="cursor-pointer"
                            >
                                <Mail className="size-4" aria-hidden="true" />
                                Email Templates
                                <ExternalLink
                                    className="size-3.5 opacity-70"
                                    aria-hidden="true"
                                />
                            </Link>
                        </Button>
                    )}
                    <Button
                        variant="outline"
                        size="sm"
                        className="cursor-pointer"
                        onClick={() =>
                            router.reload({ only: ['messages', 'counts'] })
                        }
                    >
                        <RefreshCw className="size-4" aria-hidden="true" />
                        Refresh
                    </Button>
                </div>
            </div>

            {/* 3-Pane Workspace */}
            <div className="grid min-h-[620px] flex-1 grid-cols-1 overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs lg:grid-cols-[220px_340px_minmax(0,1fr)] xl:grid-cols-[235px_360px_minmax(0,1fr)]">
                {/* Pane 1: Left Filter Rail */}
                <aside
                    className={cn(
                        'flex flex-col gap-4 border-b border-border/70 bg-muted/20 p-3 lg:border-r lg:border-b-0',
                        mobileShowDetail ? 'hidden lg:flex' : 'flex',
                    )}
                >
                    {mode === 'admin' && (
                        <div className="space-y-1.5">
                            <label
                                htmlFor="sent-mail-scope"
                                className="px-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase"
                            >
                                Scope
                            </label>
                            <Select
                                value={filters.scope ?? 'all'}
                                onValueChange={(val) =>
                                    applyFilters({ scope: val, page: 1 })
                                }
                            >
                                <SelectTrigger
                                    id="sent-mail-scope"
                                    className="h-9 bg-card text-sm"
                                >
                                    <SelectValue placeholder="All Mail" />
                                </SelectTrigger>
                                <SelectContent collisionPadding={8}>
                                    <SelectItem value="all">
                                        All Mail
                                    </SelectItem>
                                    <SelectItem value="platform">
                                        Platform Only
                                    </SelectItem>
                                    {organizations.map((org) => (
                                        <SelectItem key={org.id} value={org.id}>
                                            {org.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}

                    <div className="space-y-1">
                        <p className="px-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                            Status
                        </p>
                        <button
                            type="button"
                            onClick={() =>
                                applyFilters({
                                    status: 'all',
                                    category: 'all',
                                    page: 1,
                                })
                            }
                            className={cn(
                                'flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-colors',
                                filters.status === 'all' &&
                                    filters.category === 'all'
                                    ? 'bg-primary/10 font-medium text-primary'
                                    : 'text-foreground/80 hover:bg-muted/70',
                            )}
                        >
                            <span className="flex items-center gap-2">
                                <Inbox className="size-4" aria-hidden="true" />
                                All Sent
                            </span>
                            <span className="text-xs tabular-nums opacity-80">
                                {counts.all}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() =>
                                applyFilters({
                                    status: 'failed',
                                    category: 'all',
                                    page: 1,
                                })
                            }
                            className={cn(
                                'flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-sm transition-colors',
                                filters.status === 'failed'
                                    ? 'bg-rose-500/15 font-medium text-rose-700 dark:text-rose-300'
                                    : 'text-foreground/80 hover:bg-muted/70',
                            )}
                        >
                            <span className="flex items-center gap-2">
                                <AlertCircle
                                    className="size-4 text-rose-500"
                                    aria-hidden="true"
                                />
                                Failed
                            </span>
                            <Badge
                                variant={
                                    counts.failed > 0
                                        ? 'destructive'
                                        : 'secondary'
                                }
                                className="h-5 min-w-5 justify-center px-1.5 text-[11px] tabular-nums"
                            >
                                {counts.failed}
                            </Badge>
                        </button>
                    </div>

                    <div className="space-y-1">
                        <p className="px-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                            Categories
                        </p>
                        <div className="space-y-0.5">
                            {categories.map((cat) => {
                                const active = filters.category === cat;
                                const total = counts.categories[cat] ?? 0;
                                return (
                                    <button
                                        key={cat}
                                        type="button"
                                        onClick={() =>
                                            applyFilters({
                                                status: 'all',
                                                category: active ? 'all' : cat,
                                                page: 1,
                                            })
                                        }
                                        className={cn(
                                            'flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-sm transition-colors',
                                            active
                                                ? 'bg-primary/10 font-medium text-primary'
                                                : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
                                        )}
                                    >
                                        <span className="truncate">
                                            {categoryLabel(cat)}
                                        </span>
                                        <span className="ml-2 text-xs tabular-nums opacity-75">
                                            {total}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </aside>

                {/* Pane 2: Searchable Message List */}
                <section
                    className={cn(
                        'flex min-h-0 flex-col border-b border-border/70 lg:border-r lg:border-b-0',
                        mobileShowDetail ? 'hidden lg:flex' : 'flex',
                    )}
                >
                    <div className="border-b border-border/70 p-3">
                        <div className="relative">
                            <Search
                                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                aria-hidden="true"
                            />
                            <Input
                                value={searchInput}
                                onChange={(e) =>
                                    handleSearchChange(e.target.value)
                                }
                                placeholder="Search recipient or subject..."
                                className="h-9 pr-8 pl-9 text-sm"
                                aria-label="Search sent messages"
                            />
                            {searchInput !== '' && (
                                <button
                                    type="button"
                                    onClick={() => handleSearchChange('')}
                                    aria-label="Clear search"
                                    className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
                                >
                                    <X
                                        className="size-3.5"
                                        aria-hidden="true"
                                    />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="min-h-0 flex-1 overflow-y-auto">
                        {messages.data.length === 0 ? (
                            <div className="flex h-full min-h-[260px] flex-col items-center justify-center px-6 py-12 text-center">
                                <div className="mb-3 flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                                    <Inbox
                                        className="size-5"
                                        aria-hidden="true"
                                    />
                                </div>
                                <p className="text-sm font-medium text-foreground">
                                    No messages found
                                </p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                    Try clearing your filters or search query.
                                </p>
                            </div>
                        ) : (
                            <ul className="divide-y divide-border/60">
                                {messages.data.map((item) => {
                                    const isActive = item.id === selectedId;
                                    return (
                                        <li key={item.id}>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    selectMessage(item.id)
                                                }
                                                className={cn(
                                                    'flex w-full cursor-pointer items-start gap-3 px-3.5 py-3 text-left transition-colors',
                                                    isActive
                                                        ? 'bg-primary/8'
                                                        : 'hover:bg-muted/50',
                                                )}
                                            >
                                                <div
                                                    className={cn(
                                                        'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                                                        item.status === 'failed'
                                                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                                            : isActive
                                                              ? 'bg-primary/20 text-primary'
                                                              : 'bg-muted text-muted-foreground',
                                                    )}
                                                >
                                                    {getInitials(
                                                        item.recipient_name,
                                                        item.recipient_address,
                                                    )}
                                                </div>

                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <p className="truncate text-sm font-medium text-foreground">
                                                            {item.recipient_name ||
                                                                item.recipient_address}
                                                        </p>
                                                        <span className="shrink-0 text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
                                                            {formatRelativeTime(
                                                                item.sent_at,
                                                                timezone,
                                                            )}
                                                        </span>
                                                    </div>

                                                    <p className="mt-0.5 truncate text-xs font-medium text-foreground/90">
                                                        {item.subject}
                                                    </p>

                                                    {item.excerpt && (
                                                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                                            {item.excerpt}
                                                        </p>
                                                    )}

                                                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                                        <span
                                                            className={cn(
                                                                'inline-block size-2 rounded-full',
                                                                item.status ===
                                                                    'failed'
                                                                    ? 'bg-rose-500'
                                                                    : 'bg-emerald-500',
                                                            )}
                                                            aria-label={
                                                                item.status
                                                            }
                                                        />
                                                        <Badge
                                                            variant="secondary"
                                                            className="px-1.5 py-0 text-[10px] font-medium"
                                                        >
                                                            {categoryLabel(
                                                                item.category,
                                                            )}
                                                        </Badge>
                                                        {channelBadge(
                                                            item.channel,
                                                        )}
                                                        {item.is_sensitive && (
                                                            <Lock
                                                                className="size-3 text-amber-500"
                                                                aria-label="Sensitive"
                                                            />
                                                        )}
                                                        {mode === 'admin' &&
                                                            item.organization_name && (
                                                                <span className="truncate text-[10px] text-muted-foreground">
                                                                    {
                                                                        item.organization_name
                                                                    }
                                                                </span>
                                                            )}
                                                    </div>
                                                </div>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>

                    {/* Pagination Footer */}
                    {messages.total > 0 && (
                        <div className="flex items-center justify-between border-t border-border/70 px-3 py-2 text-xs text-muted-foreground">
                            <span className="tabular-nums">
                                {messages.from ?? 0}–{messages.to ?? 0} of{' '}
                                {messages.total}
                            </span>
                            <div className="flex items-center gap-1">
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-7 cursor-pointer"
                                    disabled={messages.current_page <= 1}
                                    onClick={() =>
                                        applyFilters({
                                            page: messages.current_page - 1,
                                        })
                                    }
                                    aria-label="Previous page"
                                >
                                    <ChevronLeft className="size-4" />
                                </Button>
                                <span className="px-1 tabular-nums">
                                    {messages.current_page} /{' '}
                                    {messages.last_page}
                                </span>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-7 cursor-pointer"
                                    disabled={
                                        messages.current_page >=
                                        messages.last_page
                                    }
                                    onClick={() =>
                                        applyFilters({
                                            page: messages.current_page + 1,
                                        })
                                    }
                                    aria-label="Next page"
                                >
                                    <ChevronRight className="size-4" />
                                </Button>
                            </div>
                        </div>
                    )}
                </section>

                {/* Pane 3: Reading & Inspection Pane */}
                <main
                    className={cn(
                        'flex min-h-0 min-w-0 flex-col bg-background/40',
                        mobileShowDetail ? 'flex' : 'hidden lg:flex',
                    )}
                >
                    {!selected ? (
                        <div className="flex h-full min-h-[340px] flex-col items-center justify-center p-8 text-center">
                            <div className="mb-3 flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                                <Mail className="size-6" aria-hidden="true" />
                            </div>
                            <p className="text-sm font-medium text-foreground">
                                Select a message to inspect
                            </p>
                            <p className="mt-1 max-w-xs text-xs text-muted-foreground">
                                Preview the rendered email, plain-text fallback,
                                delivery status, and audit trail here.
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* Sticky Reading Header */}
                            <div className="border-b border-border/70 bg-card px-4 py-3.5">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="flex min-w-0 flex-1 items-start gap-2">
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="mt-0.5 size-8 shrink-0 cursor-pointer lg:hidden"
                                            onClick={() =>
                                                setMobileShowDetail(false)
                                            }
                                            aria-label="Back to message list"
                                        >
                                            <ArrowLeft className="size-4" />
                                        </Button>

                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h2 className="truncate text-base font-semibold text-foreground">
                                                    {selected.subject}
                                                </h2>
                                                <Badge
                                                    variant={
                                                        selected.status ===
                                                        'failed'
                                                            ? 'destructive'
                                                            : 'secondary'
                                                    }
                                                    className={cn(
                                                        selected.status ===
                                                            'sent' &&
                                                            'bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300',
                                                    )}
                                                >
                                                    {selected.status ===
                                                    'failed'
                                                        ? 'Failed'
                                                        : 'Sent'}
                                                </Badge>
                                                {selected.is_sensitive && (
                                                    <Badge
                                                        variant="outline"
                                                        className="gap-1 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                                    >
                                                        <Lock
                                                            className="size-3"
                                                            aria-hidden="true"
                                                        />
                                                        Redacted
                                                    </Badge>
                                                )}
                                            </div>

                                            <div className="mt-1.5 grid grid-cols-1 gap-x-6 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-2">
                                                <p className="truncate">
                                                    <span className="font-medium text-foreground/80">
                                                        To:
                                                    </span>{' '}
                                                    {selected.recipient_name
                                                        ? `${selected.recipient_name} <${selected.recipient_address}>`
                                                        : selected.recipient_address}
                                                </p>
                                                <p className="truncate">
                                                    <span className="font-medium text-foreground/80">
                                                        Sent:
                                                    </span>{' '}
                                                    {formatFullTimestamp(
                                                        selected.sent_at,
                                                        timezone,
                                                    )}
                                                </p>
                                                {selected.from_address && (
                                                    <p className="truncate">
                                                        <span className="font-medium text-foreground/80">
                                                            From:
                                                        </span>{' '}
                                                        {selected.from_address}
                                                    </p>
                                                )}
                                                {selected.reply_to_address && (
                                                    <p className="truncate">
                                                        <span className="font-medium text-foreground/80">
                                                            Reply-To:
                                                        </span>{' '}
                                                        {
                                                            selected.reply_to_address
                                                        }
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Controls */}
                                    <div className="flex flex-wrap items-center gap-2">
                                        {selected.channel === 'email' &&
                                            selected.html_body &&
                                            paneTab === 'preview' && (
                                                <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setViewport(
                                                                'desktop',
                                                            )
                                                        }
                                                        className={cn(
                                                            'inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors',
                                                            viewport ===
                                                                'desktop'
                                                                ? 'bg-card text-foreground shadow-xs'
                                                                : 'text-muted-foreground hover:text-foreground',
                                                        )}
                                                    >
                                                        <Monitor
                                                            className="size-3.5"
                                                            aria-hidden="true"
                                                        />
                                                        600px
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setViewport(
                                                                'mobile',
                                                            )
                                                        }
                                                        className={cn(
                                                            'inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors',
                                                            viewport ===
                                                                'mobile'
                                                                ? 'bg-card text-foreground shadow-xs'
                                                                : 'text-muted-foreground hover:text-foreground',
                                                        )}
                                                    >
                                                        <Smartphone
                                                            className="size-3.5"
                                                            aria-hidden="true"
                                                        />
                                                        375px
                                                    </button>
                                                </div>
                                            )}

                                        <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setPaneTab('preview')
                                                }
                                                disabled={!selected.html_body}
                                                className={cn(
                                                    'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                                                    paneTab === 'preview'
                                                        ? 'bg-card text-foreground shadow-xs'
                                                        : 'text-muted-foreground hover:text-foreground',
                                                )}
                                            >
                                                Preview
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setPaneTab('text')
                                                }
                                                className={cn(
                                                    'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                                                    paneTab === 'text'
                                                        ? 'bg-card text-foreground shadow-xs'
                                                        : 'text-muted-foreground hover:text-foreground',
                                                )}
                                            >
                                                Plain Text & Info
                                            </button>
                                        </div>

                                        {resendDisabledReason ? (
                                            <Tooltip>
                                                <TooltipTrigger asChild>
                                                    <span className="inline-flex">
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            disabled
                                                        >
                                                            <Send
                                                                className="size-3.5"
                                                                aria-hidden="true"
                                                            />
                                                            Resend
                                                        </Button>
                                                    </span>
                                                </TooltipTrigger>
                                                <TooltipContent className="max-w-xs">
                                                    {resendDisabledReason}
                                                </TooltipContent>
                                            </Tooltip>
                                        ) : (
                                            <Button
                                                variant="default"
                                                size="sm"
                                                className="cursor-pointer"
                                                onClick={() =>
                                                    setResendConfirmOpen(true)
                                                }
                                            >
                                                <Send
                                                    className="size-3.5"
                                                    aria-hidden="true"
                                                />
                                                Resend
                                            </Button>
                                        )}
                                    </div>
                                </div>

                                {selected.status === 'failed' &&
                                    selected.error_message && (
                                        <Alert
                                            variant="destructive"
                                            className="mt-3"
                                        >
                                            <AlertTriangle className="size-4" />
                                            <AlertTitle>
                                                Delivery Failed
                                            </AlertTitle>
                                            <AlertDescription className="text-xs break-words">
                                                {selected.error_message}
                                            </AlertDescription>
                                        </Alert>
                                    )}

                                {selected.is_sensitive && (
                                    <Alert className="mt-3 border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200">
                                        <Lock className="size-4 text-amber-600 dark:text-amber-400" />
                                        <AlertTitle className="text-xs font-semibold">
                                            Sensitive links & credentials
                                            redacted
                                        </AlertTitle>
                                        <AlertDescription className="text-xs">
                                            Passwords and one-time activation or
                                            reset URLs are stripped before
                                            storage and cannot be resent from
                                            this archive.
                                        </AlertDescription>
                                    </Alert>
                                )}
                            </div>

                            {/* Body Stage */}
                            <div className="relative min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
                                {loadingDetail && (
                                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60 backdrop-blur-[1px]">
                                        <Loader2 className="size-5 animate-spin text-muted-foreground" />
                                    </div>
                                )}

                                {selected.body_pruned_at ? (
                                    <div className="mx-auto max-w-lg rounded-xl border border-dashed border-border bg-card p-6 text-center">
                                        <p className="text-sm font-medium text-foreground">
                                            Message body pruned under retention
                                            policy
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            Pruned on{' '}
                                            {formatFullTimestamp(
                                                selected.body_pruned_at,
                                                timezone,
                                            )}
                                            . Delivery metadata remains
                                            available for auditing.
                                        </p>
                                    </div>
                                ) : paneTab === 'preview' &&
                                  selected.html_body ? (
                                    <div className="flex justify-center">
                                        <div
                                            className={cn(
                                                'w-full overflow-hidden rounded-xl border border-border bg-white shadow-sm transition-all duration-200',
                                                viewport === 'mobile'
                                                    ? 'max-w-[375px]'
                                                    : 'max-w-[600px]',
                                            )}
                                        >
                                            <iframe
                                                title={`Email preview: ${selected.subject}`}
                                                sandbox=""
                                                srcDoc={selected.html_body}
                                                className="h-[600px] w-full bg-white"
                                            />
                                        </div>
                                    </div>
                                ) : (
                                    <div className="mx-auto max-w-3xl space-y-4">
                                        <div className="rounded-xl border border-border bg-card p-4">
                                            <p className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                                                Plain-Text Content
                                            </p>
                                            <pre className="font-mono text-xs leading-relaxed whitespace-pre-wrap break-words text-foreground">
                                                {selected.text_body ||
                                                    selected.excerpt ||
                                                    'No plain-text body recorded.'}
                                            </pre>
                                        </div>

                                        <div className="rounded-xl border border-border bg-card p-4">
                                            <p className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                                                Technical Metadata
                                            </p>
                                            <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
                                                <div>
                                                    <dt className="text-muted-foreground">
                                                        Record ID
                                                    </dt>
                                                    <dd className="font-mono text-foreground">
                                                        {selected.id}
                                                    </dd>
                                                </div>
                                                <div>
                                                    <dt className="text-muted-foreground">
                                                        Channel
                                                    </dt>
                                                    <dd className="text-foreground capitalize">
                                                        {selected.channel}
                                                    </dd>
                                                </div>
                                                <div>
                                                    <dt className="text-muted-foreground">
                                                        Template Key
                                                    </dt>
                                                    <dd className="font-mono text-foreground">
                                                        {selected.template_key ||
                                                            '—'}
                                                    </dd>
                                                </div>
                                                <div>
                                                    <dt className="text-muted-foreground">
                                                        Provider Message-ID
                                                    </dt>
                                                    <dd className="truncate font-mono text-foreground">
                                                        {selected.provider_message_id ||
                                                            '—'}
                                                    </dd>
                                                </div>
                                            </dl>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Audit Footer Strip */}
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-border/70 bg-muted/25 px-4 py-2 text-[11px] text-muted-foreground">
                                <span>
                                    <span className="font-medium text-foreground/80">
                                        Mailer:
                                    </span>{' '}
                                    {selected.mailer || '—'}
                                </span>
                                <span>
                                    <span className="font-medium text-foreground/80">
                                        Category:
                                    </span>{' '}
                                    {categoryLabel(selected.category)}
                                </span>
                                {selected.template_key && (
                                    <span className="font-mono">
                                        {selected.template_key}
                                    </span>
                                )}
                                {selected.triggered_by_name && (
                                    <span>
                                        <span className="font-medium text-foreground/80">
                                            Triggered by:
                                        </span>{' '}
                                        {selected.triggered_by_name}
                                    </span>
                                )}
                                {selected.resent_from_id && (
                                    <button
                                        type="button"
                                        className="cursor-pointer font-medium text-primary hover:underline"
                                        onClick={() =>
                                            selectMessage(
                                                selected.resent_from_id!,
                                            )
                                        }
                                    >
                                        Resent from{' '}
                                        {selected.resent_from_id.slice(-8)}
                                    </button>
                                )}
                            </div>
                        </>
                    )}
                </main>
            </div>

            <AlertDialog
                open={resendConfirmOpen}
                onOpenChange={setResendConfirmOpen}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Resend this email?</AlertDialogTitle>
                        <AlertDialogDescription>
                            A fresh copy of{' '}
                            <span className="font-medium text-foreground">
                                &ldquo;{selected?.subject}&rdquo;
                            </span>{' '}
                            will be queued for{' '}
                            <span className="font-medium text-foreground">
                                {selected?.recipient_address}
                            </span>
                            . The original archive entry remains intact.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={resending}>
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            disabled={resending}
                            onClick={(e) => {
                                e.preventDefault();
                                void handleConfirmResend();
                            }}
                        >
                            {resending && (
                                <Loader2 className="size-4 animate-spin" />
                            )}
                            Queue Resend
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
