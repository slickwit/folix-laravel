export type OutreachSender = {
    id: string;
    label: string;
    from_name: string;
    from_email: string;
    reply_to_email: string | null;
    mailer_mode: 'default_smtp' | 'custom_smtp';
    smtp_host: string | null;
    smtp_port: number | null;
    smtp_encryption: 'tls' | 'ssl' | null;
    smtp_username: string | null;
    has_smtp_password: boolean;
    daily_limit: number;
    sent_last_24h: number;
    remaining_today: number;
    is_default: boolean;
    is_active: boolean;
};

export const DEFAULT_OUTREACH_CTA_LABEL = 'Try Free for 30 Days';

export function isValidHttpUrl(url: string | null | undefined): boolean {
    if (!url) {
        return false;
    }

    const trimmed = url.trim();
    if (!/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) {
        return false;
    }

    try {
        const parsed = new URL(trimmed);

        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
        return false;
    }
}

export type OutreachTemplate = {
    id: string;
    name: string;
    category: 'clinic' | 'dental' | 'salon' | 'follow_up' | 'custom';
    subject: string;
    body_text: string;
    cta_label: string | null;
    is_default: boolean;
    updated_at: string | null;
};

export type SuppressedEmail = {
    id: string;
    email: string;
    reason: 'unsubscribed' | 'bounced' | 'manual' | 'replied_stop';
    notes: string | null;
    created_at: string | null;
};

export type OutreachCampaignSummary = {
    id: string;
    name: string;
    subject: string;
    status:
        'draft' | 'queued' | 'sending' | 'completed' | 'cancelled' | 'failed';
    delay_seconds: number;
    total_count: number;
    sent_count: number;
    failed_count: number;
    skipped_count: number;
    percent: number;
    sender_label: string;
    sender_email: string;
    created_at: string | null;
    completed_at: string | null;
};

export type OutreachRecipientItem = {
    id: string;
    email: string;
    business_name: string | null;
    city: string | null;
    status: 'pending' | 'queued' | 'sent' | 'failed' | 'skipped';
    skip_reason: string | null;
    error_message: string | null;
    sent_at: string | null;
    is_suppressed: boolean;
};

export type OutreachProgressPayload = {
    campaign: {
        id: string;
        name: string;
        subject: string;
        body_text: string;
        cta_label: string | null;
        delay_seconds: number;
        status:
            | 'draft'
            | 'queued'
            | 'sending'
            | 'completed'
            | 'cancelled'
            | 'failed';
        total_count: number;
        sent_count: number;
        failed_count: number;
        skipped_count: number;
        pending_count: number;
        processed_count: number;
        percent: number;
        eta_seconds: number;
        batch_id: string | null;
        started_at: string | null;
        completed_at: string | null;
        created_at: string | null;
        sender: OutreachSender;
    };
    batch: {
        id: string;
        total_jobs: number;
        pending_jobs: number;
        failed_jobs: number;
        cancelled: boolean;
        finished: boolean;
    } | null;
    recipients: OutreachRecipientItem[];
};

export type ParsedRecipientRow = {
    email: string;
    business_name: string | null;
    city: string | null;
};

export type ParsedRecipientsResult = {
    valid: ParsedRecipientRow[];
    duplicates: Array<{ email: string; raw: string }>;
    invalid: Array<{ raw: string; reason: string }>;
    suppressed: ParsedRecipientRow[];
    already_contacted: ParsedRecipientRow[];
    summary: {
        total_lines: number;
        valid_count: number;
        duplicate_count: number;
        invalid_count: number;
        suppressed_count: number;
        already_contacted_count: number;
    };
    csv_headers?: string[];
};

export const TEMPLATE_CATEGORY_LABELS: Record<
    OutreachTemplate['category'],
    string
> = {
    clinic: 'Clinic',
    dental: 'Dental',
    salon: 'Salon & Spa',
    follow_up: 'Follow-Up',
    custom: 'Custom',
};

export const SUPPRESSION_REASON_LABELS: Record<
    SuppressedEmail['reason'],
    string
> = {
    unsubscribed: 'Unsubscribed',
    bounced: 'Bounced',
    manual: 'Manual',
    replied_stop: 'Replied Stop',
};

export const SKIP_REASON_LABELS: Record<string, string> = {
    duplicate: 'Duplicate email',
    suppressed: 'On suppression list',
    already_contacted: 'Previously contacted',
    cancelled: 'Campaign cancelled',
    daily_limit: 'Sender daily cap reached',
};

export const PACING_OPTIONS = [
    { value: 15, label: '15s — Fast' },
    { value: 30, label: '30s — Steady' },
    { value: 45, label: '45s — Recommended' },
    { value: 60, label: '60s — Gentle' },
    { value: 90, label: '90s — Conservative' },
    { value: 120, label: '120s — Ultra-Safe' },
];

export function formatDuration(seconds: number): string {
    const safe = Math.max(0, Math.round(seconds));
    if (safe < 60) {
        return `${safe}s`;
    }
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const remSeconds = safe % 60;

    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }
    if (remSeconds === 0) {
        return `${minutes} min`;
    }

    return `${minutes} min ${remSeconds}s`;
}

export function formatDateTime(iso: string | null): string {
    if (!iso) {
        return '—';
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return '—';
    }

    return new Intl.DateTimeFormat('en-PH', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    }).format(date);
}

export function renderOutreachPreviewText(
    template: string,
    variables: {
        business_name?: string | null;
        city?: string | null;
        sender_name?: string | null;
        site_url?: string | null;
    },
): string {
    const map: Record<string, string> = {
        business_name: variables.business_name?.trim() || 'there',
        city: variables.city?.trim() || 'your area',
        sender_name: variables.sender_name?.trim() || 'Kenneth Ryan Dy',
        site_url: variables.site_url?.trim() || 'https://folixdesk.com',
    };

    return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (match, key) => {
        const normalized = String(key).toLowerCase();

        return map[normalized] ?? match;
    });
}

export function campaignStatusBadgeClass(
    status: OutreachCampaignSummary['status'],
): string {
    switch (status) {
        case 'completed':
            return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
        case 'sending':
            return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
        case 'queued':
            return 'border-sky-500/30 bg-sky-500/15 text-sky-700 dark:text-sky-300';
        case 'cancelled':
            return 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300';
        case 'failed':
            return 'border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300';
        default:
            return 'border-border bg-muted text-muted-foreground';
    }
}

export function recipientStatusBadgeClass(
    status: OutreachRecipientItem['status'],
): string {
    switch (status) {
        case 'sent':
            return 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
        case 'queued':
        case 'pending':
            return 'border-sky-500/30 bg-sky-500/15 text-sky-700 dark:text-sky-300';
        case 'skipped':
            return 'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300';
        case 'failed':
            return 'border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300';
    }
}
