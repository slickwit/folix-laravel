import { Eye, PenLine, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import type {
    IntakeConsentConfig,
    IntakeFieldDefinition,
    IntakeSectionDefinition,
} from '@/types';

type IntakeFormPreviewProps = {
    formName: string;
    sections: IntakeSectionDefinition[];
    consent: IntakeConsentConfig | null;
    organizationName: string;
    clientLabel: string;
};

function isFullWidthField(field: IntakeFieldDefinition): boolean {
    return (
        field.type === 'textarea' ||
        field.type === 'checkbox' ||
        field.type === 'checkbox_group' ||
        field.type === 'yes_no' ||
        field.maps_to === 'client.display_name'
    );
}

function defaultPlaceholder(field: IntakeFieldDefinition): string | undefined {
    if (field.placeholder) {
        return field.placeholder;
    }

    if (field.type === 'tel') {
        return '+63 917 000 0000';
    }

    if (field.type === 'email') {
        return 'name@example.com';
    }

    return undefined;
}

export function IntakeFormPreview({
    formName,
    sections,
    consent,
    organizationName,
    clientLabel,
}: IntakeFormPreviewProps) {
    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed bg-muted/40 px-4 py-3 text-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                    <Eye aria-hidden="true" className="size-4 text-primary" />
                    <span>
                        Previewing your current editor state as{' '}
                        <strong className="font-medium text-foreground">
                            {clientLabel.toLowerCase()}
                        </strong>{' '}
                        visitors see it on mobile or tablet.
                    </span>
                </div>
                <Badge variant="info">Read-only preview</Badge>
            </div>

            <Card className="mx-auto w-full max-w-2xl overflow-hidden py-0">
                <div className="flex items-center justify-between border-b border-dashed border-border/80 bg-muted/30 px-5 py-4 sm:px-8">
                    <div>
                        <p className="text-sm font-semibold text-foreground">
                            {organizationName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            Public Intake Check-In
                        </p>
                    </div>
                    <Badge variant="outline">Preview</Badge>
                </div>

                <div className="border-b border-dashed border-border/80 px-5 py-6 sm:px-8">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
                            {formName || 'Untitled Intake Form'}
                        </h2>
                        {sections.length > 1 && (
                            <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                {sections.length} sections
                            </span>
                        )}
                    </div>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                        Complete the details below to check in. Fields marked
                        with{' '}
                        <span className="font-medium text-destructive">*</span>{' '}
                        are required.
                    </p>
                </div>

                <div className="divide-y divide-dashed divide-border/80">
                    {sections.map((section, sectionIndex) => (
                        <section
                            key={section.key}
                            className="px-5 py-6 sm:px-8"
                        >
                            <div className="mb-5">
                                <h3 className="text-lg font-semibold tracking-tight text-foreground">
                                    {sections.length > 1
                                        ? `${sectionIndex + 1}. ${section.title || 'Untitled section'}`
                                        : section.title || 'Untitled section'}
                                </h3>
                                {section.description && (
                                    <p className="mt-1 text-sm text-muted-foreground">
                                        {section.description}
                                    </p>
                                )}
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                {section.fields.map((field) => {
                                    const spanClass = isFullWidthField(field)
                                        ? 'sm:col-span-2'
                                        : '';

                                    if (field.type === 'yes_no') {
                                        return (
                                            <div
                                                key={field.key}
                                                className={`flex flex-col gap-2 ${spanClass}`}
                                            >
                                                <span className="text-sm font-medium text-foreground">
                                                    {field.label ||
                                                        'Untitled question'}
                                                    {field.required && (
                                                        <span className="ml-1 text-destructive">
                                                            *
                                                        </span>
                                                    )}
                                                </span>
                                                <div className="grid grid-cols-2 gap-3 sm:max-w-xs">
                                                    <div className="flex min-h-11 items-center justify-center rounded-xl border border-input bg-card px-4 py-2 text-sm font-medium text-muted-foreground">
                                                        Yes
                                                    </div>
                                                    <div className="flex min-h-11 items-center justify-center rounded-xl border border-input bg-card px-4 py-2 text-sm font-medium text-muted-foreground">
                                                        No
                                                    </div>
                                                </div>
                                                {field.help_text && (
                                                    <p className="text-xs text-muted-foreground">
                                                        {field.help_text}
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    }

                                    if (field.type === 'checkbox_group') {
                                        return (
                                            <div
                                                key={field.key}
                                                className={`flex flex-col gap-2 ${spanClass}`}
                                            >
                                                <span className="text-sm font-medium text-foreground">
                                                    {field.label ||
                                                        'Untitled checkbox list'}
                                                    {field.required && (
                                                        <span className="ml-1 text-destructive">
                                                            *
                                                        </span>
                                                    )}
                                                </span>
                                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                                    {(field.options ?? []).map(
                                                        (option, idx) => (
                                                            <div
                                                                key={`${option.value}-${idx}`}
                                                                className="flex min-h-11 items-center gap-3 rounded-xl border border-input bg-card px-3.5 py-2 text-sm text-foreground"
                                                            >
                                                                <span className="size-4 shrink-0 rounded border border-input bg-background" />
                                                                <span className="truncate">
                                                                    {option.label ||
                                                                        'Option'}
                                                                </span>
                                                            </div>
                                                        ),
                                                    )}
                                                </div>
                                                {field.help_text && (
                                                    <p className="text-xs text-muted-foreground">
                                                        {field.help_text}
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    }

                                    if (field.type === 'checkbox') {
                                        return (
                                            <div
                                                key={field.key}
                                                className={`flex flex-col gap-1.5 ${spanClass}`}
                                            >
                                                <div className="flex min-h-11 items-start gap-3 rounded-xl border border-input bg-card p-3.5 text-sm font-medium text-foreground">
                                                    <span className="mt-0.5 size-4 shrink-0 rounded border border-input bg-background" />
                                                    <span className="leading-snug">
                                                        {field.label ||
                                                            'Untitled checkbox'}
                                                        {field.required && (
                                                            <span className="ml-1 text-destructive">
                                                                *
                                                            </span>
                                                        )}
                                                    </span>
                                                </div>
                                                {field.help_text && (
                                                    <p className="text-xs text-muted-foreground">
                                                        {field.help_text}
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    }

                                    return (
                                        <div
                                            key={field.key}
                                            className={`flex min-w-0 flex-col gap-1.5 ${spanClass}`}
                                        >
                                            <span className="text-sm font-medium text-foreground">
                                                {field.label ||
                                                    'Untitled field'}
                                                {field.required && (
                                                    <span className="ml-1 text-destructive">
                                                        *
                                                    </span>
                                                )}
                                            </span>
                                            {field.type === 'textarea' ? (
                                                <textarea
                                                    disabled
                                                    rows={3}
                                                    placeholder={defaultPlaceholder(
                                                        field,
                                                    )}
                                                    className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-muted-foreground opacity-90"
                                                />
                                            ) : field.type === 'select' ? (
                                                <select
                                                    disabled
                                                    defaultValue=""
                                                    className="min-h-11 w-full min-w-0 max-w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-muted-foreground opacity-90"
                                                >
                                                    <option value="">
                                                        Select an option…
                                                    </option>
                                                    {(field.options ?? []).map(
                                                        (option, idx) => (
                                                            <option
                                                                key={`${option.value}-${idx}`}
                                                                value={
                                                                    option.value
                                                                }
                                                            >
                                                                {option.label ||
                                                                    'Option'}
                                                            </option>
                                                        ),
                                                    )}
                                                </select>
                                            ) : (
                                                <input
                                                    disabled
                                                    type={
                                                        field.type ===
                                                            'email' ||
                                                        field.type === 'tel' ||
                                                        field.type === 'date'
                                                            ? field.type
                                                            : 'text'
                                                    }
                                                    placeholder={defaultPlaceholder(
                                                        field,
                                                    )}
                                                    className={`${field.type === 'date' ? 'flex h-11 appearance-none items-center' : 'min-h-11'} w-full min-w-0 max-w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-muted-foreground opacity-90`}
                                                />
                                            )}
                                            {field.help_text && (
                                                <p className="text-xs text-muted-foreground">
                                                    {field.help_text}
                                                </p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </section>
                    ))}

                    {consent && (
                        <section className="bg-muted/40 px-5 py-6 sm:px-8">
                            <div className="mb-3 flex items-center gap-2">
                                <ShieldCheck
                                    aria-hidden="true"
                                    className="size-5 text-primary"
                                />
                                <h3 className="text-lg font-semibold tracking-tight text-foreground">
                                    {consent.title || 'Consent & Authorization'}
                                </h3>
                            </div>

                            <div className="rounded-xl border border-border/80 bg-card p-4">
                                <p className="text-sm leading-relaxed whitespace-pre-line text-foreground/90">
                                    {consent.text ||
                                        'Enter consent wording in the Editor tab.'}
                                </p>
                            </div>

                            <div className="mt-4 flex min-h-11 items-start gap-3 rounded-xl border border-input bg-card p-3.5 text-sm font-medium text-foreground">
                                <span className="mt-0.5 size-4 shrink-0 rounded border border-input bg-background" />
                                <span className="leading-snug">
                                    I have read, understood, and agree to the
                                    consent terms above.
                                    {(consent.required ||
                                        consent.signatureRequired) && (
                                        <span className="ml-1 text-destructive">
                                            *
                                        </span>
                                    )}
                                </span>
                            </div>

                            {consent.signatureRequired && (
                                <div className="mt-4 flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-input bg-card px-4 py-8 text-center text-muted-foreground">
                                    <PenLine
                                        aria-hidden="true"
                                        className="size-5"
                                    />
                                    <span className="text-sm font-medium text-foreground">
                                        Touch / Mouse Signature Pad
                                    </span>
                                    <span className="text-xs">
                                        Visitors sign here and confirm their
                                        full name before submitting.
                                    </span>
                                </div>
                            )}
                        </section>
                    )}
                </div>

                <div className="border-t border-dashed border-border/80 bg-card px-5 py-5 sm:px-8">
                    <div className="flex min-h-12 w-full items-center justify-center rounded-lg bg-primary px-6 py-3 text-base font-semibold text-primary-foreground opacity-90">
                        Complete Check-In
                    </div>
                </div>
            </Card>
        </div>
    );
}
