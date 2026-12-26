import { zodResolver } from '@hookform/resolvers/zod';
import { Head, router } from '@inertiajs/react';
import { Building2, Loader2, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { update as updateOrganization } from '@/actions/App/Http/Controllers/Settings/OrganizationSettingsController';
import Heading from '@/components/heading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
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
import { applyInertiaFormErrors } from '@/lib/inertia-form-errors';
import type { OrganizationSettingsDetail, TimezoneOption } from '@/types';

type OrganizationSettingsPageProps = {
    organizationSettings: OrganizationSettingsDetail;
    timezones: TimezoneOption[];
};

const organizationSchema = z.object({
    name: z.string().trim().min(1, 'Organization name is required.').max(160),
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
    accepts_third_party_payers: z.boolean(),
    is_vat_registered: z.boolean(),
    display_settings: z.object({
        show_slogan_on_intake: z.boolean(),
        show_slogan_on_qr: z.boolean(),
        show_slogan_on_prints: z.boolean(),
        show_slogan_in_sidebar: z.boolean(),
    }),
});

type OrganizationFormValues = z.infer<typeof organizationSchema>;

export default function OrganizationSettings({
    organizationSettings,
    timezones,
}: OrganizationSettingsPageProps) {
    const logoInputRef = useRef<HTMLInputElement>(null);
    const [logoFile, setLogoFile] = useState<File | null>(null);
    const [logoPreview, setLogoPreview] = useState<string | null>(
        organizationSettings.logoHeaderUrl ??
            organizationSettings.logoUrl ??
            null,
    );
    const [removeLogo, setRemoveLogo] = useState(false);
    const [logoError, setLogoError] = useState<string | null>(null);
    const [processing, setProcessing] = useState(false);

    const form = useForm<OrganizationFormValues>({
        resolver: zodResolver(organizationSchema),
        defaultValues: {
            name: organizationSettings.name,
            slogan: organizationSettings.slogan ?? '',
            contact_email: organizationSettings.contactEmail ?? '',
            address: organizationSettings.address ?? '',
            timezone: organizationSettings.timezone,
            accepts_third_party_payers:
                organizationSettings.acceptsThirdPartyPayers ?? true,
            is_vat_registered: organizationSettings.isVatRegistered ?? false,
            display_settings: {
                show_slogan_on_intake:
                    organizationSettings.displaySettings
                        ?.show_slogan_on_intake ?? true,
                show_slogan_on_qr:
                    organizationSettings.displaySettings?.show_slogan_on_qr ??
                    true,
                show_slogan_on_prints:
                    organizationSettings.displaySettings
                        ?.show_slogan_on_prints ?? true,
                show_slogan_in_sidebar:
                    organizationSettings.displaySettings
                        ?.show_slogan_in_sidebar ?? false,
            },
        },
    });

    const watchedSlogan = useWatch({
        control: form.control,
        name: 'slogan',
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

    const hasUnsavedChanges =
        form.formState.isDirty || logoFile !== null || removeLogo;

    const onSubmit = (values: OrganizationFormValues) => {
        setProcessing(true);
        setLogoError(null);

        const payload = {
            _method: 'PATCH',
            name: values.name,
            slogan: values.slogan,
            contact_email: values.contact_email,
            address: values.address,
            timezone: values.timezone,
            accepts_third_party_payers: values.accepts_third_party_payers,
            is_vat_registered: values.is_vat_registered,
            display_settings: values.display_settings,
            ...(logoFile ? { logo: logoFile } : {}),
            ...(removeLogo ? { remove_logo: true } : {}),
        };

        router.post(updateOrganization.url(), payload, {
            preserveScroll: true,
            forceFormData: true,
            onSuccess: () => {
                setLogoFile(null);
                setRemoveLogo(false);
                form.reset(values);
            },
            onError: (errors: Record<string, string>) => {
                applyInertiaFormErrors(errors, form.setError);
                if (errors.logo) {
                    setLogoError(errors.logo);
                }
            },
            onFinish: () => setProcessing(false),
        });
    };

    return (
        <>
            <Head title="Organization settings" />

            <h1 className="sr-only">Organization settings</h1>

            <div className="space-y-6">
                <Heading
                    variant="small"
                    title="Organization"
                    description="Manage your workspace name, branding, timezone, and active configuration"
                />

                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">
                            General details &amp; branding
                        </CardTitle>
                        <CardDescription>
                            Your logo and slogan appear on your sidebar, public
                            intake form, printable QR stand, and print
                            summaries.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Form {...form}>
                            <form
                                onSubmit={form.handleSubmit(onSubmit)}
                                noValidate
                                className="space-y-5"
                            >
                                <div className="space-y-2">
                                    <p className="text-sm font-medium text-foreground">
                                        Business logo (optional)
                                    </p>
                                    <div className="flex flex-wrap items-center gap-4">
                                        <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted/40">
                                            {logoPreview ? (
                                                <img
                                                    src={logoPreview}
                                                    alt={`${organizationSettings.name} logo`}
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
                                                            ? 'Replace Logo'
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
                                                        <span>Remove</span>
                                                    </Button>
                                                )}
                                            </div>
                                            <p className="text-xs text-muted-foreground">
                                                PNG, JPG, WebP (max 2 MB) or SVG
                                                (max 512 KB)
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
                                                    event.target.files?.[0],
                                                )
                                            }
                                        />
                                    </div>
                                </div>

                                <FormField
                                    control={form.control}
                                    name="name"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>
                                                Organization name
                                            </FormLabel>
                                            <FormControl>
                                                <Input
                                                    maxLength={160}
                                                    autoCapitalize="words"
                                                    className="h-9"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={form.control}
                                    name="slogan"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>
                                                Slogan / Tagline (optional)
                                            </FormLabel>
                                            <FormControl>
                                                <Input
                                                    maxLength={160}
                                                    autoCapitalize="sentences"
                                                    placeholder="e.g. Gentle care for every smile"
                                                    className="h-9"
                                                    {...field}
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <FormField
                                    control={form.control}
                                    name="timezone"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>Timezone</FormLabel>
                                            <Select
                                                value={field.value}
                                                onValueChange={field.onChange}
                                            >
                                                <FormControl>
                                                    <SelectTrigger className="h-9 w-full">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                </FormControl>
                                                <SelectContent>
                                                    {timezones.map((option) => (
                                                        <SelectItem
                                                            key={option.value}
                                                            value={option.value}
                                                        >
                                                            {option.label}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <FormField
                                        control={form.control}
                                        name="contact_email"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>
                                                    Business contact email
                                                    (optional)
                                                </FormLabel>
                                                <FormControl>
                                                    <Input
                                                        type="email"
                                                        maxLength={160}
                                                        placeholder="hello@yourbusiness.com"
                                                        className="h-9"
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
                                            <FormItem>
                                                <FormLabel>
                                                    Business address (optional)
                                                </FormLabel>
                                                <FormControl>
                                                    <Input
                                                        maxLength={255}
                                                        placeholder="Street, city, province"
                                                        className="h-9"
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
                                    name="accepts_third_party_payers"
                                    render={({ field }) => (
                                        <div className="flex items-start justify-between gap-4 rounded-xl border bg-muted/20 p-4">
                                            <div className="space-y-0.5">
                                                <p className="text-sm font-medium text-foreground">
                                                    Accepts HMO / Third-Party
                                                    Payers
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    Enable{' '}
                                                    {
                                                        organizationSettings
                                                            .labels.receivables
                                                    }{' '}
                                                    tracking and third-party
                                                    payer options when recording
                                                    new payments.
                                                </p>
                                            </div>
                                            <FormControl>
                                                <Switch
                                                    checked={field.value}
                                                    onCheckedChange={
                                                        field.onChange
                                                    }
                                                    aria-label="Accepts HMO / Third-Party Payers"
                                                />
                                            </FormControl>
                                        </div>
                                    )}
                                />

                                <FormField
                                    control={form.control}
                                    name="is_vat_registered"
                                    render={({ field }) => (
                                        <div className="flex items-start justify-between gap-4 rounded-xl border bg-muted/20 p-4">
                                            <div className="space-y-0.5">
                                                <p className="text-sm font-medium text-foreground">
                                                    VAT-Registered (12% VAT)
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    Enable if your business is
                                                    VAT-registered (12% VAT).
                                                    Used to compute Senior
                                                    Citizen &amp; PWD VAT
                                                    exemption automatically.
                                                </p>
                                            </div>
                                            <FormControl>
                                                <Switch
                                                    checked={field.value}
                                                    onCheckedChange={
                                                        field.onChange
                                                    }
                                                    aria-label="VAT-Registered (12% VAT)"
                                                />
                                            </FormControl>
                                        </div>
                                    )}
                                />

                                <div
                                    data-tour="settings-org-display"
                                    className="space-y-3 rounded-xl border bg-card p-4"
                                >
                                    <div>
                                        <h3 className="text-sm font-semibold text-foreground">
                                            Display Settings
                                        </h3>
                                        <p className="mt-0.5 text-xs text-muted-foreground">
                                            Choose where your organization
                                            slogan appears across public pages,
                                            printouts, and the workspace.
                                        </p>
                                        {(!watchedSlogan ||
                                            watchedSlogan.trim() === '') && (
                                            <p className="mt-1.5 text-xs text-muted-foreground italic">
                                                Enter a slogan above for these
                                                display toggles to take effect.
                                            </p>
                                        )}
                                    </div>

                                    <div className="divide-y divide-border/70">
                                        {(
                                            [
                                                [
                                                    'show_slogan_on_intake',
                                                    'Public Intake Form',
                                                    'Show slogan on the public intake and unavailable screens.',
                                                ],
                                                [
                                                    'show_slogan_on_qr',
                                                    'Intake QR Dialog & Printable Standee',
                                                    'Show slogan inside the QR modal and printable desk sheet.',
                                                ],
                                                [
                                                    'show_slogan_on_prints',
                                                    'Light-Mode Print Headers',
                                                    'Show slogan on consent sheets, visit summaries, reports, and table prints.',
                                                ],
                                                [
                                                    'show_slogan_in_sidebar',
                                                    'Workspace Sidebar Header',
                                                    'Replace the preset label beneath your business name in the sidebar.',
                                                ],
                                            ] as const
                                        ).map(([key, label, desc]) => (
                                            <FormField
                                                key={key}
                                                control={form.control}
                                                name={`display_settings.${key}`}
                                                render={({ field }) => (
                                                    <div className="flex items-start justify-between gap-4 py-3 first:pt-1 last:pb-0">
                                                        <div className="space-y-0.5">
                                                            <p className="text-sm font-medium text-foreground">
                                                                {label}
                                                            </p>
                                                            <p className="text-xs text-muted-foreground">
                                                                {desc}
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
                                                                aria-label={
                                                                    label
                                                                }
                                                            />
                                                        </FormControl>
                                                    </div>
                                                )}
                                            />
                                        ))}
                                    </div>
                                </div>

                                <div className="flex items-center gap-3">
                                    <Button
                                        type="submit"
                                        disabled={
                                            processing || !hasUnsavedChanges
                                        }
                                    >
                                        {processing && (
                                            <Loader2
                                                aria-hidden="true"
                                                className="animate-spin"
                                            />
                                        )}
                                        <span>Save changes</span>
                                    </Button>
                                    {hasUnsavedChanges && (
                                        <span className="text-xs text-muted-foreground">
                                            Unsaved changes
                                        </span>
                                    )}
                                </div>
                            </form>
                        </Form>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">
                            Active preset &amp; metadata
                        </CardTitle>
                        <CardDescription>
                            Read-only workspace configuration applied to this
                            organization.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                            <div>
                                <dt className="text-xs text-muted-foreground">
                                    Active vertical preset
                                </dt>
                                <dd className="mt-1">
                                    <Badge variant="tagAccent">
                                        <ShieldCheck aria-hidden="true" />
                                        {organizationSettings.presetLabel}
                                    </Badge>
                                </dd>
                            </div>

                            <div>
                                <dt className="text-xs text-muted-foreground">
                                    Default currency
                                </dt>
                                <dd className="mt-1 font-medium text-foreground tabular-nums">
                                    {organizationSettings.defaultCurrency}
                                </dd>
                            </div>

                            <div>
                                <dt className="text-xs text-muted-foreground">
                                    Workspace slug
                                </dt>
                                <dd className="mt-1 font-mono text-xs text-foreground">
                                    {organizationSettings.slug}
                                </dd>
                            </div>

                            <div>
                                <dt className="text-xs text-muted-foreground">
                                    Display labels
                                </dt>
                                <dd className="mt-1 text-foreground">
                                    {organizationSettings.labels.organization} ·{' '}
                                    {organizationSettings.labels.client} ·{' '}
                                    {organizationSettings.labels.serviceRecord}
                                </dd>
                            </div>
                        </dl>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
