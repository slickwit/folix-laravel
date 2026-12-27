import { Head, router, useForm } from '@inertiajs/react';
import {
    AlertCircle,
    CheckCircle2,
    Clock,
    Loader2,
    Phone,
    RotateCcw,
    ShieldCheck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
    show as showIntake,
    store as storeIntake,
} from '@/actions/App/Http/Controllers/PublicIntakeController';
import { IntakeSignaturePad } from '@/components/intake-signature-pad';
import IntakeLayout, {
    type IntakeOrganizationSummary,
} from '@/layouts/intake-layout';
import { formatPhPhoneDisplay, formatPhPhoneInput } from '@/lib/format-phone';

type FieldOption = {
    value: string;
    label: string;
};

type IntakeField = {
    key: string;
    type:
        | 'text'
        | 'tel'
        | 'email'
        | 'date'
        | 'textarea'
        | 'select'
        | 'checkbox'
        | 'yes_no'
        | 'checkbox_group'
        | string;
    label: string;
    required?: boolean;
    maps_to?: string;
    placeholder?: string;
    help_text?: string;
    options?: FieldOption[];
};

type IntakeSection = {
    key: string;
    title: string;
    description?: string;
    fields: IntakeField[];
};

type IntakeConsent = {
    title?: string;
    text: string;
    required: boolean;
    signatureRequired: boolean;
};

type IntakeVersionPayload = {
    id: string;
    versionNumber: number;
    name: string;
    sections: IntakeSection[];
    consent: IntakeConsent | null;
};

type IntakeFormSummary = {
    name: string;
    publicToken: string;
    isOpen: boolean;
    unavailableReason: 'closed' | 'expired' | 'subscription_inactive' | null;
};

type CheckedInPayload = {
    respondentName: string | null;
    submittedAt: string | null;
};

type ShowProps = {
    organization: IntakeOrganizationSummary;
    form: IntakeFormSummary;
    version: IntakeVersionPayload | null;
    checkedIn: CheckedInPayload | null;
};

type AnswerValue = string | boolean | string[] | null;

type IntakeFormState = {
    form_version_id: string;
    answers: Record<string, AnswerValue>;
    consented: boolean;
    signature_data: string;
    signer_name: string;
    signer_relationship: string;
};

function buildInitialAnswers(
    version: IntakeVersionPayload | null,
): Record<string, AnswerValue> {
    const initial: Record<string, AnswerValue> = {};

    if (!version) {
        return initial;
    }

    for (const section of version.sections) {
        for (const field of section.fields) {
            if (field.type === 'checkbox_group') {
                initial[field.key] = [];
            } else if (field.type === 'checkbox') {
                initial[field.key] = false;
            } else if (field.type === 'yes_no') {
                initial[field.key] = null;
            } else {
                initial[field.key] = '';
            }
        }
    }

    return initial;
}

function isFullWidthField(field: IntakeField): boolean {
    return (
        field.type === 'textarea' ||
        field.type === 'checkbox' ||
        field.type === 'checkbox_group' ||
        field.type === 'yes_no' ||
        field.maps_to === 'client.display_name'
    );
}

function defaultPlaceholder(field: IntakeField): string | undefined {
    if (field.placeholder) {
        return field.placeholder;
    }

    if (field.maps_to === 'client.display_name') {
        return 'Enter your full name…';
    }

    if (field.type === 'tel') {
        return '+63 917 000 0000…';
    }

    if (field.type === 'email') {
        return 'name@example.com…';
    }

    if (field.type === 'number') {
        return 'Enter a number…';
    }

    if (field.type === 'textarea') {
        return `Enter ${field.label.toLowerCase()}…`;
    }

    if (field.type === 'text') {
        return `Enter ${field.label.toLowerCase()}…`;
    }

    return undefined;
}

function hasAnyUserInput(
    data: IntakeFormState,
    version: IntakeVersionPayload | null,
): boolean {
    if (data.consented || data.signature_data !== '') {
        return true;
    }

    const fieldTypes = new Map<string, string>();

    if (version) {
        for (const section of version.sections) {
            for (const field of section.fields) {
                fieldTypes.set(field.key, field.type);
            }
        }
    }

    for (const [key, value] of Object.entries(data.answers)) {
        if (Array.isArray(value) && value.length > 0) {
            return true;
        }

        if (fieldTypes.get(key) === 'checkbox') {
            if (value === true) {
                return true;
            }

            continue;
        }

        if (typeof value === 'boolean') {
            return true;
        }

        if (typeof value === 'string' && value.trim() !== '') {
            return true;
        }
    }

    return false;
}

function focusFirstErrorField(errors: Record<string, string>): void {
    const keys = Object.keys(errors);

    if (keys.length === 0 || typeof document === 'undefined') {
        return;
    }

    for (const key of keys) {
        const elementId = key.startsWith('answers.')
            ? `field-${key.slice('answers.'.length)}`
            : `field-${key}`;
        const target = document.getElementById(elementId);

        if (target) {
            const prefersReducedMotion = window.matchMedia(
                '(prefers-reduced-motion: reduce)',
            ).matches;
            target.scrollIntoView({
                behavior: prefersReducedMotion ? 'auto' : 'smooth',
                block: 'center',
            });
            target.focus({ preventScroll: true });
            return;
        }
    }
}

function UnavailableView({
    organization,
    form,
}: {
    organization: IntakeOrganizationSummary;
    form: IntakeFormSummary;
}) {
    const isExpired = form.unavailableReason === 'expired';
    const isSubscriptionInactive =
        form.unavailableReason === 'subscription_inactive';

    return (
        <div className="flex flex-col gap-5 p-6 sm:p-9">
            <div className="flex size-12 items-center justify-center rounded-xl bg-status-info text-status-info-foreground">
                <Clock aria-hidden="true" className="size-6" />
            </div>

            <div className="flex flex-col gap-2">
                <h1 className="text-2xl font-semibold tracking-tight text-balance text-foreground">
                    {isSubscriptionInactive
                        ? 'Online Check-In Is Temporarily Unavailable'
                        : isExpired
                          ? 'This Intake Link Has Expired'
                          : 'This Form Is Currently Closed'}
                </h1>

                <p className="max-w-[60ch] text-base leading-relaxed text-muted-foreground">
                    {isSubscriptionInactive ? (
                        <>
                            Online check-in for{' '}
                            <span
                                translate="no"
                                className="font-medium text-foreground"
                            >
                                {organization.name}
                            </span>{' '}
                            is temporarily paused. Please check in directly with
                            the front desk when you arrive.
                        </>
                    ) : (
                        <>
                            <span
                                translate="no"
                                className="font-medium text-foreground"
                            >
                                {form.name}
                            </span>{' '}
                            is no longer accepting new responses online. Please
                            check in directly with the front desk at{' '}
                            <span
                                translate="no"
                                className="font-medium text-foreground"
                            >
                                {organization.name}
                            </span>
                            .
                        </>
                    )}
                </p>
            </div>

            {organization.phone && (
                <div className="pt-1">
                    <a
                        href={`tel:${organization.phone.replace(/\s+/g, '')}`}
                        className="inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-lg border border-input bg-card px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
                    >
                        <Phone
                            aria-hidden="true"
                            className="size-4 text-primary"
                        />
                        <span>
                            Call {formatPhPhoneDisplay(organization.phone)}
                        </span>
                    </a>
                </div>
            )}
        </div>
    );
}

function CheckedInView({
    organization,
    checkedIn,
    onNextClient,
    isResetting,
}: {
    organization: IntakeOrganizationSummary;
    checkedIn: CheckedInPayload;
    onNextClient: () => void;
    isResetting: boolean;
}) {
    const [formattedTime, setFormattedTime] = useState<string | null>(null);

    useEffect(() => {
        if (!checkedIn.submittedAt) {
            return;
        }

        const parsed = new Date(checkedIn.submittedAt);

        if (Number.isNaN(parsed.getTime())) {
            return;
        }

        setFormattedTime(
            new Intl.DateTimeFormat(undefined, {
                dateStyle: 'medium',
                timeStyle: 'short',
            }).format(parsed),
        );
    }, [checkedIn.submittedAt]);

    const nextLabel = `Next ${organization.labels.client}`;

    return (
        <div
            role="status"
            aria-live="polite"
            className="flex flex-col gap-6 p-6 sm:p-10"
        >
            <div className="flex size-14 items-center justify-center rounded-2xl bg-status-success text-status-success-foreground">
                <CheckCircle2 aria-hidden="true" className="size-8" />
            </div>

            <div className="flex flex-col gap-2.5">
                <h1 className="text-2xl font-semibold tracking-tight text-balance text-foreground sm:text-3xl">
                    {checkedIn.respondentName
                        ? `Thank You, ${checkedIn.respondentName} — You’re Checked In`
                        : 'Thank You — You’re Checked In'}
                </h1>

                <p className="max-w-[60ch] text-base leading-relaxed text-muted-foreground">
                    Your signed intake response has been saved for{' '}
                    <span
                        translate="no"
                        className="font-medium text-foreground"
                    >
                        {organization.name}
                    </span>
                    . Please have a seat and wait for a team member to call your
                    name.
                </p>

                {formattedTime && (
                    <p className="text-sm text-muted-foreground tabular-nums">
                        Recorded {formattedTime}
                    </p>
                )}
            </div>

            <div className="border-t border-dashed border-border/80 pt-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs leading-relaxed text-muted-foreground">
                        Using a shared waiting-room device? Reset the screen for
                        the next person.
                    </p>

                    <button
                        type="button"
                        onClick={onNextClient}
                        disabled={isResetting}
                        className="inline-flex min-h-12 shrink-0 touch-manipulation items-center justify-center gap-2 rounded-lg bg-primary px-5 py-3 text-base font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        {isResetting ? (
                            <Loader2
                                aria-hidden="true"
                                className="size-4 animate-spin"
                            />
                        ) : (
                            <RotateCcw aria-hidden="true" className="size-4" />
                        )}
                        <span>{isResetting ? 'Resetting…' : nextLabel}</span>
                    </button>
                </div>
            </div>
        </div>
    );
}

export default function Show({
    organization,
    form,
    version,
    checkedIn,
}: ShowProps) {
    const [showCheckedIn, setShowCheckedIn] = useState<boolean>(
        Boolean(checkedIn),
    );
    const [isResetting, setIsResetting] = useState(false);
    const [signingAs, setSigningAs] = useState<'self' | 'representative'>(
        'self',
    );
    const [signerNameTouched, setSignerNameTouched] = useState(false);

    useEffect(() => {
        setShowCheckedIn(Boolean(checkedIn));
    }, [checkedIn]);

    const primaryNameFieldKey = useMemo(() => {
        if (!version) {
            return null;
        }

        for (const section of version.sections) {
            for (const field of section.fields) {
                if (field.maps_to === 'client.display_name') {
                    return field.key;
                }
            }
        }

        return null;
    }, [version]);

    const { data, setData, post, processing, errors, reset, clearErrors } =
        useForm<IntakeFormState>({
            form_version_id: version?.id ?? '',
            answers: buildInitialAnswers(version),
            consented: false,
            signature_data: '',
            signer_name: '',
            signer_relationship: 'self',
        });

    const isDirty = useMemo(
        () => hasAnyUserInput(data, version),
        [data, version],
    );

    useEffect(() => {
        if (!isDirty || processing || showCheckedIn) {
            return;
        }

        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
        };

        window.addEventListener('beforeunload', handleBeforeUnload);

        return () => {
            window.removeEventListener('beforeunload', handleBeforeUnload);
        };
    }, [isDirty, processing, showCheckedIn]);

    const errorEntries = Object.entries(errors);
    const formBannerError = (errors as Record<string, string | undefined>).form;

    const updateAnswer = (key: string, value: AnswerValue) => {
        const updatedAnswers = {
            ...data.answers,
            [key]: value,
        };

        if (
            key === primaryNameFieldKey &&
            signingAs === 'self' &&
            !signerNameTouched &&
            typeof value === 'string'
        ) {
            setData((previous) => ({
                ...previous,
                answers: updatedAnswers,
                signer_name: value,
            }));
            return;
        }

        setData('answers', updatedAnswers);
    };

    const toggleCheckboxOption = (key: string, optionValue: string) => {
        const current = Array.isArray(data.answers[key])
            ? (data.answers[key] as string[])
            : [];
        const next = current.includes(optionValue)
            ? current.filter((item) => item !== optionValue)
            : [...current, optionValue];

        updateAnswer(key, next);
    };

    const handleSigningAsChange = (mode: 'self' | 'representative') => {
        setSigningAs(mode);

        if (mode === 'self') {
            const mappedName =
                primaryNameFieldKey &&
                typeof data.answers[primaryNameFieldKey] === 'string'
                    ? (data.answers[primaryNameFieldKey] as string)
                    : data.signer_name;

            setSignerNameTouched(false);
            setData((previous) => ({
                ...previous,
                signer_relationship: 'self',
                signer_name: mappedName,
            }));
            return;
        }

        setData((previous) => ({
            ...previous,
            signer_relationship:
                previous.signer_relationship === 'self'
                    ? ''
                    : previous.signer_relationship,
        }));
    };

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        post(storeIntake.url(form.publicToken), {
            preserveScroll: true,
            onError: (validationErrors) => {
                focusFirstErrorField(validationErrors);
            },
        });
    };

    const handleNextClient = () => {
        setIsResetting(true);
        reset();
        clearErrors();
        setSigningAs('self');
        setSignerNameTouched(false);
        setShowCheckedIn(false);

        router.visit(showIntake.url(form.publicToken), {
            replace: true,
            onFinish: () => {
                setIsResetting(false);
                window.scrollTo({ top: 0 });
            },
        });
    };

    const pageTitle = version?.name ?? form.name;

    return (
        <IntakeLayout organization={organization}>
            <Head title={`${pageTitle} — ${organization.name}`} />

            {showCheckedIn && checkedIn ? (
                <CheckedInView
                    organization={organization}
                    checkedIn={checkedIn}
                    onNextClient={handleNextClient}
                    isResetting={isResetting}
                />
            ) : !form.isOpen || !version ? (
                <UnavailableView organization={organization} form={form} />
            ) : (
                <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="flex flex-col"
                >
                    <div className="border-b border-dashed border-border/80 px-5 py-6 sm:px-8 sm:py-7">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h1 className="text-2xl font-semibold tracking-tight text-balance text-foreground sm:text-[1.65rem]">
                                {version.name}
                            </h1>

                            {version.sections.length > 1 && (
                                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                    {version.sections.length} sections
                                </span>
                            )}
                        </div>

                        <p className="mt-1.5 max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
                            Complete the details below to check in. Fields
                            marked with{' '}
                            <span className="font-medium text-destructive">
                                *
                            </span>{' '}
                            are required.
                        </p>

                        {errorEntries.length > 0 && (
                            <div
                                role="alert"
                                aria-live="polite"
                                className="mt-4 flex items-start gap-3 rounded-xl border border-destructive/20 bg-status-danger p-4 text-sm text-status-danger-foreground"
                            >
                                <AlertCircle
                                    aria-hidden="true"
                                    className="mt-0.5 size-4 shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="font-medium">
                                        {formBannerError ??
                                            `Please check ${errorEntries.length === 1 ? '1 highlighted field' : `${errorEntries.length} highlighted fields`} below and try again.`}
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="divide-y divide-dashed divide-border/80">
                        {version.sections.map((section, sectionIndex) => (
                            <section
                                key={section.key}
                                aria-labelledby={`section-${section.key}`}
                                className="px-5 py-6 sm:px-8 sm:py-7"
                            >
                                <div className="mb-5">
                                    <h2
                                        id={`section-${section.key}`}
                                        className="scroll-mt-6 text-lg font-semibold tracking-tight text-balance text-foreground"
                                    >
                                        {version.sections.length > 1
                                            ? `${sectionIndex + 1}. ${section.title}`
                                            : section.title}
                                    </h2>

                                    {section.description && (
                                        <p className="mt-1 max-w-[65ch] text-sm text-muted-foreground">
                                            {section.description}
                                        </p>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                                    {section.fields.map((field) => {
                                        const fieldId = `field-${field.key}`;
                                        const errorKey = `answers.${field.key}`;
                                        const fieldError = (
                                            errors as Record<
                                                string,
                                                string | undefined
                                            >
                                        )[errorKey];
                                        const errorId = fieldError
                                            ? `${fieldId}-error`
                                            : undefined;
                                        const value = data.answers[field.key];
                                        const spanClass = isFullWidthField(
                                            field,
                                        )
                                            ? 'sm:col-span-2'
                                            : '';

                                        if (field.type === 'yes_no') {
                                            return (
                                                <fieldset
                                                    key={field.key}
                                                    id={fieldId}
                                                    tabIndex={-1}
                                                    aria-describedby={errorId}
                                                    className={`flex flex-col gap-2 ${spanClass}`}
                                                >
                                                    <legend className="text-sm font-medium text-foreground">
                                                        {field.label}
                                                        {field.required && (
                                                            <span
                                                                aria-hidden="true"
                                                                className="ml-1 text-destructive"
                                                            >
                                                                *
                                                            </span>
                                                        )}
                                                    </legend>

                                                    <div className="grid grid-cols-2 gap-3 sm:max-w-xs">
                                                        {(
                                                            [
                                                                [true, 'Yes'],
                                                                [false, 'No'],
                                                            ] as const
                                                        ).map(
                                                            ([
                                                                boolValue,
                                                                optionLabel,
                                                            ]) => {
                                                                const selected =
                                                                    value ===
                                                                    boolValue;

                                                                return (
                                                                    <label
                                                                        key={
                                                                            optionLabel
                                                                        }
                                                                        className={`flex min-h-12 cursor-pointer touch-manipulation items-center justify-center rounded-xl border px-4 py-2.5 text-base font-medium transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 ${
                                                                            selected
                                                                                ? 'border-primary bg-primary text-primary-foreground'
                                                                                : 'border-input bg-card text-foreground hover:bg-muted'
                                                                        }`}
                                                                    >
                                                                        <input
                                                                            type="radio"
                                                                            name={`answers[${field.key}]`}
                                                                            checked={
                                                                                selected
                                                                            }
                                                                            onChange={() =>
                                                                                updateAnswer(
                                                                                    field.key,
                                                                                    boolValue,
                                                                                )
                                                                            }
                                                                            className="sr-only"
                                                                        />
                                                                        <span>
                                                                            {
                                                                                optionLabel
                                                                            }
                                                                        </span>
                                                                    </label>
                                                                );
                                                            },
                                                        )}
                                                    </div>

                                                    {fieldError && (
                                                        <p
                                                            id={errorId}
                                                            className="text-sm text-destructive"
                                                        >
                                                            {fieldError}
                                                        </p>
                                                    )}
                                                </fieldset>
                                            );
                                        }

                                        if (field.type === 'checkbox_group') {
                                            const selectedValues =
                                                Array.isArray(value)
                                                    ? value
                                                    : [];

                                            return (
                                                <fieldset
                                                    key={field.key}
                                                    id={fieldId}
                                                    tabIndex={-1}
                                                    aria-describedby={errorId}
                                                    className={`flex flex-col gap-2.5 ${spanClass}`}
                                                >
                                                    <legend className="text-sm font-medium text-foreground">
                                                        {field.label}
                                                        {field.required && (
                                                            <span
                                                                aria-hidden="true"
                                                                className="ml-1 text-destructive"
                                                            >
                                                                *
                                                            </span>
                                                        )}
                                                    </legend>

                                                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                                        {(
                                                            field.options ?? []
                                                        ).map((option) => {
                                                            const checked =
                                                                selectedValues.includes(
                                                                    option.value,
                                                                );

                                                            return (
                                                                <label
                                                                    key={
                                                                        option.value
                                                                    }
                                                                    className={`flex min-h-12 cursor-pointer touch-manipulation items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 ${
                                                                        checked
                                                                            ? 'border-primary bg-accent text-foreground'
                                                                            : 'border-input bg-card text-foreground hover:bg-muted'
                                                                    }`}
                                                                >
                                                                    <input
                                                                        type="checkbox"
                                                                        name={`answers[${field.key}][]`}
                                                                        value={
                                                                            option.value
                                                                        }
                                                                        checked={
                                                                            checked
                                                                        }
                                                                        onChange={() =>
                                                                            toggleCheckboxOption(
                                                                                field.key,
                                                                                option.value,
                                                                            )
                                                                        }
                                                                        className="size-4 shrink-0 rounded border-input accent-primary"
                                                                    />
                                                                    <span className="min-w-0 break-words">
                                                                        {
                                                                            option.label
                                                                        }
                                                                    </span>
                                                                </label>
                                                            );
                                                        })}
                                                    </div>

                                                    {fieldError && (
                                                        <p
                                                            id={errorId}
                                                            className="text-sm text-destructive"
                                                        >
                                                            {fieldError}
                                                        </p>
                                                    )}
                                                </fieldset>
                                            );
                                        }

                                        if (field.type === 'checkbox') {
                                            const checked = value === true;

                                            return (
                                                <div
                                                    key={field.key}
                                                    className={`flex flex-col gap-1.5 ${spanClass}`}
                                                >
                                                    <label
                                                        htmlFor={fieldId}
                                                        className={`flex min-h-12 cursor-pointer touch-manipulation items-start gap-3 rounded-xl border bg-card p-3.5 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 ${
                                                            fieldError
                                                                ? 'border-destructive'
                                                                : checked
                                                                  ? 'border-primary bg-accent'
                                                                  : 'border-input hover:bg-muted/50'
                                                        }`}
                                                    >
                                                        <input
                                                            id={fieldId}
                                                            name={`answers[${field.key}]`}
                                                            type="checkbox"
                                                            checked={checked}
                                                            required={
                                                                field.required
                                                            }
                                                            aria-invalid={
                                                                Boolean(
                                                                    fieldError,
                                                                ) || undefined
                                                            }
                                                            aria-describedby={
                                                                errorId
                                                            }
                                                            onChange={(event) =>
                                                                updateAnswer(
                                                                    field.key,
                                                                    event.target
                                                                        .checked,
                                                                )
                                                            }
                                                            className="mt-0.5 size-5 shrink-0 rounded border-input accent-primary"
                                                        />
                                                        <span className="leading-snug text-foreground">
                                                            {field.label}
                                                            {field.required && (
                                                                <span
                                                                    aria-hidden="true"
                                                                    className="ml-1 text-destructive"
                                                                >
                                                                    *
                                                                </span>
                                                            )}
                                                        </span>
                                                    </label>

                                                    {field.help_text && (
                                                        <p className="text-xs text-muted-foreground">
                                                            {field.help_text}
                                                        </p>
                                                    )}

                                                    {fieldError && (
                                                        <p
                                                            id={errorId}
                                                            className="text-sm text-destructive"
                                                        >
                                                            {fieldError}
                                                        </p>
                                                    )}
                                                </div>
                                            );
                                        }

                                        const inputBaseClass = `w-full min-w-0 max-w-full rounded-xl border bg-background px-3.5 py-2.5 text-base text-foreground transition-colors placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                                            fieldError
                                                ? 'border-destructive'
                                                : 'border-input hover:border-foreground/30'
                                        }`;

                                        return (
                                            <div
                                                key={field.key}
                                                className={`flex min-w-0 flex-col gap-1.5 ${spanClass}`}
                                            >
                                                <label
                                                    htmlFor={fieldId}
                                                    className="text-sm font-medium text-foreground"
                                                >
                                                    {field.label}
                                                    {field.required && (
                                                        <span
                                                            aria-hidden="true"
                                                            className="ml-1 text-destructive"
                                                        >
                                                            *
                                                        </span>
                                                    )}
                                                </label>

                                                {field.type === 'textarea' ? (
                                                    <textarea
                                                        id={fieldId}
                                                        name={`answers[${field.key}]`}
                                                        rows={3}
                                                        required={
                                                            field.required
                                                        }
                                                        autoComplete="off"
                                                        placeholder={defaultPlaceholder(
                                                            field,
                                                        )}
                                                        value={
                                                            typeof value ===
                                                            'string'
                                                                ? value
                                                                : ''
                                                        }
                                                        aria-invalid={
                                                            Boolean(
                                                                fieldError,
                                                            ) || undefined
                                                        }
                                                        aria-describedby={
                                                            errorId
                                                        }
                                                        onChange={(event) =>
                                                            updateAnswer(
                                                                field.key,
                                                                field.type ===
                                                                    'tel'
                                                                    ? formatPhPhoneInput(
                                                                          event
                                                                              .target
                                                                              .value,
                                                                      )
                                                                    : event
                                                                          .target
                                                                          .value,
                                                            )
                                                        }
                                                        className={
                                                            inputBaseClass
                                                        }
                                                    />
                                                ) : field.type === 'select' ? (
                                                    <select
                                                        id={fieldId}
                                                        name={`answers[${field.key}]`}
                                                        required={
                                                            field.required
                                                        }
                                                        autoComplete="off"
                                                        value={
                                                            typeof value ===
                                                            'string'
                                                                ? value
                                                                : ''
                                                        }
                                                        aria-invalid={
                                                            Boolean(
                                                                fieldError,
                                                            ) || undefined
                                                        }
                                                        aria-describedby={
                                                            errorId
                                                        }
                                                        onChange={(event) =>
                                                            updateAnswer(
                                                                field.key,
                                                                field.type ===
                                                                    'tel'
                                                                    ? formatPhPhoneInput(
                                                                          event
                                                                              .target
                                                                              .value,
                                                                      )
                                                                    : event
                                                                          .target
                                                                          .value,
                                                            )
                                                        }
                                                        className={`min-h-12 ${inputBaseClass}`}
                                                    >
                                                        <option
                                                            value=""
                                                            className="bg-card text-foreground"
                                                        >
                                                            Select an option…
                                                        </option>
                                                        {(
                                                            field.options ?? []
                                                        ).map((option) => (
                                                            <option
                                                                key={
                                                                    option.value
                                                                }
                                                                value={
                                                                    option.value
                                                                }
                                                                className="bg-card text-foreground"
                                                            >
                                                                {option.label}
                                                            </option>
                                                        ))}
                                                    </select>
                                                ) : (
                                                    <input
                                                        id={fieldId}
                                                        name={`answers[${field.key}]`}
                                                        type={
                                                            field.type ===
                                                                'email' ||
                                                            field.type ===
                                                                'tel' ||
                                                            field.type ===
                                                                'date'
                                                                ? field.type
                                                                : 'text'
                                                        }
                                                        inputMode={
                                                            field.type === 'tel'
                                                                ? 'tel'
                                                                : field.type ===
                                                                    'email'
                                                                  ? 'email'
                                                                  : undefined
                                                        }
                                                        spellCheck={
                                                            field.type ===
                                                                'email' ||
                                                            field.type === 'tel'
                                                                ? false
                                                                : undefined
                                                        }
                                                        autoComplete="off"
                                                        autoCapitalize={
                                                            field.type ===
                                                                'text' &&
                                                            (field.maps_to ===
                                                                'client.display_name' ||
                                                                /name/i.test(
                                                                    field.key,
                                                                ))
                                                                ? 'words'
                                                                : undefined
                                                        }
                                                        required={
                                                            field.required
                                                        }
                                                        placeholder={defaultPlaceholder(
                                                            field,
                                                        )}
                                                        value={
                                                            typeof value ===
                                                            'string'
                                                                ? value
                                                                : ''
                                                        }
                                                        aria-invalid={
                                                            Boolean(
                                                                fieldError,
                                                            ) || undefined
                                                        }
                                                        aria-describedby={
                                                            errorId
                                                        }
                                                        onChange={(event) =>
                                                            updateAnswer(
                                                                field.key,
                                                                field.type ===
                                                                    'tel'
                                                                    ? formatPhPhoneInput(
                                                                          event
                                                                              .target
                                                                              .value,
                                                                      )
                                                                    : event
                                                                          .target
                                                                          .value,
                                                            )
                                                        }
                                                        className={`${field.type === 'date' ? 'flex h-12 appearance-none items-center' : 'min-h-12'} ${inputBaseClass}`}
                                                    />
                                                )}

                                                {field.help_text && (
                                                    <p className="text-xs text-muted-foreground">
                                                        {field.help_text}
                                                    </p>
                                                )}

                                                {fieldError && (
                                                    <p
                                                        id={errorId}
                                                        className="text-sm text-destructive"
                                                    >
                                                        {fieldError}
                                                    </p>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </section>
                        ))}

                        {version.consent && (
                            <section
                                aria-labelledby="section-consent"
                                className="bg-muted/40 px-5 py-6 sm:px-8 sm:py-7"
                            >
                                <div className="mb-4 flex items-center gap-2">
                                    <ShieldCheck
                                        aria-hidden="true"
                                        className="size-5 text-primary"
                                    />
                                    <h2
                                        id="section-consent"
                                        className="scroll-mt-6 text-lg font-semibold tracking-tight text-foreground"
                                    >
                                        {version.consent.title ||
                                            'Consent & Authorization'}
                                    </h2>
                                </div>

                                <div className="rounded-xl border border-border/80 bg-card p-4 sm:p-5">
                                    <p className="max-w-[68ch] text-sm leading-relaxed text-foreground/90">
                                        {version.consent.text}
                                    </p>
                                </div>

                                <div className="mt-4 flex flex-col gap-5">
                                    <div className="flex flex-col gap-1.5">
                                        <label
                                            htmlFor="field-consented"
                                            className={`flex min-h-12 cursor-pointer touch-manipulation items-start gap-3 rounded-xl border bg-card p-3.5 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 ${
                                                errors.consented
                                                    ? 'border-destructive'
                                                    : data.consented
                                                      ? 'border-primary'
                                                      : 'border-input hover:bg-muted/50'
                                            }`}
                                        >
                                            <input
                                                id="field-consented"
                                                name="consented"
                                                type="checkbox"
                                                checked={data.consented}
                                                aria-invalid={
                                                    Boolean(errors.consented) ||
                                                    undefined
                                                }
                                                aria-describedby={
                                                    errors.consented
                                                        ? 'field-consented-error'
                                                        : undefined
                                                }
                                                onChange={(event) =>
                                                    setData(
                                                        'consented',
                                                        event.target.checked,
                                                    )
                                                }
                                                className="mt-0.5 size-5 shrink-0 rounded border-input accent-primary"
                                            />
                                            <span className="leading-snug text-foreground">
                                                I have read, understood, and
                                                agree to the consent terms
                                                above.
                                                {version.consent.required && (
                                                    <span
                                                        aria-hidden="true"
                                                        className="ml-1 text-destructive"
                                                    >
                                                        *
                                                    </span>
                                                )}
                                            </span>
                                        </label>

                                        {errors.consented && (
                                            <p
                                                id="field-consented-error"
                                                className="text-sm text-destructive"
                                            >
                                                {errors.consented}
                                            </p>
                                        )}
                                    </div>

                                    {version.consent.signatureRequired && (
                                        <div className="flex flex-col gap-5 border-t border-dashed border-border/80 pt-5">
                                            <fieldset className="flex flex-col gap-2">
                                                <legend className="text-sm font-medium text-foreground">
                                                    Who Is Signing?
                                                </legend>

                                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                                    {(
                                                        [
                                                            ['self', 'Myself'],
                                                            [
                                                                'representative',
                                                                'Parent, Guardian, or Representative',
                                                            ],
                                                        ] as const
                                                    ).map(([mode, label]) => {
                                                        const active =
                                                            signingAs === mode;

                                                        return (
                                                            <label
                                                                key={mode}
                                                                className={`flex min-h-11 cursor-pointer touch-manipulation items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 ${
                                                                    active
                                                                        ? 'border-primary bg-card text-foreground'
                                                                        : 'border-input bg-card/70 text-muted-foreground hover:bg-card'
                                                                }`}
                                                            >
                                                                <input
                                                                    type="radio"
                                                                    name="signing_as"
                                                                    checked={
                                                                        active
                                                                    }
                                                                    onChange={() =>
                                                                        handleSigningAsChange(
                                                                            mode,
                                                                        )
                                                                    }
                                                                    className="size-4 shrink-0 accent-primary"
                                                                />
                                                                <span>
                                                                    {label}
                                                                </span>
                                                            </label>
                                                        );
                                                    })}
                                                </div>
                                            </fieldset>

                                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                                <div
                                                    className={`flex flex-col gap-1.5 ${
                                                        signingAs === 'self'
                                                            ? 'sm:col-span-2'
                                                            : ''
                                                    }`}
                                                >
                                                    <label
                                                        htmlFor="field-signer_name"
                                                        className="text-sm font-medium text-foreground"
                                                    >
                                                        Signer Full Name
                                                        <span
                                                            aria-hidden="true"
                                                            className="ml-1 text-destructive"
                                                        >
                                                            *
                                                        </span>
                                                    </label>
                                                    <input
                                                        id="field-signer_name"
                                                        name="signer_name"
                                                        type="text"
                                                        autoComplete="off"
                                                        autoCapitalize="words"
                                                        required
                                                        placeholder="Full name of person signing…"
                                                        value={data.signer_name}
                                                        aria-invalid={
                                                            Boolean(
                                                                errors.signer_name,
                                                            ) || undefined
                                                        }
                                                        aria-describedby={
                                                            errors.signer_name
                                                                ? 'field-signer_name-error'
                                                                : undefined
                                                        }
                                                        onChange={(event) => {
                                                            setSignerNameTouched(
                                                                true,
                                                            );
                                                            setData(
                                                                'signer_name',
                                                                event.target
                                                                    .value,
                                                            );
                                                        }}
                                                        className={`min-h-12 w-full rounded-xl border bg-background px-3.5 py-2.5 text-base text-foreground transition-colors placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                                                            errors.signer_name
                                                                ? 'border-destructive'
                                                                : 'border-input'
                                                        }`}
                                                    />
                                                    {errors.signer_name && (
                                                        <p
                                                            id="field-signer_name-error"
                                                            className="text-sm text-destructive"
                                                        >
                                                            {errors.signer_name}
                                                        </p>
                                                    )}
                                                </div>

                                                {signingAs ===
                                                    'representative' && (
                                                    <div className="flex flex-col gap-1.5">
                                                        <label
                                                            htmlFor="field-signer_relationship"
                                                            className="text-sm font-medium text-foreground"
                                                        >
                                                            Relationship to{' '}
                                                            {
                                                                organization
                                                                    .labels
                                                                    .client
                                                            }
                                                            <span
                                                                aria-hidden="true"
                                                                className="ml-1 text-destructive"
                                                            >
                                                                *
                                                            </span>
                                                        </label>
                                                        <input
                                                            id="field-signer_relationship"
                                                            name="signer_relationship"
                                                            type="text"
                                                            autoComplete="off"
                                                            required
                                                            placeholder="Parent, Guardian, Spouse…"
                                                            value={
                                                                data.signer_relationship
                                                            }
                                                            aria-invalid={
                                                                Boolean(
                                                                    errors.signer_relationship,
                                                                ) || undefined
                                                            }
                                                            aria-describedby={
                                                                errors.signer_relationship
                                                                    ? 'field-signer_relationship-error'
                                                                    : undefined
                                                            }
                                                            onChange={(event) =>
                                                                setData(
                                                                    'signer_relationship',
                                                                    event.target
                                                                        .value,
                                                                )
                                                            }
                                                            className={`min-h-12 w-full rounded-xl border bg-background px-3.5 py-2.5 text-base text-foreground transition-colors placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none ${
                                                                errors.signer_relationship
                                                                    ? 'border-destructive'
                                                                    : 'border-input'
                                                            }`}
                                                        />
                                                        {errors.signer_relationship && (
                                                            <p
                                                                id="field-signer_relationship-error"
                                                                className="text-sm text-destructive"
                                                            >
                                                                {
                                                                    errors.signer_relationship
                                                                }
                                                            </p>
                                                        )}
                                                    </div>
                                                )}
                                            </div>

                                            <div className="flex flex-col gap-1.5">
                                                <IntakeSignaturePad
                                                    id="field-signature_data"
                                                    value={data.signature_data}
                                                    disabled={processing}
                                                    hasError={Boolean(
                                                        errors.signature_data,
                                                    )}
                                                    describedBy={
                                                        errors.signature_data
                                                            ? 'field-signature_data-error'
                                                            : undefined
                                                    }
                                                    onChange={(dataUrl) =>
                                                        setData(
                                                            'signature_data',
                                                            dataUrl,
                                                        )
                                                    }
                                                />

                                                {errors.signature_data && (
                                                    <p
                                                        id="field-signature_data-error"
                                                        className="text-sm text-destructive"
                                                    >
                                                        {errors.signature_data}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </section>
                        )}
                    </div>

                    <div className="border-t border-dashed border-border/80 bg-card px-5 py-5 sm:px-8 sm:py-6">
                        <button
                            type="submit"
                            disabled={processing}
                            className="inline-flex min-h-13 w-full touch-manipulation items-center justify-center gap-2 rounded-lg bg-primary px-6 py-3.5 text-base font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-65"
                        >
                            {processing && (
                                <Loader2
                                    aria-hidden="true"
                                    className="size-5 animate-spin"
                                />
                            )}
                            <span>
                                {processing
                                    ? 'Checking In…'
                                    : 'Complete Check-In'}
                            </span>
                        </button>
                    </div>
                </form>
            )}
        </IntakeLayout>
    );
}
