import { Head, router, setLayoutProps } from '@inertiajs/react';
import {
    AlertCircle,
    ArrowDown,
    ArrowUp,
    Check,
    ChevronDown,
    ChevronRight,
    ChevronsDownUp,
    ChevronsUpDown,
    Copy,
    Eye,
    FilePlus2,
    History,
    Lock,
    Pencil,
    Plus,
    QrCode,
    RotateCcw,
    Save,
    Send,
    ShieldCheck,
    Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    close as closeIntakeForm,
    index as intakeFormsIndex,
    publish as publishIntakeForm,
    reopen as reopenIntakeForm,
    store as storeIntakeForm,
    update as updateIntakeForm,
} from '@/actions/App/Http/Controllers/Workspace/IntakeFormController';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { IntakeFormPreview } from '@/components/workspace/intake-form-preview';
import { IntakeFormVersionHistory } from '@/components/workspace/intake-form-version-history';
import { IntakeQrDialog } from '@/components/workspace/intake-qr-dialog';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import type {
    IntakeConsentConfig,
    IntakeFieldDefinition,
    IntakeFieldOption,
    IntakeFieldType,
    IntakeFormDetail,
    IntakeFormListItem,
    IntakeSectionDefinition,
} from '@/types';

type IntakeFormsIndexProps = {
    forms: IntakeFormListItem[];
    activeForm: IntakeFormDetail | null;
};

type EditorTab = 'editor' | 'preview' | 'history';

const FIELD_TYPE_OPTIONS: Array<{ value: IntakeFieldType; label: string }> = [
    { value: 'text', label: 'Short text' },
    { value: 'tel', label: 'Phone' },
    { value: 'email', label: 'Email' },
    { value: 'date', label: 'Date' },
    { value: 'textarea', label: 'Long text' },
    { value: 'select', label: 'Dropdown' },
    { value: 'checkbox', label: 'Checkbox' },
    { value: 'checkbox_group', label: 'Checkbox list' },
    { value: 'yes_no', label: 'Yes / No' },
];

const FIELD_TYPE_LABELS: Record<string, string> = Object.fromEntries(
    FIELD_TYPE_OPTIONS.map((option) => [option.value, option.label]),
);

const DEFAULT_CONSENT_TITLE = 'Consent & Authorization';
const DEFAULT_CONSENT_TEXT =
    'In accordance with the Data Privacy Act of 2012 (Republic Act No. 10173), I consent to this organization collecting, using, and storing my personal information for my visit, service records, and appointment updates. I understand that I may access and correct my information or withdraw this consent, subject to records required by law. I certify that the information I have provided is true and complete.';

function slugifyKey(raw: string, fallback: string): string {
    const cleaned = raw
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');

    if (cleaned === '') {
        return fallback;
    }

    return /^[a-z]/.test(cleaned)
        ? cleaned.slice(0, 56)
        : `${fallback}_${cleaned}`.slice(0, 56);
}

function makeUniqueKey(
    desired: string,
    existingKeys: Set<string>,
    fallbackPrefix: string,
): string {
    const base = slugifyKey(desired, fallbackPrefix);

    if (!existingKeys.has(base)) {
        return base;
    }

    let counter = 2;

    while (existingKeys.has(`${base}_${counter}`)) {
        counter += 1;
    }

    return `${base}_${counter}`.slice(0, 64);
}

function cloneSections(
    sections: IntakeSectionDefinition[],
): IntakeSectionDefinition[] {
    return sections.map((section) => ({
        ...section,
        fields: section.fields.map((field) => ({
            ...field,
            options: field.options
                ? field.options.map((option) => ({ ...option }))
                : undefined,
        })),
    }));
}

function cloneConsent(
    consent: IntakeConsentConfig | null,
): IntakeConsentConfig | null {
    return consent ? { ...consent } : null;
}

function hasOptions(type: IntakeFieldType): boolean {
    return type === 'select' || type === 'checkbox_group';
}

function isProtectedNameField(field: IntakeFieldDefinition): boolean {
    return field.maps_to === 'client.display_name';
}

function isProtectedPhoneField(field: IntakeFieldDefinition): boolean {
    return field.maps_to === 'client.phone';
}

function isProtectedField(field: IntakeFieldDefinition): boolean {
    return isProtectedNameField(field) || isProtectedPhoneField(field);
}

function sectionHasProtectedField(section: IntakeSectionDefinition): boolean {
    return section.fields.some((field) => isProtectedField(field));
}

function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
    const targetIndex = index + direction;

    if (targetIndex < 0 || targetIndex >= items.length) {
        return items;
    }

    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);

    return next;
}

function statusBadgeMeta(
    status: IntakeFormDetail['status'],
    isExpired: boolean,
): { variant: 'success' | 'warning' | 'danger'; label: string } {
    if (status === 'published' && isExpired) {
        return { variant: 'danger', label: 'Expired' };
    }

    if (status === 'published') {
        return { variant: 'success', label: 'Published' };
    }

    if (status === 'closed') {
        return { variant: 'danger', label: 'Closed' };
    }

    return { variant: 'warning', label: 'Draft' };
}

function buildBaselineKey(form: IntakeFormDetail): string {
    return JSON.stringify({
        name: form.name,
        definition: form.definition,
        consentConfig: form.consentConfig,
    });
}

export default function IntakeFormsIndex({
    forms,
    activeForm,
}: IntakeFormsIndexProps) {
    const { organization, labels } = useWorkspaceOrganization();
    const [tab, setTab] = useState<EditorTab>('editor');
    const [copiedLink, setCopiedLink] = useState(false);
    const [qrOpen, setQrOpen] = useState(false);
    const [closeDialogOpen, setCloseDialogOpen] = useState(false);
    const [isTransitioning, setIsTransitioning] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [isCreating, setIsCreating] = useState(false);
    const [editingFieldKey, setEditingFieldKey] = useState<string | null>(null);
    const [serverErrors, setServerErrors] = useState<Record<string, string>>(
        {},
    );

    const [formName, setFormName] = useState(activeForm?.name ?? '');
    const [sections, setSections] = useState<IntakeSectionDefinition[]>(() =>
        activeForm ? cloneSections(activeForm.definition.sections) : [],
    );
    const [consentConfig, setConsentConfig] =
        useState<IntakeConsentConfig | null>(() =>
            activeForm ? cloneConsent(activeForm.consentConfig) : null,
        );

    const serverBaseline = useMemo(
        () => (activeForm ? buildBaselineKey(activeForm) : ''),
        [activeForm],
    );

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Intake Forms',
                    href: intakeFormsIndex(),
                },
            ],
        });
    }, []);

    useEffect(() => {
        if (!activeForm) {
            setFormName('');
            setSections([]);
            setConsentConfig(null);
            setEditingFieldKey(null);
            setServerErrors({});
            return;
        }

        setFormName(activeForm.name);
        setSections(cloneSections(activeForm.definition.sections));
        setConsentConfig(cloneConsent(activeForm.consentConfig));
        setEditingFieldKey(null);
        setServerErrors({});
    }, [activeForm, serverBaseline]);

    const currentSnapshot = useMemo(
        () =>
            JSON.stringify({
                name: formName,
                definition: { sections },
                consentConfig,
            }),
        [formName, sections, consentConfig],
    );

    const isDirty = activeForm !== null && currentSnapshot !== serverBaseline;

    const handleResetEditor = () => {
        if (!activeForm) {
            return;
        }

        setFormName(activeForm.name);
        setSections(cloneSections(activeForm.definition.sections));
        setConsentConfig(cloneConsent(activeForm.consentConfig));
        setServerErrors({});
    };

    const handleCopyLink = async () => {
        if (!activeForm?.publicIntakeUrl || !navigator.clipboard) {
            return;
        }

        await navigator.clipboard.writeText(activeForm.publicIntakeUrl);
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
    };

    const handleCreateStarterForm = () => {
        setIsCreating(true);
        router.post(
            storeIntakeForm.url(),
            {},
            {
                onFinish: () => setIsCreating(false),
            },
        );
    };

    const handleSwitchForm = (formId: string) => {
        router.get(intakeFormsIndex.url(), { form: formId });
    };

    const handleSave = (shouldPublish: boolean) => {
        if (!activeForm) {
            return;
        }

        setIsSaving(true);
        setServerErrors({});

        router.patch(
            updateIntakeForm.url(activeForm.id),
            {
                name: formName,
                publish: shouldPublish,
                definition: {
                    sections: sections.map((section) => ({
                        key: section.key,
                        title: section.title,
                        description: section.description ?? '',
                        fields: section.fields.map((field) => ({
                            key: field.key,
                            type: field.type,
                            label: field.label,
                            required: field.required,
                            placeholder: field.placeholder ?? '',
                            help_text: field.help_text ?? '',
                            maps_to: field.maps_to ?? '',
                            ...(hasOptions(field.type)
                                ? { options: field.options ?? [] }
                                : {}),
                        })),
                    })),
                },
                consent_config: consentConfig
                    ? {
                          title: consentConfig.title,
                          text: consentConfig.text,
                          required: consentConfig.signatureRequired
                              ? true
                              : consentConfig.required,
                          signature_required: consentConfig.signatureRequired,
                      }
                    : null,
            },
            {
                preserveScroll: true,
                onError: (errors) => {
                    setServerErrors(errors);

                    const erroredKeys = new Set<string>();
                    for (const errorKey of Object.keys(errors)) {
                        const match = /^sections\.(\d+)(?:\.|$)/.exec(errorKey);
                        if (match) {
                            const sectionIdx = Number.parseInt(match[1], 10);
                            const targetSection = sections[sectionIdx];
                            if (targetSection) {
                                erroredKeys.add(targetSection.key);
                            }
                        }
                    }

                    if (erroredKeys.size > 0) {
                        setExpandedSections((current) => {
                            const next = new Set(current);
                            erroredKeys.forEach((key) => next.add(key));
                            return next;
                        });
                    }
                },
                onFinish: () => {
                    setIsSaving(false);
                },
            },
        );
    };

    const handlePublishStatus = () => {
        if (!activeForm) {
            return;
        }

        setIsTransitioning(true);
        setServerErrors({});
        router.post(
            publishIntakeForm.url(activeForm.id),
            {},
            {
                preserveScroll: true,
                onError: (errors) => setServerErrors(errors),
                onFinish: () => setIsTransitioning(false),
            },
        );
    };

    const handleCloseStatus = () => {
        if (!activeForm) {
            return;
        }

        setIsTransitioning(true);
        setServerErrors({});
        router.post(
            closeIntakeForm.url(activeForm.id),
            {},
            {
                preserveScroll: true,
                onError: (errors) => setServerErrors(errors),
                onFinish: () => {
                    setIsTransitioning(false);
                    setCloseDialogOpen(false);
                },
            },
        );
    };

    const handleReopenStatus = () => {
        if (!activeForm) {
            return;
        }

        setIsTransitioning(true);
        setServerErrors({});
        router.post(
            reopenIntakeForm.url(activeForm.id),
            {},
            {
                preserveScroll: true,
                onError: (errors) => setServerErrors(errors),
                onFinish: () => setIsTransitioning(false),
            },
        );
    };

    const collectAllFieldKeys = () => {
        const keys = new Set<string>();

        for (const section of sections) {
            for (const field of section.fields) {
                keys.add(field.key);
            }
        }

        return keys;
    };

    const updateSection = (
        sectionIndex: number,
        updater: (section: IntakeSectionDefinition) => IntakeSectionDefinition,
    ) => {
        setSections((current) =>
            current.map((section, idx) =>
                idx === sectionIndex ? updater(section) : section,
            ),
        );
    };

    const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
    const [expandedSections, setExpandedSections] = useState<Set<string>>(
        () => new Set(),
    );

    const toggleSection = (sectionKey: string) => {
        setExpandedSections((current) => {
            const next = new Set(current);
            if (next.has(sectionKey)) {
                next.delete(sectionKey);
            } else {
                next.add(sectionKey);
            }

            return next;
        });
    };

    const allSectionsExpanded =
        sections.length > 0 &&
        sections.every((section) => expandedSections.has(section.key));

    const toggleExpandAll = () => {
        if (allSectionsExpanded) {
            setExpandedSections(new Set());
        } else {
            setExpandedSections(
                new Set(sections.map((section) => section.key)),
            );
        }
    };

    const addSection = () => {
        const existingSectionKeys = new Set(sections.map((s) => s.key));
        const sectionKey = makeUniqueKey(
            `section_${sections.length + 1}`,
            existingSectionKeys,
            'section',
        );
        const existingFieldKeys = collectAllFieldKeys();
        const fieldKey = makeUniqueKey(
            `field_${existingFieldKeys.size + 1}`,
            existingFieldKeys,
            'field',
        );

        setSections((current) => [
            ...current,
            {
                key: sectionKey,
                title: 'New section',
                fields: [
                    {
                        key: fieldKey,
                        type: 'text',
                        label: 'New question',
                        required: false,
                    },
                ],
            },
        ]);
        setExpandedSections((current) => {
            const next = new Set(current);
            next.add(sectionKey);

            return next;
        });
        setEditingFieldKey(fieldKey);

        window.setTimeout(() => {
            sectionRefs.current[sectionKey]?.scrollIntoView({
                behavior: 'smooth',
                block: 'nearest',
            });
            document.getElementById(`section-title-${sectionKey}`)?.focus();
        }, 60);
    };

    const removeSection = (sectionIndex: number) => {
        const target = sections[sectionIndex];

        if (
            !target ||
            sections.length <= 1 ||
            sectionHasProtectedField(target)
        ) {
            return;
        }

        setSections((current) =>
            current.filter((_, idx) => idx !== sectionIndex),
        );
    };

    const addField = (sectionIndex: number) => {
        const existingFieldKeys = collectAllFieldKeys();
        const fieldKey = makeUniqueKey(
            `field_${existingFieldKeys.size + 1}`,
            existingFieldKeys,
            'field',
        );

        updateSection(sectionIndex, (section) => ({
            ...section,
            fields: [
                ...section.fields,
                {
                    key: fieldKey,
                    type: 'text',
                    label: 'New question',
                    required: false,
                },
            ],
        }));
        setEditingFieldKey(fieldKey);
    };

    const updateField = (
        sectionIndex: number,
        fieldIndex: number,
        updater: (field: IntakeFieldDefinition) => IntakeFieldDefinition,
    ) => {
        updateSection(sectionIndex, (section) => ({
            ...section,
            fields: section.fields.map((field, idx) =>
                idx === fieldIndex ? updater(field) : field,
            ),
        }));
    };

    const removeField = (sectionIndex: number, fieldIndex: number) => {
        const section = sections[sectionIndex];
        const field = section?.fields[fieldIndex];

        if (
            !section ||
            !field ||
            section.fields.length <= 1 ||
            isProtectedField(field)
        ) {
            return;
        }

        updateSection(sectionIndex, (current) => ({
            ...current,
            fields: current.fields.filter((_, idx) => idx !== fieldIndex),
        }));

        if (editingFieldKey === field.key) {
            setEditingFieldKey(null);
        }
    };

    const handleFieldTypeChange = (
        sectionIndex: number,
        fieldIndex: number,
        nextType: IntakeFieldType,
    ) => {
        updateField(sectionIndex, fieldIndex, (field) => {
            if (isProtectedNameField(field)) {
                return field;
            }

            if (hasOptions(nextType)) {
                const existingOptions =
                    field.options && field.options.length > 0
                        ? field.options
                        : [{ value: 'option_1', label: 'Option 1' }];

                return {
                    ...field,
                    type: nextType,
                    options: existingOptions,
                };
            }

            const { options: _removed, ...rest } = field;
            void _removed;

            return {
                ...rest,
                type: nextType,
            };
        });
    };

    const updateOptionLabel = (
        sectionIndex: number,
        fieldIndex: number,
        optionIndex: number,
        label: string,
    ) => {
        updateField(sectionIndex, fieldIndex, (field) => {
            const currentOptions = field.options ?? [];
            const nextOptions: IntakeFieldOption[] = currentOptions.map(
                (option, idx) => {
                    if (idx !== optionIndex) {
                        return option;
                    }

                    const otherValues = new Set(
                        currentOptions
                            .filter((_, i) => i !== optionIndex)
                            .map((opt) => opt.value),
                    );
                    const nextValue = field.maps_to
                        ? option.value
                        : makeUniqueKey(
                              label,
                              otherValues,
                              `option_${optionIndex + 1}`,
                          );

                    return {
                        value: nextValue,
                        label,
                    };
                },
            );

            return {
                ...field,
                options: nextOptions,
            };
        });
    };

    const addOption = (sectionIndex: number, fieldIndex: number) => {
        updateField(sectionIndex, fieldIndex, (field) => {
            const currentOptions = field.options ?? [];
            const existingValues = new Set(currentOptions.map((o) => o.value));
            const nextIndex = currentOptions.length + 1;
            const nextValue = makeUniqueKey(
                `option_${nextIndex}`,
                existingValues,
                'option',
            );

            return {
                ...field,
                options: [
                    ...currentOptions,
                    { value: nextValue, label: `Option ${nextIndex}` },
                ],
            };
        });
    };

    const removeOption = (
        sectionIndex: number,
        fieldIndex: number,
        optionIndex: number,
    ) => {
        updateField(sectionIndex, fieldIndex, (field) => {
            const currentOptions = field.options ?? [];

            if (currentOptions.length <= 1) {
                return field;
            }

            return {
                ...field,
                options: currentOptions.filter((_, idx) => idx !== optionIndex),
            };
        });
    };

    const validationErrorEntries = Object.entries(serverErrors).filter(
        ([key]) => key !== 'status',
    );

    if (!activeForm) {
        return (
            <>
                <Head title="Intake Forms" />
                <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
                    <div>
                        <h1
                            data-tour="intake-forms-header"
                            className="text-2xl font-semibold tracking-tight text-foreground"
                        >
                            Intake Forms
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Configure your public check-in form, consent terms,
                            and version history.
                        </p>
                    </div>

                    <Card>
                        <CardHeader className="items-center text-center">
                            <span className="mb-2 flex size-12 items-center justify-center rounded-2xl bg-status-info text-status-info-foreground">
                                <FilePlus2
                                    aria-hidden="true"
                                    className="size-6"
                                />
                            </span>
                            <CardTitle>No intake form yet</CardTitle>
                            <CardDescription className="max-w-md">
                                Create a starter intake form with contact fields
                                and Data Privacy Act (RA 10173) consent. You can
                                customize every question before publishing.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="flex justify-center">
                            <Button
                                type="button"
                                onClick={handleCreateStarterForm}
                                disabled={isCreating}
                            >
                                <Plus aria-hidden="true" />
                                <span>
                                    {isCreating
                                        ? 'Creating…'
                                        : 'Create Intake Form'}
                                </span>
                            </Button>
                        </CardContent>
                    </Card>
                </div>
            </>
        );
    }

    const badge = statusBadgeMeta(activeForm.status, activeForm.isExpired);
    const nextVersionNumber = (activeForm.currentVersionNumber ?? 0) + 1;

    return (
        <>
            <Head title="Intake Forms" />

            <div className="flex flex-1 flex-col gap-5 p-4 md:p-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <h1
                                data-tour="intake-forms-header"
                                className="text-2xl font-semibold tracking-tight text-foreground"
                            >
                                Intake Forms
                            </h1>
                            <Badge variant={badge.variant}>{badge.label}</Badge>
                            {activeForm.currentVersionNumber !== null && (
                                <Badge variant="info" className="tabular-nums">
                                    v{activeForm.currentVersionNumber}
                                </Badge>
                            )}
                        </div>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            {activeForm.name} — edits publish as a new version
                            while keeping your link and QR code permanent.
                        </p>
                    </div>

                    <div
                        data-tour="intake-forms-actions"
                        className="flex flex-wrap items-center gap-2"
                    >
                        <Button
                            type="button"
                            variant="outline"
                            onClick={handleCopyLink}
                        >
                            {copiedLink ? (
                                <Check aria-hidden="true" />
                            ) : (
                                <Copy aria-hidden="true" />
                            )}
                            <span>
                                {copiedLink
                                    ? 'Copied Intake URL'
                                    : 'Copy Public Intake Link'}
                            </span>
                        </Button>

                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setQrOpen(true)}
                        >
                            <QrCode aria-hidden="true" />
                            <span>Show QR Code</span>
                        </Button>

                        {activeForm.status === 'draft' && (
                            <Button
                                type="button"
                                onClick={handlePublishStatus}
                                disabled={isTransitioning || isDirty}
                                title={
                                    isDirty
                                        ? 'Save your edits before publishing'
                                        : undefined
                                }
                            >
                                <Send aria-hidden="true" />
                                <span>Publish Form</span>
                            </Button>
                        )}

                        {activeForm.status === 'published' && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setCloseDialogOpen(true)}
                                disabled={isTransitioning}
                            >
                                <span>Close Form</span>
                            </Button>
                        )}

                        {activeForm.status === 'closed' && (
                            <Button
                                type="button"
                                onClick={handleReopenStatus}
                                disabled={isTransitioning}
                            >
                                <RotateCcw aria-hidden="true" />
                                <span>Reopen Form</span>
                            </Button>
                        )}
                    </div>
                </div>

                {forms.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2">
                        {forms.map((item) => {
                            const itemSelected = item.id === activeForm.id;
                            return (
                                <Button
                                    key={item.id}
                                    type="button"
                                    size="sm"
                                    variant={
                                        itemSelected ? 'default' : 'outline'
                                    }
                                    onClick={() => handleSwitchForm(item.id)}
                                >
                                    <span>{item.name}</span>
                                    {item.currentVersionNumber !== null && (
                                        <span className="opacity-80 tabular-nums">
                                            v{item.currentVersionNumber}
                                        </span>
                                    )}
                                </Button>
                            );
                        })}
                    </div>
                )}

                {serverErrors.status && (
                    <Alert
                        variant="destructive"
                        className="border-destructive/30 bg-status-danger text-status-danger-foreground"
                    >
                        <AlertCircle aria-hidden="true" />
                        <AlertTitle>Status update blocked</AlertTitle>
                        <AlertDescription>
                            {serverErrors.status}
                        </AlertDescription>
                    </Alert>
                )}

                <Card>
                    <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                        <div>
                            <p className="text-xs text-muted-foreground">
                                Status
                            </p>
                            <div className="mt-1 flex items-center gap-2">
                                <Badge variant={badge.variant}>
                                    {badge.label}
                                </Badge>
                            </div>
                        </div>

                        <div>
                            <p className="text-xs text-muted-foreground">
                                Published Version
                            </p>
                            <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                                {activeForm.currentVersionNumber !== null
                                    ? `v${activeForm.currentVersionNumber}`
                                    : 'Not published'}
                            </p>
                        </div>

                        <div>
                            <p className="text-xs text-muted-foreground">
                                Total Submissions
                            </p>
                            <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                                {activeForm.totalSubmissionsCount}
                            </p>
                        </div>

                        <div>
                            <p className="text-xs text-muted-foreground">
                                Last Published
                            </p>
                            <p className="mt-1 text-sm font-medium text-foreground tabular-nums">
                                {activeForm.publishedAt ? (
                                    <FormattedTimestamp
                                        iso={activeForm.publishedAt}
                                    />
                                ) : (
                                    'Draft only'
                                )}
                            </p>
                        </div>
                    </CardContent>
                </Card>

                <div className="flex flex-wrap items-center gap-2 border-b pb-3">
                    <Button
                        type="button"
                        size="sm"
                        variant={tab === 'editor' ? 'default' : 'ghost'}
                        onClick={() => setTab('editor')}
                    >
                        <Pencil aria-hidden="true" />
                        <span>Editor</span>
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        variant={tab === 'preview' ? 'default' : 'ghost'}
                        onClick={() => setTab('preview')}
                    >
                        <Eye aria-hidden="true" />
                        <span>Live Preview</span>
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        variant={tab === 'history' ? 'default' : 'ghost'}
                        onClick={() => setTab('history')}
                    >
                        <History aria-hidden="true" />
                        <span className="tabular-nums">
                            Version History ({activeForm.versions.length})
                        </span>
                    </Button>
                </div>

                {tab === 'preview' && (
                    <IntakeFormPreview
                        formName={formName}
                        sections={sections}
                        consent={consentConfig}
                        organizationName={organization?.name ?? 'Workspace'}
                        clientLabel={labels.client}
                    />
                )}

                {tab === 'history' && (
                    <IntakeFormVersionHistory
                        versions={activeForm.versions}
                        currentVersionNumber={activeForm.currentVersionNumber}
                    />
                )}

                {tab === 'editor' && (
                    <div className="flex flex-col gap-5 pb-6">
                        {validationErrorEntries.length > 0 && (
                            <Alert
                                variant="destructive"
                                className="border-destructive/30 bg-status-danger text-status-danger-foreground"
                            >
                                <AlertCircle aria-hidden="true" />
                                <AlertTitle>
                                    Please fix the highlighted form issues
                                </AlertTitle>
                                <AlertDescription>
                                    <ul className="list-disc space-y-0.5 pl-4">
                                        {validationErrorEntries
                                            .slice(0, 6)
                                            .map(([key, message]) => (
                                                <li key={key}>{message}</li>
                                            ))}
                                    </ul>
                                </AlertDescription>
                            </Alert>
                        )}

                        <Card>
                            <CardHeader>
                                <CardTitle className="text-base">
                                    Form Title
                                </CardTitle>
                                <CardDescription>
                                    Displayed at the top of the public check-in
                                    page. Your public token stays unchanged.
                                </CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="flex flex-col gap-1.5 sm:max-w-lg">
                                    <Label htmlFor="intake-form-name">
                                        Form name
                                    </Label>
                                    <Input
                                        id="intake-form-name"
                                        value={formName}
                                        onChange={(event) =>
                                            setFormName(event.target.value)
                                        }
                                        placeholder="e.g. New Visitor Intake Form"
                                    />
                                    {serverErrors.name && (
                                        <p className="text-xs text-destructive">
                                            {serverErrors.name}
                                        </p>
                                    )}
                                </div>
                            </CardContent>
                        </Card>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm font-medium text-muted-foreground">
                                Form Sections ({sections.length})
                            </p>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={toggleExpandAll}
                            >
                                {allSectionsExpanded ? (
                                    <>
                                        <ChevronsDownUp aria-hidden="true" />
                                        <span>Collapse All</span>
                                    </>
                                ) : (
                                    <>
                                        <ChevronsUpDown aria-hidden="true" />
                                        <span>Expand All</span>
                                    </>
                                )}
                            </Button>
                        </div>

                        {sections.map((section, sectionIndex) => {
                            const cannotDeleteSection =
                                sections.length <= 1 ||
                                sectionHasProtectedField(section);
                            const isExpanded = expandedSections.has(
                                section.key,
                            );

                            return (
                                <Card
                                    key={section.key}
                                    ref={(el) => {
                                        sectionRefs.current[section.key] = el;
                                    }}
                                    className="py-0"
                                >
                                    <div
                                        role="button"
                                        tabIndex={0}
                                        aria-expanded={isExpanded}
                                        onClick={() =>
                                            toggleSection(section.key)
                                        }
                                        onKeyDown={(event) => {
                                            if (
                                                event.key === 'Enter' ||
                                                event.key === ' '
                                            ) {
                                                event.preventDefault();
                                                toggleSection(section.key);
                                            }
                                        }}
                                        className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:px-5"
                                    >
                                        <div className="flex min-w-0 items-center gap-2.5">
                                            {isExpanded ? (
                                                <ChevronDown
                                                    aria-hidden="true"
                                                    className="size-4 shrink-0 text-muted-foreground"
                                                />
                                            ) : (
                                                <ChevronRight
                                                    aria-hidden="true"
                                                    className="size-4 shrink-0 text-muted-foreground"
                                                />
                                            )}
                                            <span className="truncate text-sm font-semibold text-foreground">
                                                {section.title ||
                                                    'Untitled section'}
                                            </span>
                                            <Badge
                                                variant="outline"
                                                className="shrink-0 tabular-nums"
                                            >
                                                {section.fields.length}{' '}
                                                {section.fields.length === 1
                                                    ? 'field'
                                                    : 'fields'}
                                            </Badge>
                                        </div>

                                        <div
                                            className="flex shrink-0 items-center gap-1"
                                            onClick={(event) =>
                                                event.stopPropagation()
                                            }
                                        >
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                aria-label="Move section up"
                                                disabled={sectionIndex === 0}
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    setSections((current) =>
                                                        moveItem(
                                                            current,
                                                            sectionIndex,
                                                            -1,
                                                        ),
                                                    );
                                                }}
                                            >
                                                <ArrowUp aria-hidden="true" />
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                aria-label="Move section down"
                                                disabled={
                                                    sectionIndex ===
                                                    sections.length - 1
                                                }
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    setSections((current) =>
                                                        moveItem(
                                                            current,
                                                            sectionIndex,
                                                            1,
                                                        ),
                                                    );
                                                }}
                                            >
                                                <ArrowDown aria-hidden="true" />
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                aria-label="Remove section"
                                                disabled={cannotDeleteSection}
                                                title={
                                                    sectionHasProtectedField(
                                                        section,
                                                    )
                                                        ? 'Contains a core linking field'
                                                        : undefined
                                                }
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    removeSection(sectionIndex);
                                                }}
                                            >
                                                <Trash2 aria-hidden="true" />
                                            </Button>
                                        </div>
                                    </div>

                                    {isExpanded && (
                                        <>
                                            <CardHeader className="gap-3 border-t border-b border-dashed py-4">
                                                <div className="grid flex-1 gap-2 sm:grid-cols-2">
                                                    <div className="flex flex-col gap-1">
                                                        <Label
                                                            htmlFor={`section-title-${section.key}`}
                                                            className="text-xs text-muted-foreground"
                                                        >
                                                            Section title
                                                        </Label>
                                                        <Input
                                                            id={`section-title-${section.key}`}
                                                            value={
                                                                section.title
                                                            }
                                                            onChange={(event) =>
                                                                updateSection(
                                                                    sectionIndex,
                                                                    (
                                                                        current,
                                                                    ) => ({
                                                                        ...current,
                                                                        title: event
                                                                            .target
                                                                            .value,
                                                                    }),
                                                                )
                                                            }
                                                        />
                                                    </div>
                                                    <div className="flex flex-col gap-1">
                                                        <Label
                                                            htmlFor={`section-desc-${section.key}`}
                                                            className="text-xs text-muted-foreground"
                                                        >
                                                            Section description
                                                            (optional)
                                                        </Label>
                                                        <Input
                                                            id={`section-desc-${section.key}`}
                                                            value={
                                                                section.description ??
                                                                ''
                                                            }
                                                            onChange={(event) =>
                                                                updateSection(
                                                                    sectionIndex,
                                                                    (
                                                                        current,
                                                                    ) => ({
                                                                        ...current,
                                                                        description:
                                                                            event
                                                                                .target
                                                                                .value,
                                                                    }),
                                                                )
                                                            }
                                                            placeholder="Short helper note…"
                                                        />
                                                    </div>
                                                </div>
                                            </CardHeader>

                                            <CardContent className="flex flex-col gap-3 py-4">
                                                {section.fields.map(
                                                    (field, fieldIndex) => {
                                                        const isEditing =
                                                            editingFieldKey ===
                                                            field.key;
                                                        const nameLocked =
                                                            isProtectedNameField(
                                                                field,
                                                            );
                                                        const phoneLocked =
                                                            isProtectedPhoneField(
                                                                field,
                                                            );
                                                        const locked =
                                                            nameLocked ||
                                                            phoneLocked;

                                                        return (
                                                            <div
                                                                key={field.key}
                                                                className="rounded-xl border bg-background p-3.5"
                                                            >
                                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                                                                        <span className="truncate text-sm font-medium text-foreground">
                                                                            {field.label ||
                                                                                'Untitled field'}
                                                                        </span>
                                                                        <Badge variant="outline">
                                                                            {FIELD_TYPE_LABELS[
                                                                                field
                                                                                    .type
                                                                            ] ??
                                                                                field.type}
                                                                        </Badge>
                                                                        {field.required && (
                                                                            <Badge variant="warning">
                                                                                Required
                                                                            </Badge>
                                                                        )}
                                                                        {nameLocked && (
                                                                            <Badge variant="info">
                                                                                <Lock aria-hidden="true" />
                                                                                <span>
                                                                                    Core:{' '}
                                                                                    {
                                                                                        labels.client
                                                                                    }{' '}
                                                                                    Name
                                                                                </span>
                                                                            </Badge>
                                                                        )}
                                                                        {phoneLocked && (
                                                                            <Badge variant="info">
                                                                                <Lock aria-hidden="true" />
                                                                                <span>
                                                                                    Core:{' '}
                                                                                    {
                                                                                        labels.client
                                                                                    }{' '}
                                                                                    Phone
                                                                                </span>
                                                                            </Badge>
                                                                        )}
                                                                    </div>

                                                                    <div className="flex shrink-0 items-center gap-1">
                                                                        <Button
                                                                            type="button"
                                                                            variant="ghost"
                                                                            size="icon"
                                                                            aria-label={`Move ${field.label} up`}
                                                                            disabled={
                                                                                fieldIndex ===
                                                                                0
                                                                            }
                                                                            onClick={() =>
                                                                                updateSection(
                                                                                    sectionIndex,
                                                                                    (
                                                                                        current,
                                                                                    ) => ({
                                                                                        ...current,
                                                                                        fields: moveItem(
                                                                                            current.fields,
                                                                                            fieldIndex,
                                                                                            -1,
                                                                                        ),
                                                                                    }),
                                                                                )
                                                                            }
                                                                        >
                                                                            <ArrowUp aria-hidden="true" />
                                                                        </Button>
                                                                        <Button
                                                                            type="button"
                                                                            variant="ghost"
                                                                            size="icon"
                                                                            aria-label={`Move ${field.label} down`}
                                                                            disabled={
                                                                                fieldIndex ===
                                                                                section
                                                                                    .fields
                                                                                    .length -
                                                                                    1
                                                                            }
                                                                            onClick={() =>
                                                                                updateSection(
                                                                                    sectionIndex,
                                                                                    (
                                                                                        current,
                                                                                    ) => ({
                                                                                        ...current,
                                                                                        fields: moveItem(
                                                                                            current.fields,
                                                                                            fieldIndex,
                                                                                            1,
                                                                                        ),
                                                                                    }),
                                                                                )
                                                                            }
                                                                        >
                                                                            <ArrowDown aria-hidden="true" />
                                                                        </Button>
                                                                        <Button
                                                                            type="button"
                                                                            variant="outline"
                                                                            size="sm"
                                                                            onClick={() =>
                                                                                setEditingFieldKey(
                                                                                    isEditing
                                                                                        ? null
                                                                                        : field.key,
                                                                                )
                                                                            }
                                                                        >
                                                                            <span>
                                                                                {isEditing
                                                                                    ? 'Done'
                                                                                    : 'Edit'}
                                                                            </span>
                                                                        </Button>
                                                                        <Button
                                                                            type="button"
                                                                            variant="ghost"
                                                                            size="icon"
                                                                            aria-label={`Remove ${field.label}`}
                                                                            disabled={
                                                                                locked ||
                                                                                section
                                                                                    .fields
                                                                                    .length <=
                                                                                    1
                                                                            }
                                                                            title={
                                                                                locked
                                                                                    ? 'Core linking field cannot be removed'
                                                                                    : undefined
                                                                            }
                                                                            onClick={() =>
                                                                                removeField(
                                                                                    sectionIndex,
                                                                                    fieldIndex,
                                                                                )
                                                                            }
                                                                        >
                                                                            <Trash2 aria-hidden="true" />
                                                                        </Button>
                                                                    </div>
                                                                </div>

                                                                {isEditing && (
                                                                    <div className="mt-4 grid grid-cols-1 gap-4 border-t border-dashed pt-4 sm:grid-cols-2">
                                                                        <div className="flex flex-col gap-1.5">
                                                                            <Label
                                                                                htmlFor={`field-label-${field.key}`}
                                                                            >
                                                                                Field
                                                                                label
                                                                            </Label>
                                                                            <Input
                                                                                id={`field-label-${field.key}`}
                                                                                value={
                                                                                    field.label
                                                                                }
                                                                                onChange={(
                                                                                    event,
                                                                                ) =>
                                                                                    updateField(
                                                                                        sectionIndex,
                                                                                        fieldIndex,
                                                                                        (
                                                                                            current,
                                                                                        ) => ({
                                                                                            ...current,
                                                                                            label: event
                                                                                                .target
                                                                                                .value,
                                                                                        }),
                                                                                    )
                                                                                }
                                                                            />
                                                                        </div>

                                                                        <div className="flex flex-col gap-1.5">
                                                                            <Label
                                                                                htmlFor={`field-type-${field.key}`}
                                                                            >
                                                                                Field
                                                                                type
                                                                            </Label>
                                                                            <select
                                                                                id={`field-type-${field.key}`}
                                                                                disabled={
                                                                                    nameLocked
                                                                                }
                                                                                value={
                                                                                    field.type
                                                                                }
                                                                                onChange={(
                                                                                    event,
                                                                                ) =>
                                                                                    handleFieldTypeChange(
                                                                                        sectionIndex,
                                                                                        fieldIndex,
                                                                                        event
                                                                                            .target
                                                                                            .value as IntakeFieldType,
                                                                                    )
                                                                                }
                                                                                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60"
                                                                            >
                                                                                {FIELD_TYPE_OPTIONS.map(
                                                                                    (
                                                                                        option,
                                                                                    ) => (
                                                                                        <option
                                                                                            key={
                                                                                                option.value
                                                                                            }
                                                                                            value={
                                                                                                option.value
                                                                                            }
                                                                                        >
                                                                                            {
                                                                                                option.label
                                                                                            }
                                                                                        </option>
                                                                                    ),
                                                                                )}
                                                                            </select>
                                                                        </div>

                                                                        <div className="flex flex-col gap-1.5">
                                                                            <Label
                                                                                htmlFor={`field-placeholder-${field.key}`}
                                                                            >
                                                                                Placeholder
                                                                                (optional)
                                                                            </Label>
                                                                            <Input
                                                                                id={`field-placeholder-${field.key}`}
                                                                                value={
                                                                                    field.placeholder ??
                                                                                    ''
                                                                                }
                                                                                onChange={(
                                                                                    event,
                                                                                ) =>
                                                                                    updateField(
                                                                                        sectionIndex,
                                                                                        fieldIndex,
                                                                                        (
                                                                                            current,
                                                                                        ) => ({
                                                                                            ...current,
                                                                                            placeholder:
                                                                                                event
                                                                                                    .target
                                                                                                    .value,
                                                                                        }),
                                                                                    )
                                                                                }
                                                                            />
                                                                        </div>

                                                                        <div className="flex flex-col gap-1.5">
                                                                            <Label
                                                                                htmlFor={`field-help-${field.key}`}
                                                                            >
                                                                                Helper
                                                                                text
                                                                                (optional)
                                                                            </Label>
                                                                            <Input
                                                                                id={`field-help-${field.key}`}
                                                                                value={
                                                                                    field.help_text ??
                                                                                    ''
                                                                                }
                                                                                onChange={(
                                                                                    event,
                                                                                ) =>
                                                                                    updateField(
                                                                                        sectionIndex,
                                                                                        fieldIndex,
                                                                                        (
                                                                                            current,
                                                                                        ) => ({
                                                                                            ...current,
                                                                                            help_text:
                                                                                                event
                                                                                                    .target
                                                                                                    .value,
                                                                                        }),
                                                                                    )
                                                                                }
                                                                            />
                                                                        </div>

                                                                        <div className="flex items-center gap-2 sm:col-span-2">
                                                                            <Checkbox
                                                                                id={`field-required-${field.key}`}
                                                                                checked={
                                                                                    field.required
                                                                                }
                                                                                disabled={
                                                                                    nameLocked
                                                                                }
                                                                                onCheckedChange={(
                                                                                    checked,
                                                                                ) =>
                                                                                    updateField(
                                                                                        sectionIndex,
                                                                                        fieldIndex,
                                                                                        (
                                                                                            current,
                                                                                        ) => ({
                                                                                            ...current,
                                                                                            required:
                                                                                                checked ===
                                                                                                true,
                                                                                        }),
                                                                                    )
                                                                                }
                                                                            />
                                                                            <Label
                                                                                htmlFor={`field-required-${field.key}`}
                                                                                className="text-sm font-normal"
                                                                            >
                                                                                Required
                                                                                field
                                                                                {nameLocked &&
                                                                                    ` (always required for ${labels.client.toLowerCase()} linking)`}
                                                                            </Label>
                                                                        </div>

                                                                        {hasOptions(
                                                                            field.type,
                                                                        ) && (
                                                                            <div className="flex flex-col gap-2 rounded-lg border border-dashed bg-muted/30 p-3 sm:col-span-2">
                                                                                <div className="flex items-center justify-between gap-2">
                                                                                    <Label className="text-xs font-medium text-muted-foreground">
                                                                                        Choices
                                                                                    </Label>
                                                                                    <Button
                                                                                        type="button"
                                                                                        variant="outline"
                                                                                        size="sm"
                                                                                        onClick={() =>
                                                                                            addOption(
                                                                                                sectionIndex,
                                                                                                fieldIndex,
                                                                                            )
                                                                                        }
                                                                                    >
                                                                                        <Plus aria-hidden="true" />
                                                                                        <span>
                                                                                            Add
                                                                                            Option
                                                                                        </span>
                                                                                    </Button>
                                                                                </div>

                                                                                <div className="flex flex-col gap-2">
                                                                                    {(
                                                                                        field.options ??
                                                                                        []
                                                                                    ).map(
                                                                                        (
                                                                                            option,
                                                                                            optionIndex,
                                                                                        ) => (
                                                                                            <div
                                                                                                key={
                                                                                                    optionIndex
                                                                                                }
                                                                                                className="flex items-center gap-2"
                                                                                            >
                                                                                                <Input
                                                                                                    value={
                                                                                                        option.label
                                                                                                    }
                                                                                                    placeholder="Option label…"
                                                                                                    onChange={(
                                                                                                        event,
                                                                                                    ) =>
                                                                                                        updateOptionLabel(
                                                                                                            sectionIndex,
                                                                                                            fieldIndex,
                                                                                                            optionIndex,
                                                                                                            event
                                                                                                                .target
                                                                                                                .value,
                                                                                                        )
                                                                                                    }
                                                                                                />
                                                                                                <Button
                                                                                                    type="button"
                                                                                                    variant="ghost"
                                                                                                    size="icon"
                                                                                                    aria-label="Remove option"
                                                                                                    disabled={
                                                                                                        (
                                                                                                            field.options ??
                                                                                                            []
                                                                                                        )
                                                                                                            .length <=
                                                                                                        1
                                                                                                    }
                                                                                                    onClick={() =>
                                                                                                        removeOption(
                                                                                                            sectionIndex,
                                                                                                            fieldIndex,
                                                                                                            optionIndex,
                                                                                                        )
                                                                                                    }
                                                                                                >
                                                                                                    <Trash2 aria-hidden="true" />
                                                                                                </Button>
                                                                                            </div>
                                                                                        ),
                                                                                    )}
                                                                                </div>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    },
                                                )}

                                                <div>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() =>
                                                            addField(
                                                                sectionIndex,
                                                            )
                                                        }
                                                    >
                                                        <Plus aria-hidden="true" />
                                                        <span>Add Field</span>
                                                    </Button>
                                                </div>
                                            </CardContent>
                                        </>
                                    )}
                                </Card>
                            );
                        })}

                        <div>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={addSection}
                            >
                                <Plus aria-hidden="true" />
                                <span>Add Section</span>
                            </Button>
                        </div>

                        <Card>
                            <CardHeader>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <ShieldCheck
                                            aria-hidden="true"
                                            className="size-5 text-primary"
                                        />
                                        <CardTitle className="text-base">
                                            Consent &amp; Authorization (RA
                                            10173)
                                        </CardTitle>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Checkbox
                                            id="consent-enabled"
                                            checked={consentConfig !== null}
                                            onCheckedChange={(checked) => {
                                                if (checked === true) {
                                                    setConsentConfig({
                                                        title: DEFAULT_CONSENT_TITLE,
                                                        text: DEFAULT_CONSENT_TEXT,
                                                        required: true,
                                                        signatureRequired: true,
                                                    });
                                                } else {
                                                    setConsentConfig(null);
                                                }
                                            }}
                                        />
                                        <Label
                                            htmlFor="consent-enabled"
                                            className="text-sm font-normal"
                                        >
                                            Include consent section
                                        </Label>
                                    </div>
                                </div>
                                <CardDescription>
                                    Every submission stores an immutable copy of
                                    this wording as it appeared when signed.
                                </CardDescription>
                            </CardHeader>

                            {consentConfig && (
                                <CardContent className="flex flex-col gap-4">
                                    <div className="flex flex-col gap-1.5 sm:max-w-lg">
                                        <Label htmlFor="consent-title">
                                            Consent title
                                        </Label>
                                        <Input
                                            id="consent-title"
                                            value={consentConfig.title}
                                            onChange={(event) =>
                                                setConsentConfig({
                                                    ...consentConfig,
                                                    title: event.target.value,
                                                })
                                            }
                                            placeholder="Consent & Authorization"
                                        />
                                    </div>

                                    <div className="flex flex-col gap-1.5">
                                        <Label htmlFor="consent-body">
                                            Consent body text
                                        </Label>
                                        <textarea
                                            id="consent-body"
                                            rows={5}
                                            value={consentConfig.text}
                                            onChange={(event) =>
                                                setConsentConfig({
                                                    ...consentConfig,
                                                    text: event.target.value,
                                                })
                                            }
                                            className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-relaxed text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                        />
                                    </div>

                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
                                        <div className="flex items-center gap-2">
                                            <Checkbox
                                                id="consent-required"
                                                checked={
                                                    consentConfig.signatureRequired
                                                        ? true
                                                        : consentConfig.required
                                                }
                                                disabled={
                                                    consentConfig.signatureRequired
                                                }
                                                onCheckedChange={(checked) =>
                                                    setConsentConfig({
                                                        ...consentConfig,
                                                        required:
                                                            checked === true,
                                                    })
                                                }
                                            />
                                            <Label
                                                htmlFor="consent-required"
                                                className="text-sm font-normal"
                                            >
                                                Require consent checkbox
                                            </Label>
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <Checkbox
                                                id="consent-signature-required"
                                                checked={
                                                    consentConfig.signatureRequired
                                                }
                                                onCheckedChange={(checked) => {
                                                    const sigRequired =
                                                        checked === true;
                                                    setConsentConfig({
                                                        ...consentConfig,
                                                        signatureRequired:
                                                            sigRequired,
                                                        required: sigRequired
                                                            ? true
                                                            : consentConfig.required,
                                                    });
                                                }}
                                            />
                                            <Label
                                                htmlFor="consent-signature-required"
                                                className="text-sm font-normal"
                                            >
                                                Require touch signature &amp;
                                                signer identity
                                            </Label>
                                        </div>
                                    </div>
                                </CardContent>
                            )}
                        </Card>

                        <Card className="sticky bottom-4 z-10 border bg-card/95 backdrop-blur-xs">
                            <CardContent className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                                <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                                    {isDirty ? (
                                        <>
                                            <Badge variant="warning">
                                                Unsaved changes
                                            </Badge>
                                            <span>
                                                {activeForm.status === 'closed'
                                                    ? 'Reopen the form before publishing a new version.'
                                                    : `Publishing creates v${nextVersionNumber} without changing your QR code.`}
                                            </span>
                                        </>
                                    ) : (
                                        <span>
                                            All changes saved.
                                            {activeForm.currentVersionNumber !==
                                                null &&
                                                ` Currently showing v${activeForm.currentVersionNumber}.`}
                                        </span>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    {isDirty && (
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            onClick={handleResetEditor}
                                            disabled={isSaving}
                                        >
                                            Reset
                                        </Button>
                                    )}

                                    {activeForm.status === 'draft' && (
                                        <>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                onClick={() =>
                                                    handleSave(false)
                                                }
                                                disabled={isSaving}
                                            >
                                                <Save aria-hidden="true" />
                                                <span>
                                                    {isSaving
                                                        ? 'Saving…'
                                                        : 'Save Draft'}
                                                </span>
                                            </Button>
                                            <Button
                                                type="button"
                                                onClick={() => handleSave(true)}
                                                disabled={isSaving}
                                            >
                                                <Send aria-hidden="true" />
                                                <span>
                                                    {isSaving
                                                        ? 'Publishing…'
                                                        : `Save & Publish v${nextVersionNumber}`}
                                                </span>
                                            </Button>
                                        </>
                                    )}

                                    {activeForm.status === 'published' && (
                                        <Button
                                            type="button"
                                            onClick={() => handleSave(true)}
                                            disabled={isSaving}
                                        >
                                            <Send aria-hidden="true" />
                                            <span>
                                                {isSaving
                                                    ? 'Publishing…'
                                                    : `Save & Publish v${nextVersionNumber}`}
                                            </span>
                                        </Button>
                                    )}

                                    {activeForm.status === 'closed' && (
                                        <Button
                                            type="button"
                                            onClick={() => handleSave(false)}
                                            disabled={isSaving}
                                        >
                                            <Save aria-hidden="true" />
                                            <span>
                                                {isSaving
                                                    ? 'Saving…'
                                                    : 'Save Draft Changes'}
                                            </span>
                                        </Button>
                                    )}
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                )}
            </div>

            <Dialog open={closeDialogOpen} onOpenChange={setCloseDialogOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>Close {activeForm.name}?</DialogTitle>
                        <DialogDescription>
                            Visitors scanning your QR code will see a closed
                            notice. Past versions, signed consents, and
                            submissions stay preserved and you can reopen the
                            same link anytime.
                        </DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="gap-2 pt-2">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setCloseDialogOpen(false)}
                            disabled={isTransitioning}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="button"
                            variant="destructive"
                            onClick={handleCloseStatus}
                            disabled={isTransitioning}
                        >
                            {isTransitioning ? 'Closing…' : 'Close Form'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <IntakeQrDialog
                open={qrOpen}
                onOpenChange={setQrOpen}
                url={activeForm.publicIntakeUrl}
                qrSvg={activeForm.publicIntakeQrSvg}
                formName={activeForm.name}
            />
        </>
    );
}
