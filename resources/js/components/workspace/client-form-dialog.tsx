import { zodResolver } from '@hookform/resolvers/zod';
import { router } from '@inertiajs/react';
import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
    store as storeClient,
    update as updateClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { DentalClientFields } from '@/components/modules/dental/dental-client-fields';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import type { UnlinkedAppointmentOption } from '@/components/workspace/intake-submission-drawer';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { formatPhPhoneDisplay, formatPhPhoneInput } from '@/lib/format-phone';
import { applyInertiaFormErrors } from '@/lib/inertia-form-errors';
import type { ClientDetail, IntakeSubmissionItem, MetadataMap } from '@/types';

type ClientFormDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    client?: ClientDetail | null;
    fromSubmission?: IntakeSubmissionItem | null;
    stayOnCheckIns?: boolean;
    todaysUnlinkedAppointments?: UnlinkedAppointmentOption[];
};

const clientFormSchema = z.object({
    display_name: z.string().trim().min(1, 'Full name is required.').max(255),
    phone: z.string().max(40),
    email: z
        .string()
        .trim()
        .refine(
            (val) => val === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val),
            'Enter a valid email address.',
        ),
    important_alerts: z
        .string()
        .max(1000, 'Alert must not exceed 1,000 characters.')
        .optional(),
    link_submission_id: z.string(),
    add_to_queue: z.boolean(),
    appointment_id: z.string(),
    stay_on_check_ins: z.boolean(),
});

type ClientFormValues = z.infer<typeof clientFormSchema>;

export function ClientFormDialog({
    open,
    onOpenChange,
    client = null,
    fromSubmission = null,
    stayOnCheckIns = false,
    todaysUnlinkedAppointments = [],
}: ClientFormDialogProps) {
    const { organization, labels, permissions } = useWorkspaceOrganization();
    const isEditing = client !== null;
    const isDental = organization?.enabledModules
        ? organization.enabledModules.includes('dental')
        : organization?.presetKey === 'dental';

    const [metadata, setMetadata] = useState<MetadataMap | null>(null);
    const [serverErrors, setServerErrors] = useState<
        Record<string, string | undefined>
    >({});
    const [processing, setProcessing] = useState(false);

    const form = useForm<ClientFormValues>({
        resolver: zodResolver(clientFormSchema),
        defaultValues: {
            display_name: '',
            phone: '',
            email: '',
            important_alerts: '',
            link_submission_id: '',
            add_to_queue: false,
            appointment_id: '',
            stay_on_check_ins: stayOnCheckIns,
        },
    });

    const appointmentId = useWatch({
        control: form.control,
        name: 'appointment_id',
    });

    useEffect(() => {
        if (!open) {
            return;
        }

        setServerErrors({});

        if (client) {
            setMetadata(client.metadata);
            form.reset({
                display_name: client.displayName,
                phone: formatPhPhoneDisplay(client.phone),
                email: client.email ?? '',
                important_alerts: client.importantAlerts ?? '',
                link_submission_id: '',
                add_to_queue: false,
                appointment_id: '',
                stay_on_check_ins: false,
            });
            return;
        }

        if (fromSubmission) {
            const subDigits = (
                fromSubmission.suggestedClient.phone ?? ''
            ).replace(/\D+/g, '');
            const subName = (
                fromSubmission.suggestedClient.displayName ||
                fromSubmission.signerName ||
                ''
            )
                .trim()
                .toLowerCase();
            const matchedAppt = todaysUnlinkedAppointments.find((appt) => {
                const apptDigits = (appt.clientPhone ?? '').replace(/\D+/g, '');
                if (
                    subDigits.length >= 7 &&
                    apptDigits.length >= 7 &&
                    subDigits.slice(-7) === apptDigits.slice(-7)
                ) {
                    return true;
                }
                const apptName = appt.clientName.trim().toLowerCase();

                return (
                    subName.length >= 3 &&
                    apptName.length >= 3 &&
                    (apptName.includes(subName) || subName.includes(apptName))
                );
            });

            setMetadata(fromSubmission.suggestedClient.metadata);
            form.reset({
                display_name: fromSubmission.suggestedClient.displayName ?? '',
                phone: formatPhPhoneDisplay(
                    fromSubmission.suggestedClient.phone,
                ),
                email: fromSubmission.suggestedClient.email ?? '',
                important_alerts: '',
                link_submission_id: fromSubmission.id,
                add_to_queue: false,
                appointment_id: matchedAppt?.id ?? '',
                stay_on_check_ins: stayOnCheckIns,
            });
            return;
        }

        setMetadata(null);
        form.reset({
            display_name: '',
            phone: '',
            email: '',
            important_alerts: '',
            link_submission_id: '',
            add_to_queue: false,
            appointment_id: '',
            stay_on_check_ins: stayOnCheckIns,
        });
    }, [
        open,
        client,
        fromSubmission,
        todaysUnlinkedAppointments,
        stayOnCheckIns,
        form,
    ]);

    const onSubmit = (values: ClientFormValues) => {
        setProcessing(true);
        setServerErrors({});

        const payload = {
            ...values,
            important_alerts: values.important_alerts ?? '',
            metadata,
        };

        const options = {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
            onError: (errors: Record<string, string>) => {
                setServerErrors(errors);
                applyInertiaFormErrors(errors, form.setError);
            },
            onFinish: () => setProcessing(false),
        };

        if (isEditing && client) {
            router.patch(updateClient.url(client.id), payload, options);
            return;
        }

        router.post(storeClient.url(), payload, options);
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-xl"
            >
                <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                    <SheetTitle>
                        {isEditing
                            ? `Edit ${labels.client}`
                            : fromSubmission
                              ? `Create ${labels.client} & Link Intake`
                              : `New ${labels.client}`}
                    </SheetTitle>
                    <SheetDescription>
                        {fromSubmission
                            ? 'Details were prefilled from the walk-in intake response and will link automatically on save.'
                            : 'Save contact information to manage service history and signed intake records.'}
                    </SheetDescription>
                </SheetHeader>

                <Form {...form}>
                    <form
                        onSubmit={form.handleSubmit(onSubmit)}
                        noValidate
                        className="flex min-h-0 flex-1 flex-col overflow-hidden"
                    >
                        <div className="min-h-0 flex-1 space-y-5 overflow-x-hidden overflow-y-auto overscroll-contain px-5 py-4">
                            <FormField
                                control={form.control}
                                name="display_name"
                                render={({ field }) => (
                                    <FormItem className="gap-1.5">
                                        <FormLabel>
                                            Full Name
                                            <span
                                                aria-hidden="true"
                                                className="text-destructive"
                                            >
                                                *
                                            </span>
                                        </FormLabel>
                                        <FormControl>
                                            <Input
                                                type="text"
                                                autoComplete="off"
                                                autoCapitalize="words"
                                                placeholder="Full name…"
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
                                    name="phone"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>
                                                Mobile / Phone
                                            </FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="tel"
                                                    inputMode="tel"
                                                    spellCheck={false}
                                                    autoComplete="off"
                                                    placeholder="+63 917 000 0000…"
                                                    className="h-10"
                                                    {...field}
                                                    onChange={(event) =>
                                                        field.onChange(
                                                            formatPhPhoneInput(
                                                                event.target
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

                                <FormField
                                    control={form.control}
                                    name="email"
                                    render={({ field }) => (
                                        <FormItem className="gap-1.5">
                                            <FormLabel>Email</FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="email"
                                                    inputMode="email"
                                                    spellCheck={false}
                                                    autoComplete="off"
                                                    placeholder="name@example.com…"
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
                                name="important_alerts"
                                render={({ field }) => (
                                    <FormItem className="gap-1.5">
                                        <FormLabel>
                                            Important Alerts (optional)
                                        </FormLabel>
                                        <FormControl>
                                            <Textarea
                                                rows={3}
                                                maxLength={1000}
                                                placeholder="Allergies, medical precautions, handling notes, or skin sensitivities — e.g. Allergic to Lidocaine, sensitive scalp, muzzle needed for nail trim"
                                                {...field}
                                                value={field.value ?? ''}
                                            />
                                        </FormControl>
                                        <FormMessage />
                                    </FormItem>
                                )}
                            />

                            {isDental && (
                                <DentalClientFields
                                    key={`${client?.id ?? fromSubmission?.id ?? 'new'}-${open ? 'open' : 'closed'}`}
                                    metadata={metadata}
                                    verticalConfig={
                                        organization?.verticalConfig ?? null
                                    }
                                    errors={serverErrors}
                                    defaultExpanded={Boolean(fromSubmission)}
                                    onChange={setMetadata}
                                />
                            )}

                            {fromSubmission &&
                                permissions.manageAppointments &&
                                todaysUnlinkedAppointments.length > 0 && (
                                    <FormField
                                        control={form.control}
                                        name="appointment_id"
                                        render={({ field }) => (
                                            <FormItem className="gap-1.5">
                                                <Label
                                                    htmlFor="client-form-link-appointment"
                                                    className="text-xs text-muted-foreground"
                                                >
                                                    Link to today&apos;s walk-in
                                                    appointment (optional)
                                                </Label>
                                                <Select
                                                    value={
                                                        field.value || 'none'
                                                    }
                                                    onValueChange={(value) => {
                                                        const nextId =
                                                            value === 'none'
                                                                ? ''
                                                                : value;
                                                        field.onChange(nextId);
                                                        if (nextId !== '') {
                                                            form.setValue(
                                                                'add_to_queue',
                                                                false,
                                                            );
                                                        }
                                                    }}
                                                >
                                                    <SelectTrigger
                                                        id="client-form-link-appointment"
                                                        className="h-9 text-xs"
                                                    >
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="none">
                                                            Don&apos;t link an
                                                            appointment
                                                        </SelectItem>
                                                        {todaysUnlinkedAppointments.map(
                                                            (appt) => (
                                                                <SelectItem
                                                                    key={
                                                                        appt.id
                                                                    }
                                                                    value={
                                                                        appt.id
                                                                    }
                                                                >
                                                                    {
                                                                        appt.clientName
                                                                    }{' '}
                                                                    (
                                                                    {
                                                                        appt.startTimeLocal
                                                                    }
                                                                    )
                                                                </SelectItem>
                                                            ),
                                                        )}
                                                    </SelectContent>
                                                </Select>
                                            </FormItem>
                                        )}
                                    />
                                )}

                            {fromSubmission &&
                                permissions.manageAppointments &&
                                appointmentId === '' && (
                                    <FormField
                                        control={form.control}
                                        name="add_to_queue"
                                        render={({ field }) => (
                                            <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm text-foreground">
                                                <Checkbox
                                                    checked={field.value}
                                                    onCheckedChange={(
                                                        checked,
                                                    ) =>
                                                        field.onChange(
                                                            checked === true,
                                                        )
                                                    }
                                                />
                                                <span>
                                                    Add to Today&apos;s Queue
                                                    (Walk-In)
                                                </span>
                                            </label>
                                        )}
                                    />
                                )}
                        </div>

                        <SheetFooter className="shrink-0 flex-col-reverse gap-2 border-t border-border/70 px-5 py-3.5 sm:flex-row sm:justify-end">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => onOpenChange(false)}
                                disabled={processing}
                            >
                                Cancel
                            </Button>

                            <Button type="submit" disabled={processing}>
                                {processing && (
                                    <Loader2
                                        aria-hidden="true"
                                        className="animate-spin"
                                    />
                                )}
                                <span>
                                    {processing
                                        ? 'Saving…'
                                        : isEditing
                                          ? 'Save Changes'
                                          : fromSubmission
                                            ? `Save & Link ${labels.client}`
                                            : `Create ${labels.client}`}
                                </span>
                            </Button>
                        </SheetFooter>
                    </form>
                </Form>
            </SheetContent>
        </Sheet>
    );
}
