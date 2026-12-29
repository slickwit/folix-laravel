import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowRight,
    CheckCircle2,
    Clock,
    FileSpreadsheet,
    Loader2,
    MailCheck,
    MailPlus,
    Pencil,
    Plus,
    Send,
    ShieldBan,
    Star,
    Trash2,
    Upload,
} from 'lucide-react';
import {
    Fragment,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ChangeEvent,
    type FormEvent,
} from 'react';
import { toast } from 'sonner';
import { index as adminIndex } from '@/actions/App/Http/Controllers/Admin/AdminOrganizationController';
import {
    destroySender,
    destroySuppression,
    destroyTemplate,
    index as adminOutreachIndex,
    parse as parseRecipientsRoute,
    sendTest as sendTestRoute,
    showCampaign,
    storeCampaign,
    storeSuppression,
} from '@/actions/App/Http/Controllers/Admin/AdminOutreachController';
import { index as adminSentMailIndex } from '@/actions/App/Http/Controllers/Admin/AdminSentMailController';
import {
    campaignStatusBadgeClass,
    DEFAULT_OUTREACH_CTA_LABEL,
    formatDateTime,
    formatDuration,
    isValidHttpUrl,
    PACING_OPTIONS,
    renderOutreachPreviewText,
    SUPPRESSION_REASON_LABELS,
    TEMPLATE_CATEGORY_LABELS,
    type OutreachCampaignSummary,
    type OutreachSender,
    type OutreachTemplate,
    type ParsedRecipientsResult,
    type SuppressedEmail,
} from '@/components/outreach/outreach-types';
import { SenderSheet } from '@/components/outreach/sender-sheet';
import { TemplateSheet } from '@/components/outreach/template-sheet';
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
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { deleteJson, postFormData, postJson } from '@/lib/csrf-fetch';

type AdminOutreachIndexProps = {
    senders: OutreachSender[];
    templates: OutreachTemplate[];
    campaigns: OutreachCampaignSummary[];
    suppressions: SuppressedEmail[];
    defaultTestEmail: string;
    siteUrl: string;
    defaultCtaLabel?: string;
    supportedVariables: string[];
    devMailOverride?: {
        mailer: string;
        from_email: string;
    } | null;
};

function renderSafeLinkedLine(line: string, lineKey: string) {
    const parts = line.split(/(https?:\/\/[^\s<>"']+)/gi);

    return parts.map((part, index) => {
        if (!/^https?:\/\//i.test(part)) {
            return <Fragment key={`${lineKey}-${index}`}>{part}</Fragment>;
        }

        let url = part;
        let trailing = '';
        while (url.length > 0 && /[.,!?;:)\]]$/.test(url)) {
            trailing = `${url.slice(-1)}${trailing}`;
            url = url.slice(0, -1);
        }

        if (!isValidHttpUrl(url)) {
            return <Fragment key={`${lineKey}-${index}`}>{part}</Fragment>;
        }

        return (
            <Fragment key={`${lineKey}-${index}`}>
                <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#047857] underline"
                >
                    {url}
                </a>
                {trailing}
            </Fragment>
        );
    });
}

function renderSafeHtmlPreviewParagraphs(text: string) {
    const blocks = text
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter((block) => block.length > 0);

    if (blocks.length === 0) {
        return (
            <p className="m-0 text-slate-400">Start typing your message...</p>
        );
    }

    return blocks.map((block, blockIndex) => {
        const lines = block.split('\n');

        return (
            <p
                key={`p-${blockIndex}`}
                className={
                    blockIndex === blocks.length - 1
                        ? 'm-0 leading-[1.55]'
                        : 'm-0 mb-[14px] leading-[1.55]'
                }
            >
                {lines.map((line, lineIndex) => (
                    <Fragment key={`l-${blockIndex}-${lineIndex}`}>
                        {renderSafeLinkedLine(
                            line,
                            `${blockIndex}-${lineIndex}`,
                        )}
                        {lineIndex < lines.length - 1 && <br />}
                    </Fragment>
                ))}
            </p>
        );
    });
}

export default function AdminOutreachIndexPage({
    senders: initialSenders,
    templates: initialTemplates,
    campaigns,
    suppressions: initialSuppressions,
    defaultTestEmail,
    siteUrl,
    defaultCtaLabel = DEFAULT_OUTREACH_CTA_LABEL,
    supportedVariables,
    devMailOverride = null,
}: AdminOutreachIndexProps) {
    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Super Admin',
                    href: adminIndex(),
                },
                {
                    title: 'Outreach',
                    href: adminOutreachIndex(),
                },
            ],
        });
    }, []);

    const [senders, setSenders] = useState<OutreachSender[]>(initialSenders);
    const [templates, setTemplates] =
        useState<OutreachTemplate[]>(initialTemplates);
    const [suppressions, setSuppressions] =
        useState<SuppressedEmail[]>(initialSuppressions);

    const activeSenders = useMemo(
        () => senders.filter((sender) => sender.is_active),
        [senders],
    );
    const defaultSender =
        activeSenders.find((sender) => sender.is_default) ??
        activeSenders[0] ??
        null;
    const defaultTemplate =
        templates.find((tpl) => tpl.is_default) ?? templates[0] ?? null;

    const todayLabel = useMemo(
        () =>
            new Intl.DateTimeFormat('en-PH', {
                month: 'short',
                day: 'numeric',
            }).format(new Date()),
        [],
    );

    const [campaignName, setCampaignName] = useState(
        `Outreach — ${todayLabel}`,
    );
    const [senderId, setSenderId] = useState(defaultSender?.id ?? '');
    const [selectedTemplateId, setSelectedTemplateId] = useState(
        defaultTemplate?.id ?? '',
    );
    const [subject, setSubject] = useState(
        defaultTemplate?.subject ?? 'Quick tool for {{business_name}}',
    );
    const [bodyText, setBodyText] = useState(
        defaultTemplate?.body_text ??
            'Hi {{business_name}},\n\nI built Folix Desk in Davao for local clinics and salons.\n\nBest,\n{{sender_name}}\n{{site_url}}',
    );
    const [ctaLabel, setCtaLabel] = useState(
        defaultTemplate?.cta_label ?? defaultCtaLabel,
    );
    const [delaySeconds, setDelaySeconds] = useState('45');
    const [skipPreviouslyContacted, setSkipPreviouslyContacted] =
        useState(true);

    const [recipientMode, setRecipientMode] = useState<'paste' | 'csv'>(
        'paste',
    );
    const [rawRecipientsText, setRawRecipientsText] = useState('');
    const [csvFile, setCsvFile] = useState<File | null>(null);
    const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
    const [emailColumn, setEmailColumn] = useState<string>('auto');
    const [businessColumn, setBusinessColumn] = useState<string>('auto');
    const [cityColumn, setCityColumn] = useState<string>('auto');
    const [parsed, setParsed] = useState<ParsedRecipientsResult | null>(null);
    const [parsing, setParsing] = useState(false);

    const [previewFallback, setPreviewFallback] = useState(false);
    const [previewMode, setPreviewMode] = useState<'html' | 'text'>('html');
    const [rightTab, setRightTab] = useState<
        'campaigns' | 'senders' | 'templates' | 'suppressions'
    >('campaigns');

    const [testEmail, setTestEmail] = useState(defaultTestEmail);
    const [sendingTest, setSendingTest] = useState(false);
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [queueing, setQueueing] = useState(false);

    const [senderSheetOpen, setSenderSheetOpen] = useState(false);
    const [editingSender, setEditingSender] = useState<OutreachSender | null>(
        null,
    );
    const [templateSheetOpen, setTemplateSheetOpen] = useState(false);
    const [editingTemplate, setEditingTemplate] =
        useState<OutreachTemplate | null>(null);

    const [newSuppEmail, setNewSuppEmail] = useState('');
    const [newSuppReason, setNewSuppReason] =
        useState<SuppressedEmail['reason']>('manual');
    const [newSuppNotes, setNewSuppNotes] = useState('');
    const [suppFilter, setSuppFilter] = useState('');
    const [addingSupp, setAddingSupp] = useState(false);

    const [focusedField, setFocusedField] = useState<'subject' | 'body'>(
        'body',
    );
    const subjectRef = useRef<HTMLInputElement>(null);
    const bodyRef = useRef<HTMLTextAreaElement>(null);

    const selectedSender =
        senders.find((sender) => sender.id === senderId) ?? defaultSender;

    useEffect(() => {
        if (
            (!senderId || !activeSenders.some((s) => s.id === senderId)) &&
            defaultSender
        ) {
            setSenderId(defaultSender.id);
        }
    }, [activeSenders, defaultSender, senderId]);

    const firstValidRecipient = parsed?.valid[0] ?? null;
    const validCount = parsed?.summary.valid_count ?? 0;
    const estimatedSeconds =
        validCount > 1 ? (validCount - 1) * Number(delaySeconds) : 0;
    const exceedsQuota =
        selectedSender !== null &&
        validCount > 0 &&
        validCount > selectedSender.remaining_today;

    const previewBusiness = previewFallback
        ? null
        : (firstValidRecipient?.business_name ?? 'Smile Craft Dental');
    const previewCity = previewFallback
        ? null
        : (firstValidRecipient?.city ?? 'Davao City');
    const previewTo = previewFallback
        ? 'owner@example-clinic.ph'
        : (firstValidRecipient?.email ?? 'owner@smilecraft.ph');
    const previewSubject = renderOutreachPreviewText(subject, {
        business_name: previewBusiness,
        city: previewCity,
        sender_name: selectedSender?.from_name,
        site_url: siteUrl,
    });
    const previewBody = renderOutreachPreviewText(bodyText, {
        business_name: previewBusiness,
        city: previewCity,
        sender_name: selectedSender?.from_name,
        site_url: siteUrl,
    });
    const safePreviewUrl = isValidHttpUrl(siteUrl)
        ? siteUrl.trim()
        : 'https://folixdesk.com';
    const previewCtaLabel = renderOutreachPreviewText(ctaLabel.trim(), {
        business_name: previewBusiness,
        city: previewCity,
        sender_name: selectedSender?.from_name,
        site_url: safePreviewUrl,
    }).trim();

    const filteredSuppressions = useMemo(() => {
        const q = suppFilter.trim().toLowerCase();
        if (!q) {
            return suppressions;
        }
        return suppressions.filter(
            (row) =>
                row.email.toLowerCase().includes(q) ||
                (row.notes ?? '').toLowerCase().includes(q) ||
                row.reason.toLowerCase().includes(q),
        );
    }, [suppFilter, suppressions]);

    function applyTemplate(templateId: string) {
        const found = templates.find((item) => item.id === templateId);
        if (!found) {
            return;
        }
        setSelectedTemplateId(found.id);
        setSubject(found.subject);
        setBodyText(found.body_text);
        setCtaLabel(found.cta_label ?? '');
        toast.success(`Loaded template "${found.name}".`);
    }

    function insertVariable(variable: string) {
        const token = `{{${variable}}}`;
        if (focusedField === 'subject' && subjectRef.current) {
            const el = subjectRef.current;
            const start = el.selectionStart ?? subject.length;
            const end = el.selectionEnd ?? subject.length;
            const next = `${subject.slice(0, start)}${token}${subject.slice(end)}`;
            setSubject(next);
            requestAnimationFrame(() => {
                el.focus();
                el.setSelectionRange(
                    start + token.length,
                    start + token.length,
                );
            });
            return;
        }

        const el = bodyRef.current;
        if (!el) {
            setBodyText((prev) => `${prev}${token}`);
            return;
        }
        const start = el.selectionStart ?? bodyText.length;
        const end = el.selectionEnd ?? bodyText.length;
        const next = `${bodyText.slice(0, start)}${token}${bodyText.slice(end)}`;
        setBodyText(next);
        requestAnimationFrame(() => {
            el.focus();
            el.setSelectionRange(start + token.length, start + token.length);
        });
    }

    async function handleParseRecipients(skipOverride?: boolean) {
        const skipFlag = skipOverride ?? skipPreviouslyContacted;
        setParsing(true);

        if (recipientMode === 'csv') {
            if (!csvFile) {
                setParsing(false);
                toast.error('Choose a CSV file to parse first.');
                return;
            }
            const formData = new FormData();
            formData.append('csv_file', csvFile);
            formData.append('skip_previously_contacted', skipFlag ? '1' : '0');
            if (emailColumn !== 'auto') {
                formData.append('email_column', emailColumn);
            }
            if (businessColumn !== 'auto') {
                formData.append('business_name_column', businessColumn);
            }
            if (cityColumn !== 'auto') {
                formData.append('city_column', cityColumn);
            }

            const result = await postFormData<ParsedRecipientsResult>(
                parseRecipientsRoute.url(),
                formData,
            );
            setParsing(false);
            if (!result.ok || !result.data) {
                toast.error(result.message ?? 'Could not parse CSV file.');
                return;
            }
            setParsed(result.data);
            setCsvHeaders(result.data.csv_headers ?? []);
            toast.success(
                `Parsed ${result.data.summary.valid_count} deliverable recipient(s).`,
            );
            return;
        }

        const result = await postJson<ParsedRecipientsResult>(
            parseRecipientsRoute.url(),
            {
                raw_text: rawRecipientsText,
                skip_previously_contacted: skipFlag,
            },
        );
        setParsing(false);
        if (!result.ok || !result.data) {
            toast.error(result.message ?? 'Could not parse recipients.');
            return;
        }
        setParsed(result.data);
        toast.success(
            `Parsed ${result.data.summary.valid_count} deliverable recipient(s).`,
        );
    }

    function handleCsvChange(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0] ?? null;
        setCsvFile(file);
        setCsvHeaders([]);
        setEmailColumn('auto');
        setBusinessColumn('auto');
        setCityColumn('auto');
    }

    async function handleSendTest() {
        if (!selectedSender) {
            toast.error('Please add an active sender profile first.');
            return;
        }
        setSendingTest(true);
        const result = await postJson<{ message: string }>(
            sendTestRoute.url(),
            {
                sender_id: selectedSender.id,
                recipient_email: testEmail.trim() || defaultTestEmail,
                subject,
                body_text: bodyText,
                cta_label: ctaLabel.trim() || null,
                sample_business_name: previewBusiness ?? 'Smile Craft Dental',
                sample_city: previewCity ?? 'Davao City',
            },
        );
        setSendingTest(false);
        if (!result.ok) {
            toast.error(result.message ?? 'Could not send test email.');
            return;
        }
        toast.success(result.data?.message ?? 'Test email sent.');
    }

    function handleQueueCampaign() {
        if (!selectedSender || !parsed || parsed.valid.length === 0) {
            return;
        }
        setQueueing(true);
        router.post(
            storeCampaign.url(),
            {
                name: campaignName.trim(),
                sender_id: selectedSender.id,
                template_id: selectedTemplateId || null,
                subject,
                body_text: bodyText,
                cta_label: ctaLabel.trim() || null,
                delay_seconds: Number(delaySeconds),
                skip_previously_contacted: skipPreviouslyContacted,
                recipients: parsed.valid,
            },
            {
                preserveScroll: true,
                onError: (errs) => {
                    const first = Object.values(errs)[0];
                    toast.error(first ?? 'Could not queue campaign.');
                },
                onFinish: () => {
                    setQueueing(false);
                    setConfirmOpen(false);
                },
            },
        );
    }

    function handleSenderSaved(saved: OutreachSender) {
        setSenders((prev) => {
            const cleared = saved.is_default
                ? prev.map((item) => ({ ...item, is_default: false }))
                : prev;
            const exists = cleared.some((item) => item.id === saved.id);
            return exists
                ? cleared.map((item) => (item.id === saved.id ? saved : item))
                : [saved, ...cleared];
        });
        if (saved.is_active && (!senderId || saved.is_default)) {
            setSenderId(saved.id);
        }
    }

    async function handleDeleteSender(sender: OutreachSender) {
        const result = await deleteJson<{ message: string }>(
            destroySender.url(sender.id),
        );
        if (!result.ok) {
            toast.error(result.message ?? 'Could not delete sender.');
            return;
        }
        setSenders((prev) => prev.filter((item) => item.id !== sender.id));
        toast.success(result.data?.message ?? 'Sender deleted.');
    }

    function handleTemplateSaved(saved: OutreachTemplate) {
        setTemplates((prev) => {
            const exists = prev.some((item) => item.id === saved.id);
            return exists
                ? prev.map((item) => (item.id === saved.id ? saved : item))
                : [saved, ...prev];
        });
    }

    async function handleDeleteTemplate(template: OutreachTemplate) {
        const result = await deleteJson<{ message: string }>(
            destroyTemplate.url(template.id),
        );
        if (!result.ok) {
            toast.error(result.message ?? 'Could not delete template.');
            return;
        }
        setTemplates((prev) => prev.filter((item) => item.id !== template.id));
        if (selectedTemplateId === template.id) {
            setSelectedTemplateId('');
        }
        toast.success(result.data?.message ?? 'Template deleted.');
    }

    async function handleAddSuppression(event: FormEvent) {
        event.preventDefault();
        if (!newSuppEmail.trim()) {
            return;
        }
        setAddingSupp(true);
        const result = await postJson<{
            suppression: SuppressedEmail;
            message: string;
        }>(storeSuppression.url(), {
            email: newSuppEmail.trim(),
            reason: newSuppReason,
            notes: newSuppNotes.trim() || null,
        });
        setAddingSupp(false);
        if (!result.ok || !result.data) {
            toast.error(result.message ?? 'Could not suppress email.');
            return;
        }
        const saved = result.data.suppression;
        setSuppressions((prev) => [
            saved,
            ...prev.filter((item) => item.id !== saved.id),
        ]);
        setNewSuppEmail('');
        setNewSuppNotes('');
        toast.success(result.data.message);
    }

    async function handleRemoveSuppression(row: SuppressedEmail) {
        const result = await deleteJson<{ message: string }>(
            destroySuppression.url(row.id),
        );
        if (!result.ok) {
            toast.error(result.message ?? 'Could not remove suppression.');
            return;
        }
        setSuppressions((prev) => prev.filter((item) => item.id !== row.id));
        toast.success(result.data?.message ?? 'Removed from suppression list.');
    }

    return (
        <>
            <Head title="Outreach — Super Admin" />

            <div className="space-y-6 p-4 md:p-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div className="space-y-1">
                        <div className="flex items-center gap-2">
                            <div className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                                <MailPlus className="size-4" />
                            </div>
                            <h1 className="text-2xl font-semibold tracking-tight">
                                Outreach
                            </h1>
                        </div>
                        <p className="text-sm text-muted-foreground">
                            Send short, plain-text-first cold outreach to local
                            Philippine clinics and salons with staggered
                            queueing.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" asChild>
                            <Link href={adminSentMailIndex()}>
                                View Sent Mail
                            </Link>
                        </Button>
                    </div>
                </div>

                {activeSenders.length === 0 && (
                    <Alert>
                        <AlertTriangle className="size-4" />
                        <AlertTitle>No active sender profile</AlertTitle>
                        <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                            <span>
                                Run{' '}
                                <code className="rounded bg-muted px-1 py-0.5 text-xs">
                                    php artisan db:seed
                                    --class=OutreachDefaultsSeeder
                                </code>{' '}
                                or add a sender profile to start queueing
                                campaigns.
                            </span>
                            <Button
                                size="sm"
                                onClick={() => {
                                    setEditingSender(null);
                                    setSenderSheetOpen(true);
                                }}
                            >
                                <Plus className="mr-1.5 size-3.5" />
                                Add Sender
                            </Button>
                        </AlertDescription>
                    </Alert>
                )}

                <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                    <div className="min-w-0 space-y-6 xl:col-span-7">
                        <Card className="border-border/80">
                            <CardHeader className="border-b border-dashed border-border/70 pb-4">
                                <CardTitle className="text-base">
                                    Campaign Composer
                                </CardTitle>
                                <CardDescription>
                                    Choose a sender, load a starter template,
                                    paste or upload recipients, and queue with
                                    safe pacing.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-5 pt-5">
                                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label htmlFor="campaign-name">
                                            Campaign Name
                                        </Label>
                                        <Input
                                            id="campaign-name"
                                            value={campaignName}
                                            onChange={(e) =>
                                                setCampaignName(e.target.value)
                                            }
                                            placeholder="e.g. Davao Clinics — Wave 1"
                                        />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Starter Template</Label>
                                        <Select
                                            value={selectedTemplateId}
                                            onValueChange={applyTemplate}
                                        >
                                            <SelectTrigger className="w-full">
                                                <SelectValue placeholder="Choose template..." />
                                            </SelectTrigger>
                                            <SelectContent collisionPadding={8}>
                                                {templates.map((tpl) => (
                                                    <SelectItem
                                                        key={tpl.id}
                                                        value={tpl.id}
                                                    >
                                                        {tpl.name} (
                                                        {
                                                            TEMPLATE_CATEGORY_LABELS[
                                                                tpl.category
                                                            ]
                                                        }
                                                        )
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <Label>Sender Profile</Label>
                                        {selectedSender && (
                                            <Badge
                                                variant="outline"
                                                className={`tabular-nums ${
                                                    selectedSender.remaining_today ===
                                                    0
                                                        ? 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400'
                                                        : selectedSender.remaining_today <=
                                                            5
                                                          ? 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                                                          : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                                }`}
                                            >
                                                {selectedSender.remaining_today}{' '}
                                                / {selectedSender.daily_limit}{' '}
                                                left today
                                            </Badge>
                                        )}
                                    </div>
                                    <Select
                                        value={senderId}
                                        onValueChange={setSenderId}
                                        disabled={activeSenders.length === 0}
                                    >
                                        <SelectTrigger className="w-full">
                                            <SelectValue placeholder="Select active sender..." />
                                        </SelectTrigger>
                                        <SelectContent collisionPadding={8}>
                                            {activeSenders.map((sender) => (
                                                <SelectItem
                                                    key={sender.id}
                                                    value={sender.id}
                                                >
                                                    {sender.label} —{' '}
                                                    {sender.from_email} (
                                                    {sender.remaining_today}/
                                                    {sender.daily_limit} left)
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    {devMailOverride && (
                                        <p className="text-xs text-muted-foreground">
                                            Non-production mode: sends route
                                            through{' '}
                                            <code className="rounded bg-muted px-1 py-0.5 text-[11px]">
                                                {devMailOverride.from_email ||
                                                    devMailOverride.mailer}
                                            </code>{' '}
                                            ({devMailOverride.mailer}) while
                                            keeping the selected sender&apos;s
                                            Reply-To. Production sends directly
                                            from the selected sender.
                                        </p>
                                    )}
                                </div>

                                <div className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-4">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                                            Message Copy
                                        </span>
                                        <div className="flex flex-wrap gap-1">
                                            {supportedVariables.map(
                                                (variable) => (
                                                    <button
                                                        key={variable}
                                                        type="button"
                                                        onClick={() =>
                                                            insertVariable(
                                                                variable,
                                                            )
                                                        }
                                                        className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:border-emerald-500/40 hover:text-emerald-600 dark:hover:text-emerald-400"
                                                    >
                                                        {`{{${variable}}}`}
                                                    </button>
                                                ),
                                            )}
                                        </div>
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="outreach-subject">
                                            Subject
                                        </Label>
                                        <Input
                                            ref={subjectRef}
                                            id="outreach-subject"
                                            value={subject}
                                            onFocus={() =>
                                                setFocusedField('subject')
                                            }
                                            onChange={(e) =>
                                                setSubject(e.target.value)
                                            }
                                            maxLength={200}
                                            placeholder="Quick tool for {{business_name}}"
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="outreach-body">
                                            Plain-Text Body
                                        </Label>
                                        <Textarea
                                            ref={bodyRef}
                                            id="outreach-body"
                                            rows={8}
                                            value={bodyText}
                                            onFocus={() =>
                                                setFocusedField('body')
                                            }
                                            onChange={(e) =>
                                                setBodyText(e.target.value)
                                            }
                                            className="font-mono text-xs leading-relaxed"
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <Label htmlFor="outreach-cta-label">
                                            CTA Button Label (optional)
                                        </Label>
                                        <Input
                                            id="outreach-cta-label"
                                            value={ctaLabel}
                                            onChange={(e) =>
                                                setCtaLabel(e.target.value)
                                            }
                                            maxLength={80}
                                            placeholder="Try Free for 30 Days"
                                        />
                                        <p className="text-[11px] text-muted-foreground">
                                            Renders one clean emerald button
                                            linking to{' '}
                                            <code>{`{{site_url}}`}</code>. Leave
                                            blank to send link-only without a
                                            button.
                                        </p>
                                    </div>
                                </div>

                                <div className="space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <Label className="text-sm font-medium">
                                            Recipients
                                        </Label>
                                        <div className="flex items-center gap-2">
                                            <Switch
                                                id="skip-contacted"
                                                checked={
                                                    skipPreviouslyContacted
                                                }
                                                onCheckedChange={(checked) => {
                                                    setSkipPreviouslyContacted(
                                                        checked,
                                                    );
                                                    if (parsed) {
                                                        void handleParseRecipients(
                                                            checked,
                                                        );
                                                    }
                                                }}
                                            />
                                            <Label
                                                htmlFor="skip-contacted"
                                                className="cursor-pointer text-xs font-normal text-muted-foreground"
                                            >
                                                Skip previously contacted
                                            </Label>
                                        </div>
                                    </div>

                                    <Tabs
                                        value={recipientMode}
                                        onValueChange={(value) =>
                                            setRecipientMode(
                                                value as 'paste' | 'csv',
                                            )
                                        }
                                    >
                                        <TabsList className="w-full sm:w-auto">
                                            <TabsTrigger value="paste">
                                                Paste List
                                            </TabsTrigger>
                                            <TabsTrigger value="csv">
                                                <FileSpreadsheet className="mr-1.5 size-3.5" />
                                                Upload CSV
                                            </TabsTrigger>
                                        </TabsList>

                                        <TabsContent
                                            value="paste"
                                            className="mt-3 space-y-2.5"
                                        >
                                            <Textarea
                                                rows={6}
                                                value={rawRecipientsText}
                                                onChange={(e) =>
                                                    setRawRecipientsText(
                                                        e.target.value,
                                                    )
                                                }
                                                placeholder={
                                                    'hello@smilecraft.ph, Smile Craft Dental, Davao City\nGlow Salon <owner@glowsalon.ph>, Cebu City\nfrontdesk@pawcare.ph'
                                                }
                                                className="font-mono text-xs leading-relaxed"
                                            />
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <p className="text-xs text-muted-foreground">
                                                    Accepts <code>email</code>,{' '}
                                                    <code>
                                                        email, Business, City
                                                    </code>
                                                    , or{' '}
                                                    <code>
                                                        Name &lt;email&gt;
                                                    </code>
                                                    .
                                                </p>
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    disabled={
                                                        parsing ||
                                                        rawRecipientsText.trim() ===
                                                            ''
                                                    }
                                                    onClick={() =>
                                                        void handleParseRecipients()
                                                    }
                                                >
                                                    {parsing && (
                                                        <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                                                    )}
                                                    Parse Recipients
                                                </Button>
                                            </div>
                                        </TabsContent>

                                        <TabsContent
                                            value="csv"
                                            className="mt-3 space-y-3"
                                        >
                                            <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
                                                <div className="min-w-0 space-y-1">
                                                    <p className="truncate text-sm font-medium">
                                                        {csvFile
                                                            ? csvFile.name
                                                            : 'Choose a .csv or .txt file'}
                                                    </p>
                                                    <p className="text-xs text-muted-foreground">
                                                        Columns are
                                                        auto-detected; you can
                                                        override mapping after
                                                        parsing.
                                                    </p>
                                                </div>
                                                <div className="flex shrink-0 items-center gap-2">
                                                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium shadow-2xs hover:bg-muted/50">
                                                        <Upload className="size-3.5" />
                                                        Browse
                                                        <input
                                                            type="file"
                                                            accept=".csv,.txt,text/csv"
                                                            className="hidden"
                                                            onChange={
                                                                handleCsvChange
                                                            }
                                                        />
                                                    </label>
                                                    <Button
                                                        type="button"
                                                        variant="secondary"
                                                        size="sm"
                                                        disabled={
                                                            parsing || !csvFile
                                                        }
                                                        onClick={() =>
                                                            void handleParseRecipients()
                                                        }
                                                    >
                                                        {parsing && (
                                                            <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                                                        )}
                                                        Parse CSV
                                                    </Button>
                                                </div>
                                            </div>

                                            {csvHeaders.length > 0 && (
                                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                                    <div className="space-y-1">
                                                        <Label className="text-xs">
                                                            Email Column
                                                        </Label>
                                                        <Select
                                                            value={emailColumn}
                                                            onValueChange={
                                                                setEmailColumn
                                                            }
                                                        >
                                                            <SelectTrigger className="w-full">
                                                                <SelectValue />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                <SelectItem value="auto">
                                                                    Auto-detect
                                                                </SelectItem>
                                                                {csvHeaders.map(
                                                                    (h, i) => (
                                                                        <SelectItem
                                                                            key={`${h}-${i}`}
                                                                            value={String(
                                                                                i,
                                                                            )}
                                                                        >
                                                                            {h}
                                                                        </SelectItem>
                                                                    ),
                                                                )}
                                                            </SelectContent>
                                                        </Select>
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label className="text-xs">
                                                            Business Name
                                                        </Label>
                                                        <Select
                                                            value={
                                                                businessColumn
                                                            }
                                                            onValueChange={
                                                                setBusinessColumn
                                                            }
                                                        >
                                                            <SelectTrigger className="w-full">
                                                                <SelectValue />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                <SelectItem value="auto">
                                                                    Auto-detect
                                                                </SelectItem>
                                                                {csvHeaders.map(
                                                                    (h, i) => (
                                                                        <SelectItem
                                                                            key={`${h}-${i}`}
                                                                            value={String(
                                                                                i,
                                                                            )}
                                                                        >
                                                                            {h}
                                                                        </SelectItem>
                                                                    ),
                                                                )}
                                                            </SelectContent>
                                                        </Select>
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label className="text-xs">
                                                            City
                                                        </Label>
                                                        <Select
                                                            value={cityColumn}
                                                            onValueChange={
                                                                setCityColumn
                                                            }
                                                        >
                                                            <SelectTrigger className="w-full">
                                                                <SelectValue />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                <SelectItem value="auto">
                                                                    Auto-detect
                                                                </SelectItem>
                                                                {csvHeaders.map(
                                                                    (h, i) => (
                                                                        <SelectItem
                                                                            key={`${h}-${i}`}
                                                                            value={String(
                                                                                i,
                                                                            )}
                                                                        >
                                                                            {h}
                                                                        </SelectItem>
                                                                    ),
                                                                )}
                                                            </SelectContent>
                                                        </Select>
                                                    </div>
                                                </div>
                                            )}
                                        </TabsContent>
                                    </Tabs>

                                    {parsed && (
                                        <div className="space-y-2.5 rounded-xl border border-border/70 bg-card p-3.5">
                                            <div className="flex flex-wrap gap-1.5 tabular-nums">
                                                <Badge
                                                    variant="outline"
                                                    className="border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                                >
                                                    Valid:{' '}
                                                    {parsed.summary.valid_count}
                                                </Badge>
                                                <Badge variant="outline">
                                                    Duplicates:{' '}
                                                    {
                                                        parsed.summary
                                                            .duplicate_count
                                                    }
                                                </Badge>
                                                <Badge
                                                    variant="outline"
                                                    className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                                >
                                                    Suppressed:{' '}
                                                    {
                                                        parsed.summary
                                                            .suppressed_count
                                                    }
                                                </Badge>
                                                <Badge
                                                    variant="outline"
                                                    className="border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                                                >
                                                    Already Contacted:{' '}
                                                    {
                                                        parsed.summary
                                                            .already_contacted_count
                                                    }
                                                </Badge>
                                                <Badge
                                                    variant="outline"
                                                    className="border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                                                >
                                                    Invalid:{' '}
                                                    {
                                                        parsed.summary
                                                            .invalid_count
                                                    }
                                                </Badge>
                                            </div>
                                            {parsed.valid.length > 0 && (
                                                <div className="max-h-32 space-y-1 overflow-y-auto border-t border-dashed border-border/70 pt-2 text-xs">
                                                    {parsed.valid
                                                        .slice(0, 8)
                                                        .map((row) => (
                                                            <div
                                                                key={row.email}
                                                                className="flex items-center justify-between gap-2 text-muted-foreground"
                                                            >
                                                                <span className="truncate font-mono text-foreground">
                                                                    {row.email}
                                                                </span>
                                                                <span className="truncate">
                                                                    {[
                                                                        row.business_name,
                                                                        row.city,
                                                                    ]
                                                                        .filter(
                                                                            Boolean,
                                                                        )
                                                                        .join(
                                                                            ' · ',
                                                                        ) ||
                                                                        '—'}
                                                                </span>
                                                            </div>
                                                        ))}
                                                    {parsed.valid.length >
                                                        8 && (
                                                        <p className="text-[11px] text-muted-foreground">
                                                            +
                                                            {parsed.valid
                                                                .length -
                                                                8}{' '}
                                                            more recipient(s)
                                                        </p>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>

                                <div className="space-y-3 border-t border-dashed border-border/70 pt-4">
                                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                        <div className="space-y-1.5">
                                            <Label>Pacing Interval</Label>
                                            <Select
                                                value={delaySeconds}
                                                onValueChange={setDelaySeconds}
                                            >
                                                <SelectTrigger className="w-full">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent
                                                    collisionPadding={8}
                                                >
                                                    {PACING_OPTIONS.map(
                                                        (opt) => (
                                                            <SelectItem
                                                                key={opt.value}
                                                                value={String(
                                                                    opt.value,
                                                                )}
                                                            >
                                                                {opt.label}
                                                            </SelectItem>
                                                        ),
                                                    )}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="flex flex-col justify-end rounded-lg border border-border/70 bg-muted/25 px-3 py-2">
                                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                <Clock className="size-3.5" />
                                                Estimated Send Window
                                            </div>
                                            <p className="text-sm font-semibold tabular-nums">
                                                {validCount > 0
                                                    ? `~${formatDuration(estimatedSeconds)}`
                                                    : 'Parse recipients to calculate'}
                                            </p>
                                        </div>
                                    </div>

                                    {exceedsQuota && selectedSender && (
                                        <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200">
                                            <AlertTriangle className="size-4" />
                                            <AlertDescription className="text-xs">
                                                This list has {validCount}{' '}
                                                recipients, exceeding{' '}
                                                <strong>
                                                    {selectedSender.label}
                                                </strong>
                                                &apos;s remaining 24h cap (
                                                {selectedSender.remaining_today}
                                                ). Recipients past the cap will
                                                be skipped safely at send time.
                                            </AlertDescription>
                                        </Alert>
                                    )}

                                    <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
                                        <div className="flex items-center gap-2">
                                            <Input
                                                type="email"
                                                value={testEmail}
                                                onChange={(e) =>
                                                    setTestEmail(e.target.value)
                                                }
                                                placeholder={defaultTestEmail}
                                                className="h-9 w-full sm:w-52"
                                            />
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="h-9 shrink-0"
                                                disabled={
                                                    sendingTest ||
                                                    !selectedSender
                                                }
                                                onClick={() =>
                                                    void handleSendTest()
                                                }
                                            >
                                                {sendingTest ? (
                                                    <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                                                ) : (
                                                    <Send className="mr-1.5 size-3.5" />
                                                )}
                                                Send Test
                                            </Button>
                                        </div>
                                        <Button
                                            type="button"
                                            disabled={
                                                queueing ||
                                                !selectedSender ||
                                                validCount === 0 ||
                                                campaignName.trim() === ''
                                            }
                                            onClick={() => setConfirmOpen(true)}
                                            className="bg-emerald-600 text-white hover:bg-emerald-700"
                                        >
                                            <MailCheck className="mr-1.5 size-4" />
                                            Queue Campaign ({validCount})
                                        </Button>
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    <div className="min-w-0 space-y-6 xl:col-span-5">
                        <Card className="border-border/80">
                            <CardHeader className="flex flex-col gap-3 border-b border-dashed border-border/70 pb-3 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <CardTitle className="text-sm font-semibold">
                                        Live Email Preview
                                    </CardTitle>
                                    <CardDescription className="text-xs">
                                        Light-mode minimal HTML + plain-text
                                        fallback (zero trackers).
                                    </CardDescription>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                    <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPreviewMode('html')
                                            }
                                            className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                                                previewMode === 'html'
                                                    ? 'bg-background text-foreground shadow-2xs'
                                                    : 'text-muted-foreground hover:text-foreground'
                                            }`}
                                        >
                                            HTML
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPreviewMode('text')
                                            }
                                            className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                                                previewMode === 'text'
                                                    ? 'bg-background text-foreground shadow-2xs'
                                                    : 'text-muted-foreground hover:text-foreground'
                                            }`}
                                        >
                                            Plain text
                                        </button>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 px-2 text-xs"
                                        onClick={() =>
                                            setPreviewFallback((prev) => !prev)
                                        }
                                    >
                                        {previewFallback
                                            ? 'Show Sample'
                                            : 'Test Fallback'}
                                    </Button>
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-3 pt-4">
                                <div className="space-y-1 rounded-lg border border-border/60 bg-muted/25 p-3 text-xs">
                                    <div className="flex gap-2">
                                        <span className="w-14 shrink-0 text-muted-foreground">
                                            From
                                        </span>
                                        <span className="truncate font-medium">
                                            {selectedSender
                                                ? `${selectedSender.from_name} <${selectedSender.from_email}>`
                                                : 'No sender selected'}
                                        </span>
                                    </div>
                                    <div className="flex gap-2">
                                        <span className="w-14 shrink-0 text-muted-foreground">
                                            To
                                        </span>
                                        <span className="truncate font-mono">
                                            {previewTo}
                                        </span>
                                    </div>
                                    <div className="flex gap-2">
                                        <span className="w-14 shrink-0 text-muted-foreground">
                                            Subject
                                        </span>
                                        <span className="truncate font-semibold">
                                            {previewSubject || '(No subject)'}
                                        </span>
                                    </div>
                                </div>
                                {previewMode === 'html' ? (
                                    <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 bg-white p-5 font-sans text-[14px] leading-[1.55] text-slate-800 shadow-2xs">
                                        {renderSafeHtmlPreviewParagraphs(
                                            previewBody,
                                        )}
                                        {previewCtaLabel !== '' && (
                                            <div className="mt-5 mb-2">
                                                <a
                                                    href={safePreviewUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-block rounded-[8px] bg-[#059669] px-[18px] py-[10px] text-[14px] leading-[1.4] font-semibold text-white no-underline hover:bg-[#047857]"
                                                >
                                                    {previewCtaLabel}
                                                </a>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="max-h-80 overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-slate-800 shadow-2xs">
                                        {previewBody ||
                                            'Start typing your message...'}
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        <Card className="border-border/80">
                            <Tabs
                                value={rightTab}
                                onValueChange={(value) =>
                                    setRightTab(value as typeof rightTab)
                                }
                            >
                                <CardHeader className="border-b border-dashed border-border/70 pb-3">
                                    <TabsList className="grid w-full grid-cols-4">
                                        <TabsTrigger
                                            value="campaigns"
                                            className="text-xs"
                                        >
                                            Campaigns
                                        </TabsTrigger>
                                        <TabsTrigger
                                            value="senders"
                                            className="text-xs"
                                        >
                                            Senders
                                        </TabsTrigger>
                                        <TabsTrigger
                                            value="templates"
                                            className="text-xs"
                                        >
                                            Templates
                                        </TabsTrigger>
                                        <TabsTrigger
                                            value="suppressions"
                                            className="text-xs"
                                        >
                                            Suppressed
                                        </TabsTrigger>
                                    </TabsList>
                                </CardHeader>

                                <CardContent className="pt-4">
                                    <TabsContent
                                        value="campaigns"
                                        className="mt-0 space-y-2.5"
                                    >
                                        {campaigns.length === 0 ? (
                                            <p className="py-8 text-center text-xs text-muted-foreground">
                                                No outreach campaigns yet. Queue
                                                your first batch on the left.
                                            </p>
                                        ) : (
                                            campaigns.map((camp) => (
                                                <Link
                                                    key={camp.id}
                                                    href={showCampaign(camp.id)}
                                                    className="block rounded-lg border border-border/70 p-3 transition-colors hover:border-emerald-500/40 hover:bg-muted/35"
                                                >
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <p className="truncate text-sm font-medium">
                                                                {camp.name}
                                                            </p>
                                                            <p className="truncate text-xs text-muted-foreground">
                                                                {
                                                                    camp.sender_label
                                                                }{' '}
                                                                ·{' '}
                                                                {formatDateTime(
                                                                    camp.created_at,
                                                                )}
                                                            </p>
                                                        </div>
                                                        <Badge
                                                            variant="outline"
                                                            className={`shrink-0 capitalize ${campaignStatusBadgeClass(camp.status)}`}
                                                        >
                                                            {camp.status}
                                                        </Badge>
                                                    </div>
                                                    <div className="mt-2.5 flex items-center gap-2">
                                                        <Progress
                                                            value={camp.percent}
                                                            className="h-1.5 flex-1 bg-muted [&>[data-slot=progress-indicator]]:bg-emerald-500"
                                                        />
                                                        <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                                                            {camp.sent_count}/
                                                            {camp.total_count}
                                                        </span>
                                                        <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                                                    </div>
                                                </Link>
                                            ))
                                        )}
                                    </TabsContent>

                                    <TabsContent
                                        value="senders"
                                        className="mt-0 space-y-3"
                                    >
                                        <div className="flex items-center justify-between">
                                            <p className="text-xs text-muted-foreground">
                                                {senders.length} sender
                                                profile(s)
                                            </p>
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() => {
                                                    setEditingSender(null);
                                                    setSenderSheetOpen(true);
                                                }}
                                            >
                                                <Plus className="mr-1.5 size-3.5" />
                                                Add Sender
                                            </Button>
                                        </div>
                                        <div className="space-y-2.5">
                                            {senders.map((sender) => (
                                                <div
                                                    key={sender.id}
                                                    className="rounded-lg border border-border/70 p-3"
                                                >
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <div className="flex items-center gap-1.5">
                                                                <p className="truncate text-sm font-medium">
                                                                    {
                                                                        sender.label
                                                                    }
                                                                </p>
                                                                {sender.is_default && (
                                                                    <Star className="size-3.5 fill-emerald-500 text-emerald-500" />
                                                                )}
                                                            </div>
                                                            <p className="truncate font-mono text-xs text-muted-foreground">
                                                                {
                                                                    sender.from_email
                                                                }
                                                            </p>
                                                        </div>
                                                        <div className="flex shrink-0 items-center gap-1">
                                                            <Button
                                                                size="icon"
                                                                variant="ghost"
                                                                className="size-7"
                                                                onClick={() => {
                                                                    setEditingSender(
                                                                        sender,
                                                                    );
                                                                    setSenderSheetOpen(
                                                                        true,
                                                                    );
                                                                }}
                                                            >
                                                                <Pencil className="size-3.5" />
                                                            </Button>
                                                            <Button
                                                                size="icon"
                                                                variant="ghost"
                                                                className="size-7 text-muted-foreground hover:text-destructive"
                                                                onClick={() =>
                                                                    void handleDeleteSender(
                                                                        sender,
                                                                    )
                                                                }
                                                            >
                                                                <Trash2 className="size-3.5" />
                                                            </Button>
                                                        </div>
                                                    </div>
                                                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                                        <Badge
                                                            variant="outline"
                                                            className="text-[10px]"
                                                        >
                                                            {sender.mailer_mode ===
                                                            'custom_smtp'
                                                                ? 'Custom SMTP'
                                                                : 'Default SMTP'}
                                                        </Badge>
                                                        <span className="tabular-nums">
                                                            {
                                                                sender.sent_last_24h
                                                            }{' '}
                                                            /{' '}
                                                            {sender.daily_limit}{' '}
                                                            used (24h)
                                                        </span>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </TabsContent>

                                    <TabsContent
                                        value="templates"
                                        className="mt-0 space-y-3"
                                    >
                                        <div className="flex items-center justify-between">
                                            <p className="text-xs text-muted-foreground">
                                                {templates.length} starter
                                                template(s)
                                            </p>
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() => {
                                                    setEditingTemplate(null);
                                                    setTemplateSheetOpen(true);
                                                }}
                                            >
                                                <Plus className="mr-1.5 size-3.5" />
                                                New Template
                                            </Button>
                                        </div>
                                        <div className="space-y-2.5">
                                            {templates.map((tpl) => (
                                                <div
                                                    key={tpl.id}
                                                    className="rounded-lg border border-border/70 p-3"
                                                >
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <p className="truncate text-sm font-medium">
                                                                {tpl.name}
                                                            </p>
                                                            <p className="truncate text-xs text-muted-foreground">
                                                                {tpl.subject}
                                                            </p>
                                                        </div>
                                                        <div className="flex shrink-0 items-center gap-1">
                                                            <Button
                                                                size="sm"
                                                                variant="secondary"
                                                                className="h-7 text-xs"
                                                                onClick={() =>
                                                                    applyTemplate(
                                                                        tpl.id,
                                                                    )
                                                                }
                                                            >
                                                                Use
                                                            </Button>
                                                            <Button
                                                                size="icon"
                                                                variant="ghost"
                                                                className="size-7"
                                                                onClick={() => {
                                                                    setEditingTemplate(
                                                                        tpl,
                                                                    );
                                                                    setTemplateSheetOpen(
                                                                        true,
                                                                    );
                                                                }}
                                                            >
                                                                <Pencil className="size-3.5" />
                                                            </Button>
                                                            <Button
                                                                size="icon"
                                                                variant="ghost"
                                                                className="size-7 text-muted-foreground hover:text-destructive"
                                                                onClick={() =>
                                                                    void handleDeleteTemplate(
                                                                        tpl,
                                                                    )
                                                                }
                                                            >
                                                                <Trash2 className="size-3.5" />
                                                            </Button>
                                                        </div>
                                                    </div>
                                                    <div className="mt-2">
                                                        <Badge
                                                            variant="outline"
                                                            className="text-[10px]"
                                                        >
                                                            {
                                                                TEMPLATE_CATEGORY_LABELS[
                                                                    tpl.category
                                                                ]
                                                            }
                                                        </Badge>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </TabsContent>

                                    <TabsContent
                                        value="suppressions"
                                        className="mt-0 space-y-3"
                                    >
                                        <form
                                            onSubmit={handleAddSuppression}
                                            className="space-y-2 rounded-lg border border-dashed border-border p-3"
                                        >
                                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                                <Input
                                                    type="email"
                                                    value={newSuppEmail}
                                                    onChange={(e) =>
                                                        setNewSuppEmail(
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder="email@domain.com"
                                                    className="h-8 text-xs sm:col-span-2"
                                                    required
                                                />
                                                <Select
                                                    value={newSuppReason}
                                                    onValueChange={(value) =>
                                                        setNewSuppReason(
                                                            value as SuppressedEmail['reason'],
                                                        )
                                                    }
                                                >
                                                    <SelectTrigger className="h-8 w-full text-xs">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {Object.entries(
                                                            SUPPRESSION_REASON_LABELS,
                                                        ).map(([val, text]) => (
                                                            <SelectItem
                                                                key={val}
                                                                value={val}
                                                            >
                                                                {text}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>
                                            <div className="flex gap-2">
                                                <Input
                                                    value={newSuppNotes}
                                                    onChange={(e) =>
                                                        setNewSuppNotes(
                                                            e.target.value,
                                                        )
                                                    }
                                                    placeholder="Optional note..."
                                                    className="h-8 text-xs"
                                                />
                                                <Button
                                                    type="submit"
                                                    size="sm"
                                                    className="h-8 shrink-0"
                                                    disabled={addingSupp}
                                                >
                                                    <ShieldBan className="mr-1.5 size-3.5" />
                                                    Suppress
                                                </Button>
                                            </div>
                                        </form>

                                        <Input
                                            value={suppFilter}
                                            onChange={(e) =>
                                                setSuppFilter(e.target.value)
                                            }
                                            placeholder="Filter suppressed emails..."
                                            className="h-8 text-xs"
                                        />

                                        <div className="max-h-64 space-y-2 overflow-y-auto">
                                            {filteredSuppressions.length ===
                                            0 ? (
                                                <p className="py-4 text-center text-xs text-muted-foreground">
                                                    No suppressed emails.
                                                </p>
                                            ) : (
                                                filteredSuppressions.map(
                                                    (row) => (
                                                        <div
                                                            key={row.id}
                                                            className="flex items-center justify-between gap-2 rounded-lg border border-border/70 px-3 py-2 text-xs"
                                                        >
                                                            <div className="min-w-0">
                                                                <p className="truncate font-mono">
                                                                    {row.email}
                                                                </p>
                                                                <p className="truncate text-[11px] text-muted-foreground">
                                                                    {
                                                                        SUPPRESSION_REASON_LABELS[
                                                                            row
                                                                                .reason
                                                                        ]
                                                                    }
                                                                    {row.notes
                                                                        ? ` · ${row.notes}`
                                                                        : ''}
                                                                </p>
                                                            </div>
                                                            <Button
                                                                size="icon"
                                                                variant="ghost"
                                                                className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                                                                onClick={() =>
                                                                    void handleRemoveSuppression(
                                                                        row,
                                                                    )
                                                                }
                                                            >
                                                                <Trash2 className="size-3.5" />
                                                            </Button>
                                                        </div>
                                                    ),
                                                )
                                            )}
                                        </div>
                                    </TabsContent>
                                </CardContent>
                            </Tabs>
                        </Card>
                    </div>
                </div>
            </div>

            <SenderSheet
                open={senderSheetOpen}
                onOpenChange={setSenderSheetOpen}
                sender={editingSender}
                onSaved={handleSenderSaved}
            />

            <TemplateSheet
                open={templateSheetOpen}
                onOpenChange={setTemplateSheetOpen}
                template={editingTemplate}
                supportedVariables={supportedVariables}
                onSaved={handleTemplateSaved}
            />

            <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Queue Outreach Campaign?
                        </AlertDialogTitle>
                        <AlertDialogDescription asChild>
                            <div className="space-y-2 text-sm text-muted-foreground">
                                <p>
                                    You are about to queue{' '}
                                    <strong className="text-foreground">
                                        {validCount} email(s)
                                    </strong>{' '}
                                    via{' '}
                                    <strong className="text-foreground">
                                        {selectedSender?.label}
                                    </strong>{' '}
                                    ({selectedSender?.from_email}).
                                </p>
                                <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/30 p-3 text-xs tabular-nums">
                                    <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
                                    <span>
                                        Pacing: every{' '}
                                        <strong>{delaySeconds}s</strong> · Est.
                                        duration:{' '}
                                        <strong>
                                            ~{formatDuration(estimatedSeconds)}
                                        </strong>
                                    </span>
                                </div>
                            </div>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={queueing}>
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            disabled={queueing}
                            onClick={(event) => {
                                event.preventDefault();
                                handleQueueCampaign();
                            }}
                            className="bg-emerald-600 text-white hover:bg-emerald-700"
                        >
                            {queueing && (
                                <Loader2 className="mr-2 size-4 animate-spin" />
                            )}
                            Queue {validCount} Email(s)
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
