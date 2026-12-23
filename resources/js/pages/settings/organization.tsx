import { Head, useForm } from '@inertiajs/react';
import { Loader2 } from 'lucide-react';
import { update as updateOrganization } from '@/actions/App/Http/Controllers/Settings/OrganizationSettingsController';
import Heading from '@/components/heading';
import InputError from '@/components/input-error';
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
import type { OrganizationSettingsDetail, TimezoneOption } from '@/types';

type OrganizationSettingsPageProps = {
    organizationSettings: OrganizationSettingsDetail;
    timezones: TimezoneOption[];
};

export default function OrganizationSettings({
    organizationSettings,
    timezones,
}: OrganizationSettingsPageProps) {
    const { data, setData, patch, processing, errors, isDirty } = useForm({
        name: organizationSettings.name,
        timezone: organizationSettings.timezone,
    });

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        patch(updateOrganization.url(), {
            preserveScroll: true,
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
                    description="Manage your workspace name, timezone, and active configuration"
                />

                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">
                            General details
                        </CardTitle>
                        <CardDescription>
                            The timezone controls how daily totals and
                            “Today” filters are calculated on the Dashboard.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <form onSubmit={handleSubmit} className="space-y-5">
                            <div className="grid gap-2">
                                <Label htmlFor="organization-name">
                                    Organization name
                                </Label>
                                <Input
                                    id="organization-name"
                                    name="name"
                                    value={data.name}
                                    onChange={(event) =>
                                        setData('name', event.target.value)
                                    }
                                    required
                                    maxLength={160}
                                />
                                <InputError message={errors.name} />
                            </div>

                            <div className="grid gap-2">
                                <Label htmlFor="organization-timezone">
                                    Timezone
                                </Label>
                                <select
                                    id="organization-timezone"
                                    name="timezone"
                                    value={data.timezone}
                                    onChange={(event) =>
                                        setData('timezone', event.target.value)
                                    }
                                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                >
                                    {timezones.map((option) => (
                                        <option
                                            key={option.value}
                                            value={option.value}
                                        >
                                            {option.label}
                                        </option>
                                    ))}
                                </select>
                                <InputError message={errors.timezone} />
                            </div>

                            <div className="flex items-center gap-3">
                                <Button
                                    type="submit"
                                    disabled={processing || !isDirty}
                                >
                                    {processing && (
                                        <Loader2
                                            aria-hidden="true"
                                            className="animate-spin"
                                        />
                                    )}
                                    <span>Save changes</span>
                                </Button>
                                {isDirty && (
                                    <span className="text-xs text-muted-foreground">
                                        Unsaved changes
                                    </span>
                                )}
                            </div>
                        </form>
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
