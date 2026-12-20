import { useForm } from '@inertiajs/react';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import {
    store as storeClient,
    update as updateClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { DentalClientFields } from '@/Components/Modules/Dental/DentalClientFields';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import { useWorkspaceOrganization } from '@/Layouts/WorkspaceLayout';
import type { ClientDetail, IntakeSubmissionItem, MetadataMap } from '@/types';

type ClientFormDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    client?: ClientDetail | null;
    fromSubmission?: IntakeSubmissionItem | null;
};

type ClientFormValues = {
    display_name: string;
    phone: string;
    email: string;
    metadata: MetadataMap | null;
    link_submission_id: string;
};

export function ClientFormDialog({
    open,
    onOpenChange,
    client = null,
    fromSubmission = null,
}: ClientFormDialogProps) {
    const { organization, labels } = useWorkspaceOrganization();
    const isEditing = client !== null;
    const isDental = organization?.presetKey === 'dental';

    const { data, setData, post, patch, processing, errors, clearErrors } =
        useForm<ClientFormValues>({
            display_name: '',
            phone: '',
            email: '',
            metadata: null,
            link_submission_id: '',
        });

    useEffect(() => {
        if (!open) {
            return;
        }

        clearErrors();

        if (client) {
            setData({
                display_name: client.displayName,
                phone: client.phone ?? '',
                email: client.email ?? '',
                metadata: client.metadata,
                link_submission_id: '',
            });
            return;
        }

        if (fromSubmission) {
            setData({
                display_name: fromSubmission.suggestedClient.displayName,
                phone: fromSubmission.suggestedClient.phone,
                email: fromSubmission.suggestedClient.email,
                metadata: fromSubmission.suggestedClient.metadata,
                link_submission_id: fromSubmission.id,
            });
            return;
        }

        setData({
            display_name: '',
            phone: '',
            email: '',
            metadata: null,
            link_submission_id: '',
        });
    }, [open, client, fromSubmission, clearErrors, setData]);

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

    const inputClass =
        'min-h-12 w-full rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-2.5 text-base text-[#10201E] transition-colors placeholder:text-[#738A86] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]';

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto overscroll-contain border-[#DCE4E2] bg-white sm:max-w-2xl dark:border-[#243331] dark:bg-[#131C1B]">
                <DialogHeader>
                    <DialogTitle className="text-xl font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                        {isEditing
                            ? `Edit ${labels.client}`
                            : fromSubmission
                              ? `Create ${labels.client} & Link Intake`
                              : `New ${labels.client}`}
                    </DialogTitle>
                    <DialogDescription className="text-sm text-[#4E6360] dark:text-[#97ACA8]">
                        {fromSubmission
                            ? `Details were prefilled from the walk-in intake response and will link automatically on save.`
                            : `Save contact information to manage service history and signed intake records.`}
                    </DialogDescription>
                </DialogHeader>

                <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="flex flex-col gap-5"
                >
                    <div className="flex flex-col gap-1.5">
                        <label
                            htmlFor="client-display-name"
                            className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                        >
                            Full Name
                            <span
                                aria-hidden="true"
                                className="ml-1 text-[#B91C1C] dark:text-red-400"
                            >
                                *
                            </span>
                        </label>
                        <input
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
                            className={inputClass}
                        />
                        {errors.display_name && (
                            <p className="text-sm text-[#B91C1C] dark:text-red-400">
                                {errors.display_name}
                            </p>
                        )}
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                            <label
                                htmlFor="client-phone"
                                className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                            >
                                Mobile / Phone
                            </label>
                            <input
                                id="client-phone"
                                name="phone"
                                type="tel"
                                inputMode="tel"
                                spellCheck={false}
                                autoComplete="off"
                                placeholder="+63 917 000 0000…"
                                value={data.phone}
                                onChange={(event) =>
                                    setData('phone', event.target.value)
                                }
                                className={inputClass}
                            />
                            {errors.phone && (
                                <p className="text-sm text-[#B91C1C] dark:text-red-400">
                                    {errors.phone}
                                </p>
                            )}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label
                                htmlFor="client-email"
                                className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                            >
                                Email
                            </label>
                            <input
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
                                className={inputClass}
                            />
                            {errors.email && (
                                <p className="text-sm text-[#B91C1C] dark:text-red-400">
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

                    <DialogFooter className="gap-2.5 pt-2">
                        <button
                            type="button"
                            onClick={() => onOpenChange(false)}
                            disabled={processing}
                            className="inline-flex min-h-11 touch-manipulation items-center justify-center rounded-xl border border-[#C5D3D0] bg-white px-4 py-2.5 text-sm font-medium text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                        >
                            Cancel
                        </button>

                        <button
                            type="submit"
                            disabled={processing}
                            className="inline-flex min-h-11 touch-manipulation items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0D655E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-65 dark:bg-teal-600 dark:hover:bg-teal-500"
                        >
                            {processing && (
                                <Loader2
                                    aria-hidden="true"
                                    className="size-4 animate-spin"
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
                        </button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
