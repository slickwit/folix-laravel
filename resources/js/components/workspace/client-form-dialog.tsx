import { useForm } from '@inertiajs/react';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import {
    store as storeClient,
    update as updateClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { DentalClientFields } from '@/components/modules/dental/dental-client-fields';
import { Button } from '@/components/ui/button';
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
import type { ClientDetail, IntakeSubmissionItem, MetadataMap } from '@/types';

type ClientFormDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    client?: ClientDetail | null;
    fromSubmission?: IntakeSubmissionItem | null;
    stayOnCheckIns?: boolean;
    todaysUnlinkedAppointments?: UnlinkedAppointmentOption[];
};

type ClientFormValues = {
    display_name: string;
    phone: string;
    email: string;
    metadata: MetadataMap | null;
    link_submission_id: string;
    add_to_queue: boolean;
    appointment_id: string;
    stay_on_check_ins: boolean;
};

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
    const isDental = organization?.presetKey === 'dental';

    const { data, setData, post, patch, processing, errors, clearErrors } =
        useForm<ClientFormValues>({
            display_name: '',
            phone: '',
            email: '',
            metadata: null,
            link_submission_id: '',
            add_to_queue: false,
            appointment_id: '',
            stay_on_check_ins: stayOnCheckIns,
        });

    useEffect(() => {
        if (!open) {
            return;
        }

        clearErrors();

        if (client) {
            setData({
                display_name: client.displayName,
                phone: formatPhPhoneDisplay(client.phone),
                email: client.email ?? '',
                metadata: client.metadata,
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

            setData({
                display_name: fromSubmission.suggestedClient.displayName,
                phone: formatPhPhoneDisplay(
                    fromSubmission.suggestedClient.phone,
                ),
                email: fromSubmission.suggestedClient.email,
                metadata: fromSubmission.suggestedClient.metadata,
                link_submission_id: fromSubmission.id,
                add_to_queue: false,
                appointment_id: matchedAppt?.id ?? '',
                stay_on_check_ins: stayOnCheckIns,
            });
            return;
        }

        setData({
            display_name: '',
            phone: '',
            email: '',
            metadata: null,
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
        clearErrors,
        setData,
    ]);

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (isEditing && client) {
            patch(updateClient.url(client.id), {
                preserveScroll: true,
                onSuccess: () => onOpenChange(false),
            });
            return;
        }

        post(storeClient.url(), {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>
                        {isEditing
                            ? `Edit ${labels.client}`
                            : fromSubmission
                              ? `Create ${labels.client} & Link Intake`
                              : `New ${labels.client}`}
                    </DialogTitle>
                    <DialogDescription>
                        {fromSubmission
                            ? 'Details were prefilled from the walk-in intake response and will link automatically on save.'
                            : 'Save contact information to manage service history and signed intake records.'}
                    </DialogDescription>
                </DialogHeader>

                <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="flex flex-col gap-5"
                >
                    <div className="flex flex-col gap-1.5">
                        <Label htmlFor="client-display-name">
                            Full Name
                            <span
                                aria-hidden="true"
                                className="text-destructive"
                            >
                                *
                            </span>
                        </Label>
                        <Input
                            id="client-display-name"
                            name="display_name"
                            type="text"
                            required
                            autoComplete="off"
                            placeholder="Full name…"
                            value={data.display_name}
                            aria-invalid={
                                Boolean(errors.display_name) || undefined
                            }
                            onChange={(event) =>
                                setData('display_name', event.target.value)
                            }
                            className="h-10"
                        />
                        {errors.display_name && (
                            <p className="text-sm text-destructive">
                                {errors.display_name}
                            </p>
                        )}
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="client-phone">Mobile / Phone</Label>
                            <Input
                                id="client-phone"
                                name="phone"
                                type="tel"
                                inputMode="tel"
                                spellCheck={false}
                                autoComplete="off"
                                placeholder="+63 917 000 0000…"
                                value={data.phone}
                                onChange={(event) =>
                                    setData(
                                        'phone',
                                        formatPhPhoneInput(event.target.value),
                                    )
                                }
                                className="h-10"
                            />
                            {errors.phone && (
                                <p className="text-sm text-destructive">
                                    {errors.phone}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="client-email">Email</Label>
                            <Input
                                id="client-email"
                                name="email"
                                type="email"
                                inputMode="email"
                                spellCheck={false}
                                autoComplete="off"
                                placeholder="name@example.com…"
                                value={data.email}
                                onChange={(event) =>
                                    setData('email', event.target.value)
                                }
                                className="h-10"
                            />
                            {errors.email && (
                                <p className="text-sm text-destructive">
                                    {errors.email}
                                </p>
                            )}
                        </div>
                    </div>

                    {isDental && (
                        <DentalClientFields
                            key={`${client?.id ?? fromSubmission?.id ?? 'new'}-${open ? 'open' : 'closed'}`}
                            metadata={data.metadata}
                            verticalConfig={
                                organization?.verticalConfig ?? null
                            }
                            errors={
                                errors as Record<string, string | undefined>
                            }
                            defaultExpanded={Boolean(fromSubmission)}
                            onChange={(nextMetadata) =>
                                setData('metadata', nextMetadata)
                            }
                        />
                    )}

                    {fromSubmission &&
                        permissions.manageAppointments &&
                        todaysUnlinkedAppointments.length > 0 && (
                            <div className="flex flex-col gap-1.5">
                                <Label
                                    htmlFor="client-form-link-appointment"
                                    className="text-xs text-muted-foreground"
                                >
                                    Link to today&apos;s walk-in appointment
                                    (optional)
                                </Label>
                                <Select
                                    value={data.appointment_id || 'none'}
                                    onValueChange={(value) => {
                                        const nextId =
                                            value === 'none' ? '' : value;
                                        setData((prev) => ({
                                            ...prev,
                                            appointment_id: nextId,
                                            add_to_queue:
                                                nextId !== ''
                                                    ? false
                                                    : prev.add_to_queue,
                                        }));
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
                                            Don&apos;t link an appointment
                                        </SelectItem>
                                        {todaysUnlinkedAppointments.map(
                                            (appt) => (
                                                <SelectItem
                                                    key={appt.id}
                                                    value={appt.id}
                                                >
                                                    {appt.clientName} (
                                                    {appt.startTimeLocal})
                                                </SelectItem>
                                            ),
                                        )}
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                    {fromSubmission &&
                        permissions.manageAppointments &&
                        data.appointment_id === '' && (
                            <label className="flex items-center gap-2.5 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm text-foreground">
                                <Checkbox
                                    checked={data.add_to_queue}
                                    onCheckedChange={(checked) =>
                                        setData(
                                            'add_to_queue',
                                            checked === true,
                                        )
                                    }
                                />
                                <span>Add to Today&apos;s Queue (Walk-In)</span>
                            </label>
                        )}

                    <DialogFooter className="gap-2 pt-2">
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
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
