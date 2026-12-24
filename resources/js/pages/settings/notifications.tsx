import { zodResolver } from '@hookform/resolvers/zod';
import { Head, router } from '@inertiajs/react';
import { Bell, Loader2, Mail, Send } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import Heading from '@/components/heading';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem } from '@/components/ui/form';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { applyInertiaFormErrors } from '@/lib/inertia-form-errors';
import {
    test as sendTestNotification,
    update as updateNotificationSettings,
} from '@/routes/settings/notifications';
import type { NotificationPreferences } from '@/types/notifications';

type Props = {
    preferences: NotificationPreferences;
    isOwner: boolean;
    acceptsThirdPartyPayers: boolean;
};

const preferencesSchema = z.object({
    in_app_intake_submissions: z.boolean(),
    in_app_follow_up_digest: z.boolean(),
    in_app_team_invites: z.boolean(),
    email_monthly_report: z.boolean(),
    email_trial_reminders: z.boolean(),
    email_aged_receivables: z.boolean(),
});

type PreferencesFormValues = z.infer<typeof preferencesSchema>;

export default function NotificationSettingsPage({
    preferences,
    isOwner,
    acceptsThirdPartyPayers,
}: Props) {
    const { labels } = useWorkspaceOrganization();
    const [saving, setSaving] = useState(false);
    const [sendingTest, setSendingTest] = useState(false);

    const form = useForm<PreferencesFormValues>({
        resolver: zodResolver(preferencesSchema),
        defaultValues: {
            in_app_intake_submissions: preferences.in_app_intake_submissions,
            in_app_follow_up_digest: preferences.in_app_follow_up_digest,
            in_app_team_invites: preferences.in_app_team_invites,
            email_monthly_report: preferences.email_monthly_report,
            email_trial_reminders: preferences.email_trial_reminders,
            email_aged_receivables: preferences.email_aged_receivables,
        },
    });

    const handleSubmit = (values: PreferencesFormValues) => {
        setSaving(true);
        const payload = isOwner
            ? values
            : {
                  in_app_intake_submissions: values.in_app_intake_submissions,
                  in_app_follow_up_digest: values.in_app_follow_up_digest,
                  in_app_team_invites: values.in_app_team_invites,
              };

        router.patch(updateNotificationSettings.url(), payload, {
            preserveScroll: true,
            onError: (errors) => {
                applyInertiaFormErrors(errors, form.setError);
            },
            onFinish: () => setSaving(false),
        });
    };

    const handleSendTest = () => {
        setSendingTest(true);
        router.post(
            sendTestNotification.url(),
            {},
            {
                preserveScroll: true,
                onFinish: () => setSendingTest(false),
            },
        );
    };

    return (
        <>
            <Head title="Notification settings" />

            <h1 className="sr-only">Notification Settings</h1>

            <div className="space-y-6">
                <Heading
                    variant="small"
                    title="Notifications"
                    description="Choose which alerts appear in your notification bell and which summaries are emailed to you."
                />

                <Form {...form}>
                    <form
                        onSubmit={form.handleSubmit(handleSubmit)}
                        noValidate
                        className="space-y-6"
                    >
                        <Card>
                            <CardHeader>
                                <CardTitle className="flex items-center gap-2 text-base">
                                    <Bell
                                        aria-hidden="true"
                                        className="size-4 text-muted-foreground"
                                    />
                                    <span>Daily Desk Alerts (In-App Bell)</span>
                                </CardTitle>
                                <CardDescription>
                                    Real-time reminders shown inside your
                                    workspace notification bell and inbox.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <FormField
                                    control={form.control}
                                    name="in_app_intake_submissions"
                                    render={({ field }) => (
                                        <FormItem className="flex items-center justify-between gap-4 space-y-0">
                                            <div className="space-y-0.5">
                                                <Label htmlFor="pref-intake-submissions">
                                                    New intake submissions
                                                </Label>
                                                <p className="text-xs text-muted-foreground">
                                                    Notify when a{' '}
                                                    {labels.client.toLowerCase()}{' '}
                                                    completes a public intake
                                                    form.
                                                </p>
                                            </div>
                                            <FormControl>
                                                <Switch
                                                    id="pref-intake-submissions"
                                                    checked={field.value}
                                                    onCheckedChange={
                                                        field.onChange
                                                    }
                                                />
                                            </FormControl>
                                        </FormItem>
                                    )}
                                />

                                <Separator />

                                <FormField
                                    control={form.control}
                                    name="in_app_follow_up_digest"
                                    render={({ field }) => (
                                        <FormItem className="flex items-center justify-between gap-4 space-y-0">
                                            <div className="space-y-0.5">
                                                <Label htmlFor="pref-follow-up-digest">
                                                    Daily follow-up digest
                                                </Label>
                                                <p className="text-xs text-muted-foreground">
                                                    Morning summary of due and
                                                    overdue follow-ups.
                                                </p>
                                            </div>
                                            <FormControl>
                                                <Switch
                                                    id="pref-follow-up-digest"
                                                    checked={field.value}
                                                    onCheckedChange={
                                                        field.onChange
                                                    }
                                                />
                                            </FormControl>
                                        </FormItem>
                                    )}
                                />

                                <Separator />

                                <FormField
                                    control={form.control}
                                    name="in_app_team_invites"
                                    render={({ field }) => (
                                        <FormItem className="flex items-center justify-between gap-4 space-y-0">
                                            <div className="space-y-0.5">
                                                <Label htmlFor="pref-team-invites">
                                                    Team invite updates
                                                </Label>
                                                <p className="text-xs text-muted-foreground">
                                                    Alerts when invited team
                                                    members accept access.
                                                </p>
                                            </div>
                                            <FormControl>
                                                <Switch
                                                    id="pref-team-invites"
                                                    checked={field.value}
                                                    onCheckedChange={
                                                        field.onChange
                                                    }
                                                />
                                            </FormControl>
                                        </FormItem>
                                    )}
                                />
                            </CardContent>
                        </Card>

                        {isOwner && (
                            <Card>
                                <CardHeader>
                                    <CardTitle className="flex items-center gap-2 text-base">
                                        <Mail
                                            aria-hidden="true"
                                            className="size-4 text-muted-foreground"
                                        />
                                        <span>
                                            Owner Email Alerts (Bell + Email)
                                        </span>
                                    </CardTitle>
                                    <CardDescription>
                                        Scheduled owner summaries sent to both
                                        your bell and your account email.
                                    </CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-4">
                                    <FormField
                                        control={form.control}
                                        name="email_monthly_report"
                                        render={({ field }) => (
                                            <FormItem className="flex items-center justify-between gap-4 space-y-0">
                                                <div className="space-y-0.5">
                                                    <Label htmlFor="pref-monthly-report">
                                                        Monthly report ready
                                                    </Label>
                                                    <p className="text-xs text-muted-foreground">
                                                        Receive a monthly
                                                        summary of activity and
                                                        collections.
                                                    </p>
                                                </div>
                                                <FormControl>
                                                    <Switch
                                                        id="pref-monthly-report"
                                                        checked={field.value}
                                                        onCheckedChange={
                                                            field.onChange
                                                        }
                                                    />
                                                </FormControl>
                                            </FormItem>
                                        )}
                                    />

                                    <Separator />

                                    <FormField
                                        control={form.control}
                                        name="email_trial_reminders"
                                        render={({ field }) => (
                                            <FormItem className="flex items-center justify-between gap-4 space-y-0">
                                                <div className="space-y-0.5">
                                                    <Label htmlFor="pref-trial-reminders">
                                                        Trial &amp; subscription
                                                        reminders
                                                    </Label>
                                                    <p className="text-xs text-muted-foreground">
                                                        Reminders before your
                                                        workspace trial or plan
                                                        ends.
                                                    </p>
                                                </div>
                                                <FormControl>
                                                    <Switch
                                                        id="pref-trial-reminders"
                                                        checked={field.value}
                                                        onCheckedChange={
                                                            field.onChange
                                                        }
                                                    />
                                                </FormControl>
                                            </FormItem>
                                        )}
                                    />

                                    {acceptsThirdPartyPayers && (
                                        <>
                                            <Separator />

                                            <FormField
                                                control={form.control}
                                                name="email_aged_receivables"
                                                render={({ field }) => (
                                                    <FormItem className="flex items-center justify-between gap-4 space-y-0">
                                                        <div className="space-y-0.5">
                                                            <Label htmlFor="pref-aged-receivables">
                                                                Aged{' '}
                                                                {
                                                                    labels.receivables
                                                                }
                                                            </Label>
                                                            <p className="text-xs text-muted-foreground">
                                                                Alerts when
                                                                pending
                                                                third-party
                                                                claims stay open
                                                                too long.
                                                            </p>
                                                        </div>
                                                        <FormControl>
                                                            <Switch
                                                                id="pref-aged-receivables"
                                                                checked={
                                                                    field.value
                                                                }
                                                                onCheckedChange={
                                                                    field.onChange
                                                                }
                                                            />
                                                        </FormControl>
                                                    </FormItem>
                                                )}
                                            />
                                        </>
                                    )}
                                </CardContent>
                            </Card>
                        )}

                        <div className="flex justify-end">
                            <Button type="submit" disabled={saving}>
                                {saving && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>
                                    {saving ? 'Saving…' : 'Save Preferences'}
                                </span>
                            </Button>
                        </div>
                    </form>
                </Form>

                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">
                            Test Delivery
                        </CardTitle>
                        <CardDescription>
                            Send one sample alert to both your in-app
                            notification bell and your account email address to
                            verify delivery.
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button
                            type="button"
                            variant="outline"
                            data-tour="settings-notifications-test"
                            disabled={sendingTest}
                            onClick={handleSendTest}
                        >
                            {sendingTest ? (
                                <Loader2
                                    aria-hidden="true"
                                    className="animate-spin"
                                />
                            ) : (
                                <Send aria-hidden="true" />
                            )}
                            <span>Send Test Notification</span>
                        </Button>
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
