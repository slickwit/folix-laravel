import { zodResolver } from '@hookform/resolvers/zod';
import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowLeft,
    ArrowRight,
    Building2,
    Check,
    Clock,
    Loader2,
    LogOut,
    PawPrint,
    PenTool,
    QrCode,
    Scissors,
    Sparkles,
    Stethoscope,
    Tags,
    Trash2,
    Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
    startTrial as startSetupTrial,
    store as storeSetup,
} from '@/actions/App/Http/Controllers/SetupController';
import AppLogoIcon from '@/components/app-logo-icon';
import { ImpersonationBanner } from '@/components/impersonation-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { formatPhPhoneDisplay, formatPhPhoneInput } from '@/lib/format-phone';
import { applyInertiaFormErrors } from '@/lib/inertia-form-errors';
import { cn } from '@/lib/utils';
import { logout } from '@/routes';

type PresetOption = {
    key: string;
    title: string;
    description: string;
    labels: Record<string, string>;
    catalog_count: number;
    default_accepts_third_party_payers?: boolean;
};

type SetupPageProps = {
    canManage: boolean;
    needsTrialStart: boolean;
    mustChangePassword: boolean;
    organization: {
        id: string;
        name: string;
        slogan: string;
        contactEmail?: string;
        address?: string;
        acceptsThirdPartyPayers?: boolean;
        isVatRegistered?: boolean;
        logoUrl: string | null;
        logoThumbUrl?: string | null;
        logoHeaderUrl?: string | null;
        timezone: string;
        phone: string;
        presetKey: string;
        trialDurationDays: number;
        subscriptionStatus: string;
        trialEndsAt: string | null;
    };
    presets: PresetOption[];
    timezones: string[];
};

const setupSchema = z.object({
    preset: z.string().min(1, 'Select a business type.'),
    name: z
        .string()
        .trim()
        .min(1, 'Organization name is required.')
        .max(255, 'Organization name must not exceed 255 characters.'),
    slogan: z.string().max(160, 'Slogan must not exceed 160 characters.'),
    contact_email: z
        .string()
        .max(160, 'Contact email must not exceed 160 characters.')
        .refine(
            (val) =>
                val.trim() === '' ||
                /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim()),
            'Enter a valid email address.',
        ),
    address: z.string().max(255, 'Address must not exceed 255 characters.'),
    timezone: z.string().min(1, 'Select a timezone.'),
    phone: z.string().max(40),
    accepts_third_party_payers: z.boolean(),
    is_vat_registered: z.boolean(),
    new_password: z.string(),
    new_password_confirmation: z.string(),
    seed_catalog: z.boolean(),
    create_intake_form: z.boolean(),
});

type SetupFormValues = z.infer<typeof setupSchema>;

const PRESET_ICONS: Record<string, typeof Building2> = {
    dental: Stethoscope,
    salon: Scissors,
    spa: Sparkles,
    pet_care: PawPrint,
    tattoo_studio: PenTool,
    general: Building2,
};

export default function SetupIndex({
    canManage,
    needsTrialStart,
    mustChangePassword,
    organization,
    presets,
    timezones,
}: SetupPageProps) {
    const [step, setStep] = useState<1 | 2 | 3>(1);
    const [processing, setProcessing] = useState(false);
    const [startingTrial, setStartingTrial] = useState(false);
    const logoInputRef = useRef<HTMLInputElement>(null);
    const [logoFile, setLogoFile] = useState<File | null>(null);
    const [logoPreview, setLogoPreview] = useState<string | null>(
        organization.logoHeaderUrl ?? organization.logoUrl,
    );
    const [removeLogo, setRemoveLogo] = useState(false);
    const [logoError, setLogoError] = useState<string | null>(null);

    const initialPreset =
        presets.find(
            (preset) => preset.key === (organization.presetKey || 'dental'),
        ) ?? presets[0];

    const form = useForm<SetupFormValues>({
        resolver: zodResolver(setupSchema),
        defaultValues: {
            preset: organization.presetKey || 'dental',
            name: organization.name,
            slogan: organization.slogan ?? '',
            contact_email: organization.contactEmail ?? '',
            address: organization.address ?? '',
            timezone: organization.timezone || 'Asia/Manila',
            phone: formatPhPhoneDisplay(organization.phone),
            accepts_third_party_payers:
                organization.acceptsThirdPartyPayers ??
                initialPreset?.default_accepts_third_party_payers ??
                (organization.presetKey || 'dental') === 'dental',
            is_vat_registered: organization.isVatRegistered ?? false,
            new_password: '',
            new_password_confirmation: '',
            seed_catalog: true,
            create_intake_form: true,
        },
    });

    const handleLogoSelected = (file: File | undefined) => {
        if (!file) {
            return;
        }
        setLogoError(null);
        const isSvg =
            file.type === 'image/svg+xml' ||
            file.name.toLowerCase().endsWith('.svg');
        const allowed = ['image/png', 'image/jpeg', 'image/webp'];
        if (!isSvg && !allowed.includes(file.type)) {
            setLogoError('Logo must be a PNG, JPG, WebP, or SVG image.');
            return;
        }
        if (isSvg && file.size > 512 * 1024) {
            setLogoError('SVG logo must not exceed 512 KB.');
            return;
        }
        if (!isSvg && file.size > 2 * 1024 * 1024) {
            setLogoError('Logo must not exceed 2 MB.');
            return;
        }
        setLogoFile(file);
        setRemoveLogo(false);
        setLogoPreview(URL.createObjectURL(file));
    };

    const handleRemoveLogo = () => {
        setLogoFile(null);
        setLogoPreview(null);
        setRemoveLogo(true);
        setLogoError(null);
        if (logoInputRef.current) {
            logoInputRef.current.value = '';
        }
    };

    const handleStartTrial = () => {
        setStartingTrial(true);
        router.post(
            startSetupTrial.url(),
            {},
            {
                preserveScroll: true,
                onFinish: () => setStartingTrial(false),
            },
        );
    };

    const selectedPresetKey = useWatch({
        control: form.control,
        name: 'preset',
    });
    const selectedPreset =
        presets.find((item) => item.key === selectedPresetKey) ?? presets[0];

    const goToStep2 = async () => {
        const valid = await form.trigger(['preset']);
        if (valid) {
            setStep(2);
        }
    };

    const goToStep3 = async () => {
        const valid = await form.trigger([
            'name',
            'slogan',
            'timezone',
            'phone',
        ]);
        if (valid) {
            setStep(3);
        }
    };

    const onSubmit = (values: SetupFormValues) => {
        if (mustChangePassword) {
            const password = values.new_password;
            const meetsStrength =
                password.length >= 12 &&
                /[a-z]/.test(password) &&
                /[A-Z]/.test(password) &&
                /\d/.test(password) &&
                /[^A-Za-z0-9]/.test(password);

            if (!meetsStrength) {
                form.setError('new_password', {
                    type: 'manual',
                    message:
                        'Password must be at least 12 characters and include uppercase, lowercase, a number, and a symbol.',
                });
                setStep(3);
                return;
            }
            if (values.new_password !== values.new_password_confirmation) {
                form.setError('new_password_confirmation', {
                    type: 'manual',
                    message: 'Passwords do not match.',
                });
                setStep(3);
                return;
            }
        }

        setProcessing(true);

        const payload = {
            ...values,
            ...(logoFile ? { logo: logoFile } : {}),
            ...(removeLogo ? { remove_logo: true } : {}),
        };

        router.post(storeSetup.url(), payload, {
            preserveScroll: true,
            forceFormData: true,
            onError: (errors: Record<string, string>) => {
                applyInertiaFormErrors(errors, form.setError);
                if (errors.logo) {
                    setLogoError(errors.logo);
                    setStep(2);
                } else if (errors.preset) {
                    setStep(1);
                } else if (
                    errors.name ||
                    errors.slogan ||
                    errors.timezone ||
                    errors.phone
                ) {
                    setStep(2);
                } else if (
                    errors.new_password ||
                    errors.new_password_confirmation
                ) {
                    setStep(3);
                }
            },
            onFinish: () => setProcessing(false),
        });
    };

    return (
        <>
            <Head title="Workspace Setup" />

            <ImpersonationBanner />

            <div className="flex min-h-dvh flex-col bg-background px-4 py-8 sm:px-6 lg:px-8">
                <header className="mx-auto flex w-full max-w-3xl items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <div className="flex aspect-square size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-900 shadow-xs dark:bg-slate-800">
                            <AppLogoIcon
                                className="size-5"
                                aria-hidden="true"
                            />
                        </div>
                        <span className="text-lg font-semibold tracking-tight text-foreground">
                            Folix
                        </span>
                    </div>

                    <Button asChild variant="ghost" size="sm">
                        <Link href={logout()} method="post" as="button">
                            <LogOut aria-hidden="true" />
                            <span>Log out</span>
                        </Link>
                    </Button>
                </header>

                <main className="mx-auto my-auto flex w-full max-w-3xl flex-col gap-6 py-8">
                    {!canManage ? (
                        <Card>
                            <CardHeader className="text-center">
                                <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                                    <Clock className="size-6" />
                                </div>
                                <CardTitle className="text-xl">
                                    Workspace setup in progress
                                </CardTitle>
                                <CardDescription>
                                    <strong>{organization.name}</strong> has not
                                    finished initial setup yet. Please ask the
                                    business owner to sign in and complete setup
                                    before accessing the workspace.
                                </CardDescription>
                            </CardHeader>
                        </Card>
                    ) : needsTrialStart ? (
                        <Card className="mx-auto w-full max-w-xl text-center">
                            <CardHeader className="items-center space-y-2">
                                <Badge
                                    variant="success"
                                    className="tabular-nums"
                                >
                                    {organization.trialDurationDays}-Day Free
                                    Trial
                                </Badge>
                                <CardTitle className="text-2xl">
                                    Welcome to Folix
                                </CardTitle>
                                <CardDescription className="max-w-md">
                                    Your workspace{' '}
                                    <strong className="text-foreground">
                                        {organization.name}
                                    </strong>{' '}
                                    is ready to configure. Start your{' '}
                                    {organization.trialDurationDays}-day free
                                    trial to unlock the setup wizard and begin
                                    onboarding clients.
                                </CardDescription>
                            </CardHeader>

                            <CardContent>
                                <ul className="mx-auto max-w-sm space-y-2 rounded-xl border bg-muted/30 p-4 text-left text-xs text-muted-foreground">
                                    <li className="flex items-center gap-2">
                                        <Check className="size-3.5 shrink-0 text-primary" />
                                        <span>
                                            Digital QR intake &amp; signed RA
                                            10173 consent forms
                                        </span>
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <Check className="size-3.5 shrink-0 text-primary" />
                                        <span>
                                            Client directory, appointments &amp;
                                            follow-up queues
                                        </span>
                                    </li>
                                    <li className="flex items-center gap-2">
                                        <Check className="size-3.5 shrink-0 text-primary" />
                                        <span>
                                            Service catalog, payment ledger
                                            &amp; printable summaries
                                        </span>
                                    </li>
                                </ul>
                            </CardContent>

                            <CardFooter className="justify-center">
                                <Button
                                    type="button"
                                    size="lg"
                                    disabled={startingTrial}
                                    onClick={handleStartTrial}
                                >
                                    {startingTrial && (
                                        <Loader2
                                            aria-hidden="true"
                                            className="animate-spin"
                                        />
                                    )}
                                    <span>
                                        Start {organization.trialDurationDays}
                                        -Day Free Trial
                                    </span>
                                </Button>
                            </CardFooter>
                        </Card>
                    ) : (
                        <>
                            <div className="space-y-2 text-center">
                                <Badge variant="outline">
                                    Step {step} of 3
                                </Badge>
                                <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                                    Set up your workspace
                                </h1>
                                <p className="text-sm text-muted-foreground">
                                    Tailor Folix&apos;s terminology, timezone,
                                    and starter templates for your business.
                                </p>
                            </div>

                            <div className="mx-auto flex w-full max-w-md items-center gap-2">
                                {[1, 2, 3].map((s) => (
                                    <div
                                        key={s}
                                        className={cn(
                                            'h-1.5 flex-1 rounded-full transition-colors',
                                            s <= step
                                                ? 'bg-primary'
                                                : 'bg-muted',
                                        )}
                                    />
                                ))}
                            </div>

                            <Form {...form}>
                                <form
                                    onSubmit={form.handleSubmit(onSubmit)}
                                    noValidate
                                >
                                    {step === 1 && (
                                        <Card>
                                            <CardHeader>
                                                <CardTitle>
                                                    Choose your business type
                                                </CardTitle>
                                                <CardDescription>
                                                    This sets your default
                                                    display labels and starter
                                                    templates. Everything stays
                                                    customizable later.
                                                </CardDescription>
                                            </CardHeader>

                                            <CardContent className="space-y-5">
                                                <FormField
                                                    control={form.control}
                                                    name="preset"
                                                    render={({ field }) => (
                                                        <FormItem>
                                                            <div
                                                                role="radiogroup"
                                                                aria-label="Business type"
                                                                className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
                                                            >
                                                                {presets.map(
                                                                    (
                                                                        preset,
                                                                    ) => {
                                                                        const Icon =
                                                                            PRESET_ICONS[
                                                                                preset
                                                                                    .key
                                                                            ] ??
                                                                            Building2;
                                                                        const isSelected =
                                                                            field.value ===
                                                                            preset.key;

                                                                        return (
                                                                            <button
                                                                                key={
                                                                                    preset.key
                                                                                }
                                                                                type="button"
                                                                                role="radio"
                                                                                aria-checked={
                                                                                    isSelected
                                                                                }
                                                                                onClick={() => {
                                                                                    field.onChange(
                                                                                        preset.key,
                                                                                    );
                                                                                    form.setValue(
                                                                                        'accepts_third_party_payers',
                                                                                        preset.default_accepts_third_party_payers ??
                                                                                            preset.key ===
                                                                                                'dental',
                                                                                    );
                                                                                }}
                                                                                className={cn(
                                                                                    'flex cursor-pointer flex-col items-start gap-2 rounded-xl border p-4 text-left transition-all',
                                                                                    isSelected
                                                                                        ? 'border-primary bg-primary/5 ring-1 ring-primary'
                                                                                        : 'border-border bg-card hover:border-primary/40 hover:bg-muted/40',
                                                                                )}
                                                                            >
                                                                                <div className="flex w-full items-center justify-between">
                                                                                    <div className="flex items-center gap-2">
                                                                                        <Icon
                                                                                            aria-hidden="true"
                                                                                            className={cn(
                                                                                                'size-4',
                                                                                                isSelected
                                                                                                    ? 'text-primary'
                                                                                                    : 'text-muted-foreground',
                                                                                            )}
                                                                                        />
                                                                                        <span className="text-sm font-semibold text-foreground">
                                                                                            {
                                                                                                preset.title
                                                                                            }
                                                                                        </span>
                                                                                    </div>
                                                                                    {isSelected && (
                                                                                        <Check
                                                                                            aria-hidden="true"
                                                                                            className="size-4 text-primary"
                                                                                        />
                                                                                    )}
                                                                                </div>
                                                                                <p className="text-xs leading-relaxed text-muted-foreground">
                                                                                    {
                                                                                        preset.description
                                                                                    }
                                                                                </p>
                                                                            </button>
                                                                        );
                                                                    },
                                                                )}
                                                            </div>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />

                                                {selectedPreset && (
                                                    <div className="rounded-xl border bg-muted/30 p-3.5">
                                                        <p className="text-xs font-medium text-muted-foreground">
                                                            Workspace
                                                            terminology preview
                                                        </p>
                                                        <div className="mt-2 flex flex-wrap gap-1.5">
                                                            <Badge variant="secondary">
                                                                {selectedPreset
                                                                    .labels
                                                                    .clients ??
                                                                    'Clients'}
                                                            </Badge>
                                                            <Badge variant="secondary">
                                                                {selectedPreset
                                                                    .labels
                                                                    .service_records ??
                                                                    'Service Records'}
                                                            </Badge>
                                                            <Badge variant="secondary">
                                                                {selectedPreset
                                                                    .labels
                                                                    .receivables ??
                                                                    'Payer Receivables'}
                                                            </Badge>
                                                            <Badge variant="secondary">
                                                                {selectedPreset
                                                                    .labels
                                                                    .provider ??
                                                                    'Provider'}
                                                            </Badge>
                                                        </div>
                                                    </div>
                                                )}
                                            </CardContent>

                                            <CardFooter className="justify-end">
                                                <Button
                                                    type="button"
                                                    onClick={() =>
                                                        void goToStep2()
                                                    }
                                                >
                                                    <span>Continue</span>
                                                    <ArrowRight aria-hidden="true" />
                                                </Button>
                                            </CardFooter>
                                        </Card>
                                    )}

                                    {step === 2 && (
                                        <Card>
                                            <CardHeader>
                                                <CardTitle>
                                                    Business profile
                                                </CardTitle>
                                                <CardDescription>
                                                    Confirm your business name,
                                                    operating timezone, and
                                                    contact number for printed
                                                    summaries.
                                                </CardDescription>
                                            </CardHeader>

                                            <CardContent className="space-y-4">
                                                <FormField
                                                    control={form.control}
                                                    name="name"
                                                    render={({ field }) => (
                                                        <FormItem className="gap-1.5">
                                                            <FormLabel>
                                                                Business /{' '}
                                                                {selectedPreset
                                                                    ?.labels
                                                                    .organization ??
                                                                    'Organization'}{' '}
                                                                Name
                                                                <span
                                                                    aria-hidden="true"
                                                                    className="text-destructive"
                                                                >
                                                                    *
                                                                </span>
                                                            </FormLabel>
                                                            <FormControl>
                                                                <Input
                                                                    autoComplete="organization"
                                                                    autoCapitalize="words"
                                                                    placeholder="e.g. Ngiti Dental Clinic"
                                                                    className="h-10"
                                                                    {...field}
                                                                />
                                                            </FormControl>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />

                                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                                    <FormField
                                                        control={form.control}
                                                        name="timezone"
                                                        render={({ field }) => (
                                                            <FormItem className="gap-1.5">
                                                                <FormLabel>
                                                                    Timezone
                                                                </FormLabel>
                                                                <Select
                                                                    value={
                                                                        field.value
                                                                    }
                                                                    onValueChange={
                                                                        field.onChange
                                                                    }
                                                                >
                                                                    <FormControl>
                                                                        <SelectTrigger className="h-10 w-full">
                                                                            <SelectValue />
                                                                        </SelectTrigger>
                                                                    </FormControl>
                                                                    <SelectContent>
                                                                        {timezones.map(
                                                                            (
                                                                                tz,
                                                                            ) => (
                                                                                <SelectItem
                                                                                    key={
                                                                                        tz
                                                                                    }
                                                                                    value={
                                                                                        tz
                                                                                    }
                                                                                >
                                                                                    {
                                                                                        tz
                                                                                    }
                                                                                </SelectItem>
                                                                            ),
                                                                        )}
                                                                    </SelectContent>
                                                                </Select>
                                                                <FormMessage />
                                                            </FormItem>
                                                        )}
                                                    />

                                                    <FormField
                                                        control={form.control}
                                                        name="phone"
                                                        render={({ field }) => (
                                                            <FormItem className="gap-1.5">
                                                                <FormLabel>
                                                                    Business
                                                                    Phone
                                                                    (optional)
                                                                </FormLabel>
                                                                <FormControl>
                                                                    <Input
                                                                        type="tel"
                                                                        inputMode="tel"
                                                                        autoComplete="tel"
                                                                        placeholder="+63 917 000 0000"
                                                                        className="h-10"
                                                                        {...field}
                                                                        onChange={(
                                                                            event,
                                                                        ) =>
                                                                            field.onChange(
                                                                                formatPhPhoneInput(
                                                                                    event
                                                                                        .target
                                                                                        .value,
                                                                                ),
                                                                            )
                                                                        }
                                                                    />
                                                                </FormControl>
                                                                <FormMessage />
                                                            </FormItem>
                                                        )}
                                                    />
                                                </div>

                                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                                    <FormField
                                                        control={form.control}
                                                        name="contact_email"
                                                        render={({ field }) => (
                                                            <FormItem className="gap-1.5">
                                                                <FormLabel>
                                                                    Business
                                                                    Contact
                                                                    Email
                                                                    (optional)
                                                                </FormLabel>
                                                                <FormControl>
                                                                    <Input
                                                                        type="email"
                                                                        maxLength={
                                                                            160
                                                                        }
                                                                        placeholder="hello@yourbusiness.com"
                                                                        className="h-10"
                                                                        {...field}
                                                                    />
                                                                </FormControl>
                                                                <FormMessage />
                                                            </FormItem>
                                                        )}
                                                    />

                                                    <FormField
                                                        control={form.control}
                                                        name="address"
                                                        render={({ field }) => (
                                                            <FormItem className="gap-1.5">
                                                                <FormLabel>
                                                                    Business
                                                                    Address
                                                                    (optional)
                                                                </FormLabel>
                                                                <FormControl>
                                                                    <Input
                                                                        maxLength={
                                                                            255
                                                                        }
                                                                        placeholder="Street, city, province"
                                                                        className="h-10"
                                                                        {...field}
                                                                    />
                                                                </FormControl>
                                                                <FormMessage />
                                                            </FormItem>
                                                        )}
                                                    />
                                                </div>

                                                <FormField
                                                    control={form.control}
                                                    name="slogan"
                                                    render={({ field }) => (
                                                        <FormItem className="gap-1.5">
                                                            <FormLabel>
                                                                Slogan / Tagline
                                                                (optional)
                                                            </FormLabel>
                                                            <FormControl>
                                                                <Input
                                                                    maxLength={
                                                                        160
                                                                    }
                                                                    autoCapitalize="sentences"
                                                                    placeholder="e.g. Gentle care for every smile"
                                                                    className="h-10"
                                                                    {...field}
                                                                />
                                                            </FormControl>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />

                                                <div className="space-y-2">
                                                    <p className="text-sm font-medium text-foreground">
                                                        Business Logo (optional)
                                                    </p>
                                                    <div className="flex flex-wrap items-center gap-4">
                                                        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted/40">
                                                            {logoPreview ? (
                                                                <img
                                                                    src={
                                                                        logoPreview
                                                                    }
                                                                    alt="Logo preview"
                                                                    className="size-full object-contain p-1"
                                                                />
                                                            ) : (
                                                                <Building2 className="size-6 text-muted-foreground" />
                                                            )}
                                                        </div>
                                                        <div className="space-y-1.5">
                                                            <div className="flex flex-wrap items-center gap-2">
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    onClick={() =>
                                                                        logoInputRef.current?.click()
                                                                    }
                                                                >
                                                                    <Upload className="size-3.5" />
                                                                    <span>
                                                                        {logoPreview
                                                                            ? 'Change Logo'
                                                                            : 'Upload Logo'}
                                                                    </span>
                                                                </Button>
                                                                {logoPreview && (
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        variant="ghost"
                                                                        onClick={
                                                                            handleRemoveLogo
                                                                        }
                                                                    >
                                                                        <Trash2 className="size-3.5" />
                                                                        <span>
                                                                            Remove
                                                                        </span>
                                                                    </Button>
                                                                )}
                                                            </div>
                                                            <p className="text-xs text-muted-foreground">
                                                                PNG, JPG, WebP
                                                                (max 2 MB) or
                                                                SVG (max 512 KB)
                                                            </p>
                                                            {logoError && (
                                                                <p className="text-xs text-destructive">
                                                                    {logoError}
                                                                </p>
                                                            )}
                                                        </div>
                                                        <input
                                                            ref={logoInputRef}
                                                            type="file"
                                                            accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                                                            className="sr-only"
                                                            onChange={(event) =>
                                                                handleLogoSelected(
                                                                    event.target
                                                                        .files?.[0],
                                                                )
                                                            }
                                                        />
                                                    </div>
                                                </div>
                                            </CardContent>

                                            <CardFooter className="justify-between">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() => setStep(1)}
                                                >
                                                    <ArrowLeft aria-hidden="true" />
                                                    <span>Back</span>
                                                </Button>

                                                <Button
                                                    type="button"
                                                    onClick={() =>
                                                        void goToStep3()
                                                    }
                                                >
                                                    <span>Continue</span>
                                                    <ArrowRight aria-hidden="true" />
                                                </Button>
                                            </CardFooter>
                                        </Card>
                                    )}

                                    {step === 3 && (
                                        <Card>
                                            <CardHeader>
                                                <CardTitle>
                                                    Starter workspace data
                                                </CardTitle>
                                                <CardDescription>
                                                    Start with ready-to-use
                                                    templates for{' '}
                                                    <strong>
                                                        {selectedPreset?.title}
                                                    </strong>
                                                    , or turn these off for an
                                                    empty workspace.
                                                </CardDescription>
                                            </CardHeader>

                                            <CardContent className="space-y-3">
                                                <FormField
                                                    control={form.control}
                                                    name="accepts_third_party_payers"
                                                    render={({ field }) => (
                                                        <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-4 transition-colors hover:bg-muted/30">
                                                            <div className="space-y-0.5">
                                                                <p className="text-sm font-medium text-foreground">
                                                                    Accepts HMO
                                                                    /
                                                                    Third-Party
                                                                    Payers
                                                                </p>
                                                                <p className="text-xs text-muted-foreground">
                                                                    Enables{' '}
                                                                    {selectedPreset
                                                                        ?.labels
                                                                        .receivables ??
                                                                        'Payer Receivables'}{' '}
                                                                    tracking and
                                                                    HMO payment
                                                                    options. Can
                                                                    be changed
                                                                    anytime in
                                                                    Settings.
                                                                </p>
                                                            </div>
                                                            <FormControl>
                                                                <Switch
                                                                    checked={
                                                                        field.value
                                                                    }
                                                                    onCheckedChange={
                                                                        field.onChange
                                                                    }
                                                                    aria-label="Accepts HMO / Third-Party Payers"
                                                                />
                                                            </FormControl>
                                                        </label>
                                                    )}
                                                />

                                                <FormField
                                                    control={form.control}
                                                    name="is_vat_registered"
                                                    render={({ field }) => (
                                                        <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-4 transition-colors hover:bg-muted/30">
                                                            <div className="space-y-0.5">
                                                                <p className="text-sm font-medium text-foreground">
                                                                    VAT-Registered
                                                                    (12% VAT)
                                                                </p>
                                                                <p className="text-xs text-muted-foreground">
                                                                    Enable if
                                                                    your
                                                                    business is
                                                                    VAT-registered.
                                                                    Used to
                                                                    compute
                                                                    Senior
                                                                    Citizen
                                                                    &amp; PWD
                                                                    VAT
                                                                    exemption
                                                                    automatically.
                                                                </p>
                                                            </div>
                                                            <FormControl>
                                                                <Switch
                                                                    checked={
                                                                        field.value
                                                                    }
                                                                    onCheckedChange={
                                                                        field.onChange
                                                                    }
                                                                    aria-label="VAT-Registered (12% VAT)"
                                                                />
                                                            </FormControl>
                                                        </label>
                                                    )}
                                                />

                                                <FormField
                                                    control={form.control}
                                                    name="seed_catalog"
                                                    render={({ field }) => (
                                                        <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-4 transition-colors hover:bg-muted/30">
                                                            <div className="flex items-start gap-3">
                                                                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                                                    <Tags className="size-4" />
                                                                </div>
                                                                <div className="space-y-0.5">
                                                                    <p className="text-sm font-medium text-foreground">
                                                                        Add
                                                                        Starter
                                                                        Service
                                                                        Catalog
                                                                    </p>
                                                                    <p className="text-xs text-muted-foreground">
                                                                        Pre-populate{' '}
                                                                        {selectedPreset?.catalog_count ??
                                                                            5}{' '}
                                                                        common
                                                                        services
                                                                        with
                                                                        editable
                                                                        PHP
                                                                        pricing
                                                                        and
                                                                        durations.
                                                                    </p>
                                                                </div>
                                                            </div>
                                                            <Switch
                                                                checked={
                                                                    field.value
                                                                }
                                                                onCheckedChange={
                                                                    field.onChange
                                                                }
                                                            />
                                                        </label>
                                                    )}
                                                />

                                                <FormField
                                                    control={form.control}
                                                    name="create_intake_form"
                                                    render={({ field }) => (
                                                        <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border p-4 transition-colors hover:bg-muted/30">
                                                            <div className="flex items-start gap-3">
                                                                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                                                    <QrCode className="size-4" />
                                                                </div>
                                                                <div className="space-y-0.5">
                                                                    <p className="text-sm font-medium text-foreground">
                                                                        Create
                                                                        &amp;
                                                                        Publish
                                                                        Starter
                                                                        Intake
                                                                        Form +
                                                                        QR Code
                                                                    </p>
                                                                    <p className="text-xs text-muted-foreground">
                                                                        Ready-to-scan
                                                                        check-in
                                                                        form
                                                                        with RA
                                                                        10173
                                                                        privacy
                                                                        consent
                                                                        and
                                                                        touch
                                                                        signature
                                                                        pad.
                                                                    </p>
                                                                </div>
                                                            </div>
                                                            <Switch
                                                                checked={
                                                                    field.value
                                                                }
                                                                onCheckedChange={
                                                                    field.onChange
                                                                }
                                                            />
                                                        </label>
                                                    )}
                                                />

                                                {mustChangePassword && (
                                                    <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
                                                        <div>
                                                            <p className="text-sm font-medium text-foreground">
                                                                Set your new
                                                                password
                                                            </p>
                                                            <p className="text-xs text-muted-foreground">
                                                                Replace your
                                                                temporary login
                                                                password before
                                                                entering the
                                                                workspace. Use
                                                                at least 12
                                                                characters with
                                                                uppercase,
                                                                lowercase, a
                                                                number, and a
                                                                symbol.
                                                            </p>
                                                        </div>
                                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                                            <FormField
                                                                control={
                                                                    form.control
                                                                }
                                                                name="new_password"
                                                                render={({
                                                                    field,
                                                                }) => (
                                                                    <FormItem className="gap-1.5">
                                                                        <FormLabel>
                                                                            New
                                                                            Password
                                                                            <span
                                                                                aria-hidden="true"
                                                                                className="text-destructive"
                                                                            >
                                                                                *
                                                                            </span>
                                                                        </FormLabel>
                                                                        <FormControl>
                                                                            <Input
                                                                                type="password"
                                                                                autoComplete="new-password"
                                                                                placeholder="Min. 12 characters"
                                                                                className="h-10"
                                                                                {...field}
                                                                            />
                                                                        </FormControl>
                                                                        <FormMessage />
                                                                    </FormItem>
                                                                )}
                                                            />

                                                            <FormField
                                                                control={
                                                                    form.control
                                                                }
                                                                name="new_password_confirmation"
                                                                render={({
                                                                    field,
                                                                }) => (
                                                                    <FormItem className="gap-1.5">
                                                                        <FormLabel>
                                                                            Confirm
                                                                            Password
                                                                            <span
                                                                                aria-hidden="true"
                                                                                className="text-destructive"
                                                                            >
                                                                                *
                                                                            </span>
                                                                        </FormLabel>
                                                                        <FormControl>
                                                                            <Input
                                                                                type="password"
                                                                                autoComplete="new-password"
                                                                                placeholder="Repeat password"
                                                                                className="h-10"
                                                                                {...field}
                                                                            />
                                                                        </FormControl>
                                                                        <FormMessage />
                                                                    </FormItem>
                                                                )}
                                                            />
                                                        </div>
                                                    </div>
                                                )}
                                            </CardContent>

                                            <CardFooter className="justify-between">
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={() => setStep(2)}
                                                    disabled={processing}
                                                >
                                                    <ArrowLeft aria-hidden="true" />
                                                    <span>Back</span>
                                                </Button>

                                                <Button
                                                    type="submit"
                                                    disabled={processing}
                                                >
                                                    {processing && (
                                                        <Loader2
                                                            aria-hidden="true"
                                                            className="animate-spin"
                                                        />
                                                    )}
                                                    <span>
                                                        {processing
                                                            ? 'Finishing setup…'
                                                            : 'Finish Setup'}
                                                    </span>
                                                </Button>
                                            </CardFooter>
                                        </Card>
                                    )}
                                </form>
                            </Form>
                        </>
                    )}
                </main>
            </div>
        </>
    );
}
