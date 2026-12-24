import { zodResolver } from '@hookform/resolvers/zod';
import { Head, router } from '@inertiajs/react';
import { Building2, Loader2, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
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
import { applyInertiaFormErrors } from '@/lib/inertia-form-errors';
import type { OrganizationSettingsDetail, TimezoneOption } from '@/types';

type OrganizationSettingsPageProps = {
    organizationSettings: OrganizationSettingsDetail;
    timezones: TimezoneOption[];
};

const organizationSchema = z.object({
    name: z.string().trim().min(1, 'Organization name is required.').max(160),
    slogan: z.string().max(160, 'Slogan must not exceed 160 characters.'),
    timezone: z.string().min(1, 'Select a timezone.'),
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
            timezone: organizationSettings.timezone,
        },
    });

    const handleLogoSelected = (file: File | undefined) => {
        if (!file) {
            return;
        }
        setLogoError(null);
        const allowed = ['image/png', 'image/jpeg', 'image/webp'];
        if (!allowed.includes(file.type)) {
            setLogoError('Logo must be a PNG, JPG, or WebP image.');
            return;
        }
        if (file.size > 2 * 1024 * 1024) {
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
            timezone: values.timezone,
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
                                                PNG, JPG, WebP — max 2 MB (SVG
                                                not allowed)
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
                                            accept="image/png,image/jpeg,image/webp"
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
                                    <Badge variant="info">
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
