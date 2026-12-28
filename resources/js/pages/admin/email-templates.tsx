import { Head, router, setLayoutProps } from '@inertiajs/react';
import {
    AlertTriangle,
    Check,
    Image as ImageIcon,
    Laptop,
    Loader2,
    Lock,
    Mail,
    Monitor,
    Pencil,
    RefreshCw,
    RotateCcw,
    Save,
    Search,
    Send,
    Smartphone,
    Tablet,
    X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { index as adminEmailTemplatesIndex } from '@/actions/App/Http/Controllers/Admin/AdminEmailTemplateController';
import { index as adminIndex } from '@/actions/App/Http/Controllers/Admin/AdminOrganizationController';
import InputError from '@/components/input-error';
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
import { Card, CardContent } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { postJson } from '@/lib/csrf-fetch';
import { cn } from '@/lib/utils';

type LogoMode = 'folix' | 'folix_icon' | 'organization' | 'none';

type TemplateDraft = {
    subject: string;
    greeting: string;
    body_markdown: string;
    cta_label: string;
    footer_markdown: string;
    logo_mode: LogoMode;
    is_enabled: boolean;
};

type EmailTemplateItem = {
    key: string;
    name: string;
    category: string;
    description: string;
    recipientType: string;
    isRequired: boolean;
    hasCta: boolean;
    supportsOrgLogo: boolean;
    allowedVariables: Record<string, string>;
    sampleVariables: Record<string, string>;
    defaults: {
        subject: string;
        greeting: string;
        body_markdown: string;
        cta_label: string;
        footer_markdown: string;
        logo_mode: LogoMode;
    };
    replyToPreview: string | null;
    subject: string;
    greeting: string;
    body_markdown: string;
    cta_label: string;
    footer_markdown: string;
    logo_mode: LogoMode;
    is_enabled: boolean;
    isCustomized: boolean;
    updatedAt: string | null;
    updatedBy: {
        id: number;
        name: string;
        email: string;
    } | null;
};

type PreviewPayload = {
    subject: string;
    html: string;
    unknown_variables: string[];
    logo_mode?: LogoMode;
    logo_fallback_active?: boolean;
};

type AdminEmailTemplatesProps = {
    templates: EmailTemplateItem[];
    initialSelectedKey: string;
    initialPreview: PreviewPayload;
    defaultTestEmail: string;
    fromAddress: string;
    fromName: string;
};

type EditableFieldKey =
    'subject' | 'greeting' | 'body_markdown' | 'cta_label' | 'footer_markdown';

type PreviewPreset = {
    id: 'mobile_s' | 'mobile' | 'tablet' | 'desktop' | 'wide';
    label: string;
    widthPx: number;
    icon: typeof Smartphone;
};

const PREVIEW_PRESETS: PreviewPreset[] = [
    { id: 'mobile_s', label: '320px', widthPx: 320, icon: Smartphone },
    { id: 'mobile', label: '375px', widthPx: 375, icon: Smartphone },
    { id: 'tablet', label: '480px', widthPx: 480, icon: Tablet },
    { id: 'desktop', label: '600px', widthPx: 600, icon: Monitor },
    { id: 'wide', label: '720px', widthPx: 720, icon: Laptop },
];

function draftFromTemplate(item: EmailTemplateItem): TemplateDraft {
    return {
        subject: item.subject,
        greeting: item.greeting,
        body_markdown: item.body_markdown,
        cta_label: item.cta_label,
        footer_markdown: item.footer_markdown,
        logo_mode: item.logo_mode,
        is_enabled: item.is_enabled,
    };
}

function draftsMatch(a: TemplateDraft, b: TemplateDraft): boolean {
    return (
        a.subject === b.subject &&
        a.greeting === b.greeting &&
        a.body_markdown === b.body_markdown &&
        a.cta_label === b.cta_label &&
        a.footer_markdown === b.footer_markdown &&
        a.logo_mode === b.logo_mode &&
        a.is_enabled === b.is_enabled
    );
}

function interpolateSample(
    text: string,
    sampleVariables: Record<string, string>,
): string {
    return text.replace(
        /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g,
        (match, token: string) =>
            token in sampleVariables ? sampleVariables[token] : match,
    );
}

function logoModeLabel(mode: LogoMode, fallbackActive: boolean): string {
    if (mode === 'none') {
        return 'Text Only';
    }
    if (mode === 'folix_icon') {
        return 'Folix Icon';
    }
    if (mode === 'organization') {
        return fallbackActive
            ? 'Business Logo → Folix Fallback'
            : 'Business Logo';
    }
    return 'Folix Wordmark';
}

export default function AdminEmailTemplates({
    templates,
    initialSelectedKey,
    initialPreview,
    defaultTestEmail,
    fromAddress,
    fromName,
}: AdminEmailTemplatesProps) {
    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                { title: 'Super Admin', href: adminIndex().url },
                {
                    title: 'Email Templates',
                    href: adminEmailTemplatesIndex().url,
                },
            ],
        });
    }, []);

    const [searchQuery, setSearchQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [selectedKey, setSelectedKey] = useState<string>(initialSelectedKey);
    const [previewPresetId, setPreviewPresetId] =
        useState<PreviewPreset['id']>('desktop');
    const [simulateBusinessLogo, setSimulateBusinessLogo] = useState(true);
    const [editorSheetOpen, setEditorSheetOpen] = useState(false);

    const selectedTemplate = useMemo(
        () =>
            templates.find((item) => item.key === selectedKey) ??
            templates[0] ??
            null,
        [templates, selectedKey],
    );

    const activePreset = useMemo(
        () =>
            PREVIEW_PRESETS.find((p) => p.id === previewPresetId) ??
            PREVIEW_PRESETS[3],
        [previewPresetId],
    );

    const [draft, setDraft] = useState<TemplateDraft>(() =>
        selectedTemplate
            ? draftFromTemplate(selectedTemplate)
            : {
                  subject: '',
                  greeting: '',
                  body_markdown: '',
                  cta_label: '',
                  footer_markdown: '',
                  logo_mode: 'folix',
                  is_enabled: true,
              },
    );

    const [formErrors, setFormErrors] = useState<Record<string, string>>({});
    const [isSaving, setIsSaving] = useState(false);
    const [isResetting, setIsResetting] = useState(false);
    const [resetDialogOpen, setResetDialogOpen] = useState(false);

    const [testDialogOpen, setTestDialogOpen] = useState(false);
    const [testRecipient, setTestRecipient] = useState(defaultTestEmail);
    const [testError, setTestError] = useState<string | null>(null);
    const [isSendingTest, setIsSendingTest] = useState(false);

    const [previewSubject, setPreviewSubject] = useState(
        initialPreview.subject,
    );
    const [previewHtml, setPreviewHtml] = useState(initialPreview.html);
    const [unknownVariables, setUnknownVariables] = useState<string[]>(
        initialPreview.unknown_variables,
    );
    const [logoFallbackActive, setLogoFallbackActive] = useState(
        Boolean(initialPreview.logo_fallback_active),
    );
    const [isPreviewLoading, setIsPreviewLoading] = useState(false);

    const lastFocusedFieldRef = useRef<EditableFieldKey>('body_markdown');
    const fieldRefs = useRef<
        Partial<
            Record<
                EditableFieldKey,
                HTMLInputElement | HTMLTextAreaElement | null
            >
        >
    >({});
    const previewRequestIdRef = useRef(0);

    const categories = useMemo(() => {
        const set = new Set<string>();
        templates.forEach((t) => set.add(t.category));
        return Array.from(set);
    }, [templates]);

    const filteredTemplates = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();

        return templates.filter((item) => {
            if (categoryFilter !== 'all' && item.category !== categoryFilter) {
                return false;
            }
            if (!q) {
                return true;
            }
            return (
                item.name.toLowerCase().includes(q) ||
                item.category.toLowerCase().includes(q) ||
                item.description.toLowerCase().includes(q) ||
                item.recipientType.toLowerCase().includes(q) ||
                item.key.toLowerCase().includes(q)
            );
        });
    }, [templates, searchQuery, categoryFilter]);

    const isDirty = useMemo(() => {
        if (!selectedTemplate) {
            return false;
        }
        return !draftsMatch(draft, draftFromTemplate(selectedTemplate));
    }, [draft, selectedTemplate]);

    const fetchPreview = useCallback(
        async (
            templateKey: string,
            currentDraft: TemplateDraft,
            simulateLogo: boolean,
        ) => {
            const requestId = ++previewRequestIdRef.current;
            setIsPreviewLoading(true);

            const result = await postJson<PreviewPayload>(
                `/admin/email-templates/${encodeURIComponent(templateKey)}/preview`,
                {
                    subject: currentDraft.subject,
                    greeting: currentDraft.greeting,
                    body_markdown: currentDraft.body_markdown,
                    cta_label: currentDraft.cta_label,
                    footer_markdown: currentDraft.footer_markdown,
                    logo_mode: currentDraft.logo_mode,
                    simulate_business_logo: simulateLogo,
                },
            );

            if (requestId !== previewRequestIdRef.current) {
                return;
            }

            setIsPreviewLoading(false);

            if (result.ok && result.data) {
                setPreviewSubject(result.data.subject);
                setPreviewHtml(result.data.html);
                setUnknownVariables(result.data.unknown_variables ?? []);
                setLogoFallbackActive(
                    Boolean(result.data.logo_fallback_active),
                );
            }
        },
        [],
    );

    const previousTemplateKeyRef = useRef<string>(selectedTemplate?.key ?? '');
    const previousTemplateStampRef = useRef<string>(
        selectedTemplate
            ? `${selectedTemplate.key}:${selectedTemplate.updatedAt ?? 'default'}:${selectedTemplate.isCustomized ? '1' : '0'}:${selectedTemplate.is_enabled ? '1' : '0'}:${selectedTemplate.logo_mode}`
            : '',
    );

    useEffect(() => {
        if (!selectedTemplate) {
            return;
        }
        const nextStamp = `${selectedTemplate.key}:${selectedTemplate.updatedAt ?? 'default'}:${selectedTemplate.isCustomized ? '1' : '0'}:${selectedTemplate.is_enabled ? '1' : '0'}:${selectedTemplate.logo_mode}`;
        if (
            previousTemplateKeyRef.current !== selectedTemplate.key ||
            previousTemplateStampRef.current !== nextStamp
        ) {
            previousTemplateKeyRef.current = selectedTemplate.key;
            previousTemplateStampRef.current = nextStamp;
            setDraft(draftFromTemplate(selectedTemplate));
            setFormErrors({});
        }
    }, [selectedTemplate]);

    useEffect(() => {
        if (!selectedTemplate) {
            return;
        }

        const timer = window.setTimeout(() => {
            void fetchPreview(
                selectedTemplate.key,
                draft,
                simulateBusinessLogo,
            );
        }, 300);

        return () => {
            window.clearTimeout(timer);
        };
    }, [selectedTemplate, draft, simulateBusinessLogo, fetchPreview]);

    const handleSelectTemplate = (item: EmailTemplateItem) => {
        if (item.key === selectedKey) {
            return;
        }
        setSelectedKey(item.key);
        setDraft(draftFromTemplate(item));
        setFormErrors({});
        lastFocusedFieldRef.current = 'body_markdown';
    };

    const insertVariable = (varName: string) => {
        const token = `{{ ${varName} }}`;
        const fieldKey = lastFocusedFieldRef.current;
        const element = fieldRefs.current[fieldKey];
        const currentValue = draft[fieldKey];

        if (element) {
            const start = element.selectionStart ?? currentValue.length;
            const end = element.selectionEnd ?? currentValue.length;
            const nextValue =
                currentValue.slice(0, start) + token + currentValue.slice(end);

            setDraft((prev) => ({
                ...prev,
                [fieldKey]: nextValue,
            }));

            window.requestAnimationFrame(() => {
                element.focus();
                const caret = start + token.length;
                element.setSelectionRange(caret, caret);
            });
            return;
        }

        setDraft((prev) => ({
            ...prev,
            body_markdown: `${prev.body_markdown}${prev.body_markdown ? ' ' : ''}${token}`,
        }));
    };

    const handleSave = (closeOnSuccess = false) => {
        if (!selectedTemplate || isSaving) {
            return;
        }

        setIsSaving(true);
        setFormErrors({});

        router.put(
            `/admin/email-templates/${encodeURIComponent(selectedTemplate.key)}`,
            draft,
            {
                preserveScroll: true,
                onSuccess: () => {
                    if (closeOnSuccess) {
                        setEditorSheetOpen(false);
                    }
                },
                onError: (errors) => {
                    setFormErrors(errors);
                },
                onFinish: () => {
                    setIsSaving(false);
                },
            },
        );
    };

    const handleToggleEnabled = (nextEnabled: boolean) => {
        if (!selectedTemplate) {
            return;
        }

        const nextDraft = { ...draft, is_enabled: nextEnabled };
        setDraft(nextDraft);

        // Save toggle immediately when there are no other pending text edits.
        if (!isDirty && !isSaving) {
            setIsSaving(true);
            router.put(
                `/admin/email-templates/${encodeURIComponent(selectedTemplate.key)}`,
                nextDraft,
                {
                    preserveScroll: true,
                    onError: (errors) => {
                        setFormErrors(errors);
                    },
                    onFinish: () => {
                        setIsSaving(false);
                    },
                },
            );
        }
    };

    const handleDiscard = () => {
        if (!selectedTemplate) {
            return;
        }
        setDraft(draftFromTemplate(selectedTemplate));
        setFormErrors({});
    };

    const handleResetConfirm = () => {
        if (!selectedTemplate || isResetting) {
            return;
        }

        setIsResetting(true);
        router.delete(
            `/admin/email-templates/${encodeURIComponent(selectedTemplate.key)}`,
            {
                preserveScroll: true,
                onSuccess: () => {
                    setResetDialogOpen(false);
                },
                onFinish: () => {
                    setIsResetting(false);
                },
            },
        );
    };

    const handleSendTest = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!selectedTemplate || isSendingTest) {
            return;
        }

        const recipient = testRecipient.trim();
        if (!recipient) {
            setTestError('Please enter a recipient email address.');
            return;
        }

        setIsSendingTest(true);
        setTestError(null);

        const result = await postJson<{ message?: string }>(
            `/admin/email-templates/${encodeURIComponent(selectedTemplate.key)}/test`,
            {
                recipient_email: recipient,
                subject: draft.subject,
                greeting: draft.greeting,
                body_markdown: draft.body_markdown,
                cta_label: draft.cta_label,
                footer_markdown: draft.footer_markdown,
                logo_mode: draft.logo_mode,
            },
        );

        setIsSendingTest(false);

        if (result.ok) {
            toast.success(
                result.data?.message || `Sent test email to ${recipient}.`,
            );
            setTestDialogOpen(false);
            return;
        }

        const firstError =
            result.errors?.recipient_email?.[0] ??
            result.message ??
            'Could not send the test email. Please try again.';
        setTestError(firstError);
    };

    const resolvedSubjectHint = selectedTemplate
        ? interpolateSample(draft.subject, selectedTemplate.sampleVariables)
        : '';

    const ctaTooLong =
        selectedTemplate?.hasCta === true && draft.cta_label.trim().length > 24;

    const customizedCount = templates.filter((t) => t.isCustomized).length;
    const pausedCount = templates.filter((t) => !t.is_enabled).length;

    return (
        <>
            <Head title="Email Templates & Triggers" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            Email Templates &amp; Triggers
                        </h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            Inspect every platform email trigger, preview across
                            screen sizes, and edit copy or branding without
                            redeploying.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Badge variant="outline">
                            {templates.length} triggers
                        </Badge>
                        {customizedCount > 0 && (
                            <Badge variant="success">
                                {customizedCount} customized
                            </Badge>
                        )}
                        {pausedCount > 0 && (
                            <Badge variant="warning">
                                {pausedCount} paused
                            </Badge>
                        )}
                    </div>
                </div>

                <div className="grid min-w-0 gap-5 lg:grid-cols-[310px_minmax(0,1fr)]">
                    {/* Left Column: Trigger List */}
                    <Card className="h-fit border-border/80 lg:sticky lg:top-4">
                        <CardContent className="flex flex-col gap-3 p-4">
                            <div className="relative">
                                <Search
                                    aria-hidden="true"
                                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                                />
                                <Input
                                    value={searchQuery}
                                    onChange={(event) =>
                                        setSearchQuery(event.target.value)
                                    }
                                    placeholder="Search triggers..."
                                    className="pr-8 pl-9"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery('')}
                                        aria-label="Clear search"
                                        className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
                                    >
                                        <X className="size-3.5" />
                                    </button>
                                )}
                            </div>

                            <Select
                                value={categoryFilter}
                                onValueChange={setCategoryFilter}
                            >
                                <SelectTrigger className="w-full cursor-pointer">
                                    <SelectValue placeholder="All categories" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        All categories
                                    </SelectItem>
                                    {categories.map((category) => (
                                        <SelectItem
                                            key={category}
                                            value={category}
                                        >
                                            {category}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <div className="flex max-h-[calc(100vh-20rem)] flex-col gap-2 overflow-y-auto px-0.5 pr-1.5 pb-3">
                                {filteredTemplates.length === 0 ? (
                                    <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                                        No email triggers match your search.
                                    </div>
                                ) : (
                                    filteredTemplates.map((item) => {
                                        const isActive =
                                            item.key === selectedTemplate?.key;

                                        return (
                                            <button
                                                key={item.key}
                                                type="button"
                                                onClick={() =>
                                                    handleSelectTemplate(item)
                                                }
                                                className={cn(
                                                    'flex w-full shrink-0 cursor-pointer flex-col gap-1.5 rounded-xl border p-3 text-left transition-colors',
                                                    isActive
                                                        ? 'border-primary/60 bg-primary/[0.08] shadow-2xs'
                                                        : 'border-border/70 bg-card hover:border-border hover:bg-muted/40',
                                                )}
                                            >
                                                <div className="flex items-start justify-between gap-2">
                                                    <span className="min-w-0 flex-1 text-sm leading-snug font-semibold text-foreground">
                                                        {item.name}
                                                    </span>
                                                    {item.isCustomized ? (
                                                        <Badge
                                                            variant="success"
                                                            className="shrink-0 text-[10px]"
                                                        >
                                                            Customized
                                                        </Badge>
                                                    ) : (
                                                        <Badge
                                                            variant="outline"
                                                            className="shrink-0 text-[10px]"
                                                        >
                                                            Default
                                                        </Badge>
                                                    )}
                                                </div>

                                                <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                                                    {item.description}
                                                </p>

                                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                                    <Badge
                                                        variant="info"
                                                        className="text-[10px]"
                                                    >
                                                        {item.recipientType}
                                                    </Badge>
                                                    {!item.is_enabled && (
                                                        <Badge
                                                            variant="warning"
                                                            className="text-[10px]"
                                                        >
                                                            Paused
                                                        </Badge>
                                                    )}
                                                </div>
                                            </button>
                                        );
                                    })
                                )}
                            </div>
                        </CardContent>
                    </Card>

                    {/* Right Column: Sticky Header Card + Full-Width Live Preview Card */}
                    {selectedTemplate ? (
                        <div className="flex min-w-0 flex-col gap-4">
                            {/* Compact Sticky Action Header Card */}
                            <Card className="z-10 border-border/80 bg-card/95 backdrop-blur-xs lg:sticky lg:top-4">
                                <CardContent className="flex flex-col gap-3 p-4 xl:flex-row xl:items-center xl:justify-between">
                                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                                        <Mail
                                            aria-hidden="true"
                                            className="size-4 shrink-0 text-primary"
                                        />
                                        <h2 className="truncate text-base font-semibold text-foreground sm:text-lg">
                                            {selectedTemplate.name}
                                        </h2>
                                        <Badge variant="info">
                                            {selectedTemplate.recipientType}
                                        </Badge>
                                        {selectedTemplate.isCustomized ? (
                                            <Badge variant="success">
                                                <Check
                                                    aria-hidden="true"
                                                    className="size-3"
                                                />
                                                Customized
                                            </Badge>
                                        ) : (
                                            <Badge variant="outline">
                                                Default
                                            </Badge>
                                        )}
                                        {isDirty && (
                                            <Badge variant="warning">
                                                Unsaved edits
                                            </Badge>
                                        )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2 xl:shrink-0 xl:justify-end">
                                        {selectedTemplate.isRequired ? (
                                            <Badge
                                                variant="outline"
                                                className="gap-1 py-1 text-xs"
                                            >
                                                <Lock
                                                    aria-hidden="true"
                                                    className="size-3"
                                                />
                                                Required
                                            </Badge>
                                        ) : (
                                            <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-2.5 py-1.5">
                                                <Switch
                                                    id="trigger-enabled"
                                                    checked={draft.is_enabled}
                                                    onCheckedChange={
                                                        handleToggleEnabled
                                                    }
                                                />
                                                <Label
                                                    htmlFor="trigger-enabled"
                                                    className="cursor-pointer text-xs font-medium"
                                                >
                                                    {draft.is_enabled
                                                        ? 'Active'
                                                        : 'Paused'}
                                                </Label>
                                            </div>
                                        )}

                                        {isDirty && (
                                            <>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    className="cursor-pointer"
                                                    onClick={handleDiscard}
                                                    disabled={isSaving}
                                                >
                                                    Discard
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className="cursor-pointer"
                                                    onClick={() =>
                                                        handleSave(false)
                                                    }
                                                    disabled={isSaving}
                                                >
                                                    {isSaving ? (
                                                        <Loader2
                                                            aria-hidden="true"
                                                            className="animate-spin"
                                                        />
                                                    ) : (
                                                        <Save aria-hidden="true" />
                                                    )}
                                                    <span>Save Changes</span>
                                                </Button>
                                            </>
                                        )}

                                        <Button
                                            type="button"
                                            variant={
                                                isDirty ? 'outline' : 'default'
                                            }
                                            size="sm"
                                            className="cursor-pointer"
                                            onClick={() =>
                                                setEditorSheetOpen(true)
                                            }
                                        >
                                            <Pencil aria-hidden="true" />
                                            <span>Edit Template</span>
                                        </Button>

                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="cursor-pointer"
                                            onClick={() => {
                                                setTestRecipient(
                                                    defaultTestEmail,
                                                );
                                                setTestError(null);
                                                setTestDialogOpen(true);
                                            }}
                                        >
                                            <Send aria-hidden="true" />
                                            <span>Send Test</span>
                                        </Button>

                                        {selectedTemplate.isCustomized && (
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="cursor-pointer text-destructive hover:text-destructive"
                                                onClick={() =>
                                                    setResetDialogOpen(true)
                                                }
                                            >
                                                <RotateCcw aria-hidden="true" />
                                                <span>Reset</span>
                                            </Button>
                                        )}
                                    </div>
                                </CardContent>
                            </Card>

                            {/* Preview Stage Card */}
                            <Card className="min-w-0 border-border/80">
                                <CardContent className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
                                    <div className="space-y-1 border-b border-dashed border-border pb-4">
                                        <p className="text-sm leading-relaxed text-muted-foreground">
                                            {selectedTemplate.description}
                                        </p>
                                        <p className="font-mono text-[11px] text-muted-foreground">
                                            {selectedTemplate.key} ·{' '}
                                            {selectedTemplate.category}
                                        </p>
                                    </div>

                                    <InputError
                                        message={formErrors.is_enabled}
                                    />

                                    {unknownVariables.length > 0 && (
                                        <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100">
                                            <AlertTriangle
                                                aria-hidden="true"
                                                className="text-amber-500"
                                            />
                                            <AlertTitle>
                                                Unrecognized placeholders
                                            </AlertTitle>
                                            <AlertDescription className="text-xs leading-relaxed">
                                                These tokens are not allowed for
                                                this trigger and will appear
                                                literally:{' '}
                                                <span className="font-mono font-medium">
                                                    {unknownVariables
                                                        .map(
                                                            (v) => `{{ ${v} }}`,
                                                        )
                                                        .join(', ')}
                                                </span>
                                            </AlertDescription>
                                        </Alert>
                                    )}

                                    {/* Preview Toolbar */}
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
                                            {PREVIEW_PRESETS.map((preset) => {
                                                const Icon = preset.icon;
                                                const active =
                                                    preset.id ===
                                                    previewPresetId;

                                                return (
                                                    <button
                                                        key={preset.id}
                                                        type="button"
                                                        onClick={() =>
                                                            setPreviewPresetId(
                                                                preset.id,
                                                            )
                                                        }
                                                        className={cn(
                                                            'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                                                            active
                                                                ? 'bg-card text-foreground shadow-xs'
                                                                : 'text-muted-foreground hover:text-foreground',
                                                        )}
                                                    >
                                                        <Icon
                                                            aria-hidden="true"
                                                            className="size-3.5"
                                                        />
                                                        <span>
                                                            {preset.label}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2">
                                            {selectedTemplate.supportsOrgLogo &&
                                                draft.logo_mode ===
                                                    'organization' && (
                                                    <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setSimulateBusinessLogo(
                                                                    true,
                                                                )
                                                            }
                                                            className={cn(
                                                                'cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors',
                                                                simulateBusinessLogo
                                                                    ? 'bg-card text-foreground shadow-xs'
                                                                    : 'text-muted-foreground hover:text-foreground',
                                                            )}
                                                        >
                                                            With Logo
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setSimulateBusinessLogo(
                                                                    false,
                                                                )
                                                            }
                                                            className={cn(
                                                                'cursor-pointer rounded-md px-2.5 py-1 font-medium transition-colors',
                                                                !simulateBusinessLogo
                                                                    ? 'bg-card text-foreground shadow-xs'
                                                                    : 'text-muted-foreground hover:text-foreground',
                                                            )}
                                                        >
                                                            No Logo Fallback
                                                        </button>
                                                    </div>
                                                )}

                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="cursor-pointer"
                                                onClick={() =>
                                                    void fetchPreview(
                                                        selectedTemplate.key,
                                                        draft,
                                                        simulateBusinessLogo,
                                                    )
                                                }
                                                disabled={isPreviewLoading}
                                            >
                                                <RefreshCw
                                                    aria-hidden="true"
                                                    className={cn(
                                                        isPreviewLoading &&
                                                            'animate-spin',
                                                    )}
                                                />
                                                <span>Refresh</span>
                                            </Button>
                                        </div>
                                    </div>

                                    {/* Simulated Email Client & Sandboxed Light-Mode Preview */}
                                    <div className="overflow-hidden rounded-xl border border-border/80 bg-muted/30">
                                        <div className="space-y-1.5 border-b border-border/70 bg-card px-4 py-3 text-xs">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex min-w-0 flex-1 gap-2">
                                                    <span className="w-16 shrink-0 text-muted-foreground">
                                                        Subject
                                                    </span>
                                                    <span className="min-w-0 flex-1 font-semibold text-foreground">
                                                        {previewSubject || '—'}
                                                    </span>
                                                </div>
                                                <Badge
                                                    variant="outline"
                                                    className="gap-1 text-[10px]"
                                                >
                                                    <ImageIcon
                                                        aria-hidden="true"
                                                        className="size-3"
                                                    />
                                                    {logoModeLabel(
                                                        draft.logo_mode,
                                                        logoFallbackActive,
                                                    )}
                                                </Badge>
                                            </div>
                                            <div className="flex gap-2">
                                                <span className="w-16 shrink-0 text-muted-foreground">
                                                    From
                                                </span>
                                                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                                                    {fromName} &lt;{fromAddress}
                                                    &gt;
                                                </span>
                                            </div>
                                            {selectedTemplate.replyToPreview && (
                                                <div className="flex gap-2">
                                                    <span className="w-16 shrink-0 text-muted-foreground">
                                                        Reply-To
                                                    </span>
                                                    <span className="min-w-0 flex-1 truncate text-muted-foreground">
                                                        {
                                                            selectedTemplate.replyToPreview
                                                        }
                                                    </span>
                                                </div>
                                            )}
                                        </div>

                                        <div className="flex justify-center overflow-x-auto bg-zinc-200/75 p-4 sm:p-6 dark:bg-zinc-900/80">
                                            <div
                                                style={{
                                                    width: `${activePreset.widthPx}px`,
                                                }}
                                                className="max-w-full overflow-hidden rounded-lg border border-zinc-300 bg-white shadow-md transition-all duration-200"
                                            >
                                                <iframe
                                                    sandbox=""
                                                    title={`Email preview for ${selectedTemplate.name}`}
                                                    srcDoc={previewHtml}
                                                    className="block h-[760px] w-full border-0 bg-white"
                                                />
                                            </div>
                                        </div>
                                    </div>
                                </CardContent>
                            </Card>
                        </div>
                    ) : null}
                </div>
            </div>

            {/* Slide-Over Template Editor Sheet */}
            <Sheet open={editorSheetOpen} onOpenChange={setEditorSheetOpen}>
                <SheetContent
                    side="right"
                    className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-xl md:max-w-2xl"
                >
                    <SheetHeader className="border-b border-border/80 px-6 py-4 pr-12 text-left">
                        <div className="flex flex-wrap items-center gap-2">
                            <SheetTitle>
                                {selectedTemplate?.name ?? 'Edit Template'}
                            </SheetTitle>
                            {isDirty && (
                                <Badge
                                    variant="warning"
                                    className="text-[10px]"
                                >
                                    Unsaved changes
                                </Badge>
                            )}
                        </div>
                        <SheetDescription className="font-mono text-xs">
                            {selectedTemplate?.key}
                        </SheetDescription>
                    </SheetHeader>

                    {selectedTemplate && (
                        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
                            {unknownVariables.length > 0 && (
                                <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100">
                                    <AlertTriangle
                                        aria-hidden="true"
                                        className="text-amber-500"
                                    />
                                    <AlertTitle>
                                        Unrecognized placeholders
                                    </AlertTitle>
                                    <AlertDescription className="text-xs leading-relaxed">
                                        Not in this trigger&apos;s allowlist:{' '}
                                        <span className="font-mono font-medium">
                                            {unknownVariables
                                                .map((v) => `{{ ${v} }}`)
                                                .join(', ')}
                                        </span>
                                    </AlertDescription>
                                </Alert>
                            )}

                            {/* Header Branding / Logo */}
                            <div className="grid gap-1.5">
                                <Label htmlFor="template-logo-mode">
                                    Header Logo
                                </Label>
                                <Select
                                    value={draft.logo_mode}
                                    onValueChange={(value) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            logo_mode: value as LogoMode,
                                        }))
                                    }
                                >
                                    <SelectTrigger
                                        id="template-logo-mode"
                                        className="w-full cursor-pointer"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="folix">
                                            Folix Wordmark (recommended)
                                        </SelectItem>
                                        <SelectItem value="folix_icon">
                                            Folix Icon Only (mark only)
                                        </SelectItem>
                                        {selectedTemplate.supportsOrgLogo && (
                                            <SelectItem value="organization">
                                                Business Logo (falls back to
                                                Folix if missing)
                                            </SelectItem>
                                        )}
                                        <SelectItem value="none">
                                            Text Only (no image)
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                                <p className="text-xs text-muted-foreground">
                                    {selectedTemplate.supportsOrgLogo
                                        ? 'When set to Business Logo, Folix automatically falls back to the Folix wordmark if a business has not uploaded a raster (PNG/JPG/WebP) logo.'
                                        : 'Platform-level emails use the Folix wordmark or plain text header.'}
                                </p>
                                <InputError message={formErrors.logo_mode} />
                            </div>

                            <div className="grid gap-1.5">
                                <Label htmlFor="template-subject">
                                    Subject
                                </Label>
                                <Input
                                    id="template-subject"
                                    ref={(el) => {
                                        fieldRefs.current.subject = el;
                                    }}
                                    value={draft.subject}
                                    onFocus={() => {
                                        lastFocusedFieldRef.current = 'subject';
                                    }}
                                    onChange={(event) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            subject: event.target.value,
                                        }))
                                    }
                                    maxLength={200}
                                    placeholder="Email subject line"
                                />
                                <p className="truncate text-xs text-muted-foreground">
                                    Preview:{' '}
                                    <span className="font-medium text-foreground">
                                        {resolvedSubjectHint || '—'}
                                    </span>
                                </p>
                                <InputError message={formErrors.subject} />
                            </div>

                            <div className="grid gap-1.5">
                                <Label htmlFor="template-greeting">
                                    Greeting (optional)
                                </Label>
                                <Input
                                    id="template-greeting"
                                    ref={(el) => {
                                        fieldRefs.current.greeting = el;
                                    }}
                                    value={draft.greeting}
                                    onFocus={() => {
                                        lastFocusedFieldRef.current =
                                            'greeting';
                                    }}
                                    onChange={(event) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            greeting: event.target.value,
                                        }))
                                    }
                                    maxLength={160}
                                    placeholder="e.g. Hi {{ name }},"
                                />
                                <InputError message={formErrors.greeting} />
                            </div>

                            <div className="grid gap-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <Label htmlFor="template-body">
                                        Body (Markdown)
                                    </Label>
                                    <span className="text-[11px] text-muted-foreground">
                                        Click a variable to insert at cursor
                                    </span>
                                </div>

                                <div className="flex flex-wrap gap-1.5 rounded-lg border border-dashed border-border bg-muted/30 p-2">
                                    {Object.entries(
                                        selectedTemplate.allowedVariables,
                                    ).map(([varName, description]) => (
                                        <Tooltip key={varName}>
                                            <TooltipTrigger asChild>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        insertVariable(varName)
                                                    }
                                                    className="cursor-pointer rounded-md border border-border bg-card px-2 py-1 font-mono text-[11px] font-medium text-foreground transition-colors hover:border-primary/60 hover:bg-primary/10 hover:text-primary"
                                                >
                                                    {`{{ ${varName} }}`}
                                                </button>
                                            </TooltipTrigger>
                                            <TooltipContent className="max-w-xs text-xs">
                                                <p className="font-medium">
                                                    {description}
                                                </p>
                                                {selectedTemplate
                                                    .sampleVariables[
                                                    varName
                                                ] && (
                                                    <p className="mt-0.5 text-muted-foreground">
                                                        Sample:{' '}
                                                        {
                                                            selectedTemplate
                                                                .sampleVariables[
                                                                varName
                                                            ]
                                                        }
                                                    </p>
                                                )}
                                            </TooltipContent>
                                        </Tooltip>
                                    ))}
                                </div>

                                <Textarea
                                    id="template-body"
                                    ref={(el) => {
                                        fieldRefs.current.body_markdown = el;
                                    }}
                                    rows={8}
                                    value={draft.body_markdown}
                                    onFocus={() => {
                                        lastFocusedFieldRef.current =
                                            'body_markdown';
                                    }}
                                    onChange={(event) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            body_markdown: event.target.value,
                                        }))
                                    }
                                    className="font-mono text-xs leading-relaxed"
                                    placeholder="Write email copy using Markdown (**bold**, bullet lists, etc.)"
                                />
                                <InputError
                                    message={formErrors.body_markdown}
                                />
                            </div>

                            {selectedTemplate.hasCta && (
                                <div className="grid gap-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <Label htmlFor="template-cta">
                                            Button Label
                                        </Label>
                                        <span
                                            className={cn(
                                                'text-[11px] tabular-nums',
                                                ctaTooLong
                                                    ? 'font-medium text-amber-600 dark:text-amber-400'
                                                    : 'text-muted-foreground',
                                            )}
                                        >
                                            {draft.cta_label.trim().length} / 24
                                            recommended
                                        </span>
                                    </div>
                                    <Input
                                        id="template-cta"
                                        ref={(el) => {
                                            fieldRefs.current.cta_label = el;
                                        }}
                                        value={draft.cta_label}
                                        onFocus={() => {
                                            lastFocusedFieldRef.current =
                                                'cta_label';
                                        }}
                                        onChange={(event) =>
                                            setDraft((prev) => ({
                                                ...prev,
                                                cta_label: event.target.value,
                                            }))
                                        }
                                        maxLength={80}
                                        placeholder="e.g. Activate Workspace"
                                    />
                                    {ctaTooLong ? (
                                        <p className="text-xs text-amber-600 dark:text-amber-400">
                                            Keep button labels under 24
                                            characters so they stay on a single
                                            line on narrow mobile screens.
                                        </p>
                                    ) : (
                                        <p className="text-xs text-muted-foreground">
                                            The destination URL is always
                                            injected securely by the system.
                                        </p>
                                    )}
                                    <InputError
                                        message={formErrors.cta_label}
                                    />
                                </div>
                            )}

                            <div className="grid gap-1.5">
                                <Label htmlFor="template-footer">
                                    Footer / Personal Note (Markdown, optional)
                                </Label>
                                <Textarea
                                    id="template-footer"
                                    ref={(el) => {
                                        fieldRefs.current.footer_markdown = el;
                                    }}
                                    rows={6}
                                    value={draft.footer_markdown}
                                    onFocus={() => {
                                        lastFocusedFieldRef.current =
                                            'footer_markdown';
                                    }}
                                    onChange={(event) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            footer_markdown: event.target.value,
                                        }))
                                    }
                                    className="font-mono text-xs leading-relaxed"
                                    placeholder="Expiration note, disclaimer, or founder sign-off..."
                                />
                                <p className="text-xs text-muted-foreground">
                                    Single line breaks (Enter) are preserved
                                    automatically in both preview and sent
                                    emails.
                                </p>
                                <InputError
                                    message={formErrors.footer_markdown}
                                />
                            </div>
                        </div>
                    )}

                    <SheetFooter className="flex flex-row flex-wrap items-center justify-between gap-2 border-t border-border/80 bg-card px-6 py-3.5">
                        <div className="min-w-0 text-xs text-muted-foreground">
                            {isDirty ? (
                                <span className="font-medium text-amber-600 dark:text-amber-400">
                                    Unsaved changes
                                </span>
                            ) : selectedTemplate?.isCustomized &&
                              selectedTemplate.updatedBy ? (
                                <span className="truncate">
                                    Last edited by{' '}
                                    {selectedTemplate.updatedBy.name}
                                </span>
                            ) : (
                                <span>Using built-in default copy</span>
                            )}
                        </div>

                        <div className="flex items-center gap-2">
                            {isDirty && (
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="cursor-pointer"
                                    onClick={handleDiscard}
                                    disabled={isSaving}
                                >
                                    Discard
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="cursor-pointer"
                                onClick={() => setEditorSheetOpen(false)}
                            >
                                Close
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                className="cursor-pointer"
                                onClick={() => handleSave(true)}
                                disabled={!isDirty || isSaving}
                            >
                                {isSaving ? (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                ) : (
                                    <Save aria-hidden="true" />
                                )}
                                <span>Save Changes</span>
                            </Button>
                        </div>
                    </SheetFooter>
                </SheetContent>
            </Sheet>

            {/* Send Test Email Dialog */}
            <Dialog open={testDialogOpen} onOpenChange={setTestDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Send test email</DialogTitle>
                        <DialogDescription>
                            Sends a real email using your current draft copy,
                            header logo setting, and sample variables, prefixed
                            with{' '}
                            <span className="font-mono font-medium">
                                [TEST]
                            </span>
                            .
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleSendTest} className="grid gap-4">
                        <div className="grid gap-2">
                            <Label htmlFor="test-recipient">
                                Recipient email
                            </Label>
                            <Input
                                id="test-recipient"
                                type="email"
                                required
                                value={testRecipient}
                                onChange={(event) => {
                                    setTestRecipient(event.target.value);
                                    if (testError) {
                                        setTestError(null);
                                    }
                                }}
                                placeholder="you@example.com"
                            />
                            <InputError message={testError ?? undefined} />
                        </div>

                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                className="cursor-pointer"
                                onClick={() => setTestDialogOpen(false)}
                                disabled={isSendingTest}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                className="cursor-pointer"
                                disabled={isSendingTest}
                            >
                                {isSendingTest ? (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                ) : (
                                    <Send aria-hidden="true" />
                                )}
                                <span>Send Test Email</span>
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Reset to Default Confirmation */}
            <AlertDialog
                open={resetDialogOpen}
                onOpenChange={setResetDialogOpen}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Reset template to default?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            This deletes your custom override for{' '}
                            <strong>{selectedTemplate?.name}</strong> and
                            immediately restores the built-in copy.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel
                            className="cursor-pointer"
                            disabled={isResetting}
                        >
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleResetConfirm}
                            disabled={isResetting}
                            className="cursor-pointer bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {isResetting && (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            )}
                            <span>Reset to Default</span>
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
