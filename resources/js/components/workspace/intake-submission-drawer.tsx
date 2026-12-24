import { Link, useForm } from '@inertiajs/react';
import {
    FileCheck2,
    History,
    Link2,
    Loader2,
    Printer,
    ShieldCheck,
    UserPlus,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { update as linkSubmissionClient } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionClientLinkController';
import { show as printIntakeSubmission } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionPrintController';
import { show as showSignature } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionSignatureController';
import { ClientCombobox } from '@/components/client-combobox';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import type { IntakeSubmissionItem, LinkableClient } from '@/types';

export type UnlinkedAppointmentOption = {
    id: string;
    clientName: string;
    clientPhone: string | null;
    title: string;
    startTimeLocal: string;
    bookingType: 'scheduled' | 'walk_in';
};

type IntakeSubmissionDrawerProps = {
    submission: IntakeSubmissionItem | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    linkableClients?: LinkableClient[];
    todaysUnlinkedAppointments?: UnlinkedAppointmentOption[];
    onCreateAndLink?: (submission: IntakeSubmissionItem) => void;
};

function findMatchingAppointmentId(
    submission: IntakeSubmissionItem,
    appointments: UnlinkedAppointmentOption[],
): string {
    const subDigits = (submission.suggestedClient.phone ?? '').replace(
        /\D+/g,
        '',
    );
    const subName = (
        submission.suggestedClient.displayName ||
        submission.signerName ||
        ''
    )
        .trim()
        .toLowerCase();

    const match = appointments.find((appt) => {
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

    return match?.id ?? '';
}

export function IntakeSubmissionDrawer({
    submission,
    open,
    onOpenChange,
    todaysUnlinkedAppointments = [],
    onCreateAndLink,
}: IntakeSubmissionDrawerProps) {
    const { labels, permissions } = useWorkspaceOrganization();
    const [selectedLabel, setSelectedLabel] = useState('');
    const [signatureFailed, setSignatureFailed] = useState(false);

    const { data, setData, patch, processing, errors, clearErrors } = useForm({
        client_id: '',
        add_to_queue: false,
        appointment_id: '',
    });

    useEffect(() => {
        if (!open || !submission) {
            return;
        }

        clearErrors();
        setSignatureFailed(false);
        setSelectedLabel(submission.linkedClient?.displayName ?? '');
        const matchedApptId = findMatchingAppointmentId(
            submission,
            todaysUnlinkedAppointments,
        );
        setData({
            client_id: submission.linkedClient?.id ?? '',
            add_to_queue: false,
            appointment_id: matchedApptId,
        });
    }, [open, submission, todaysUnlinkedAppointments, clearErrors, setData]);

    if (!submission) {
        return null;
    }

    const handleLinkSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        patch(linkSubmissionClient.url(submission.id), {
            preserveScroll: true,
            onSuccess: () => onOpenChange(false),
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto overscroll-contain sm:max-w-2xl">
                <DialogHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                        <div className="flex flex-wrap items-center gap-2">
                            <DialogTitle>
                                {submission.suggestedClient.displayName ||
                                    labels.intakeSubmission}
                            </DialogTitle>

                            {submission.versionNumber && (
                                <Badge variant="info" className="tabular-nums">
                                    {submission.formName} v
                                    {submission.versionNumber}
                                </Badge>
                            )}
                        </div>

                        <Button asChild variant="outline" size="sm">
                            <Link
                                href={printIntakeSubmission.url(submission.id)}
                            >
                                <Printer aria-hidden="true" />
                                <span>Print / Save PDF</span>
                            </Link>
                        </Button>
                    </div>

                    <DialogDescription>
                        Submitted{' '}
                        <FormattedTimestamp
                            iso={submission.submittedAt}
                            className="font-medium text-foreground tabular-nums"
                        />{' '}
                        — immutable snapshot preserved as shown at check-in.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex flex-col gap-5">
                    <div className="rounded-lg border bg-muted/40 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                                <Link2 aria-hidden="true" className="size-4" />
                                <span>
                                    {submission.linkedClient
                                        ? `Linked ${labels.client}: `
                                        : `Not Linked to a ${labels.client}`}
                                </span>
                                {submission.linkedClient && (
                                    <Link
                                        href={showClient.url(
                                            submission.linkedClient.id,
                                        )}
                                        onClick={() => onOpenChange(false)}
                                        className="underline underline-offset-2 hover:text-primary"
                                    >
                                        {submission.linkedClient.displayName}
                                    </Link>
                                )}
                            </div>

                            {!submission.linkedClient && onCreateAndLink && (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => {
                                        onOpenChange(false);
                                        onCreateAndLink(submission);
                                    }}
                                >
                                    <UserPlus aria-hidden="true" />
                                    <span>
                                        Create &amp; Link New {labels.client}
                                    </span>
                                </Button>
                            )}
                        </div>

                        <form
                            onSubmit={handleLinkSubmit}
                            className="mt-3 flex flex-col gap-2.5"
                        >
                            <Label
                                htmlFor="link-client-select"
                                className="text-xs text-muted-foreground"
                            >
                                {submission.linkedClient
                                    ? `Re-link to a different active ${labels.client}`
                                    : `Or link to an existing active ${labels.client}`}
                            </Label>

                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                <div className="flex-1">
                                    <ClientCombobox
                                        id="link-client-select"
                                        value={data.client_id}
                                        selectedLabel={selectedLabel}
                                        clearable={false}
                                        placeholder={`Search active ${labels.clients.toLowerCase()}…`}
                                        onSelect={(chosen) => {
                                            setSelectedLabel(
                                                chosen
                                                    ? `${chosen.displayName}${chosen.phone ? ` (${chosen.phone})` : ''}`
                                                    : '',
                                            );
                                            setData(
                                                'client_id',
                                                chosen?.id ?? '',
                                            );
                                        }}
                                    />
                                </div>

                                <Button
                                    type="submit"
                                    variant="outline"
                                    className="h-10 shrink-0"
                                    disabled={
                                        processing || data.client_id === ''
                                    }
                                >
                                    {processing && (
                                        <Loader2
                                            aria-hidden="true"
                                            className="animate-spin"
                                        />
                                    )}
                                    <span>
                                        {submission.linkedClient
                                            ? 'Update Link'
                                            : `Link ${labels.client}`}
                                    </span>
                                </Button>
                            </div>

                            {permissions.manageAppointments &&
                                todaysUnlinkedAppointments.length > 0 && (
                                    <div className="flex flex-col gap-1.5">
                                        <Label
                                            htmlFor="drawer-link-appointment"
                                            className="text-xs text-muted-foreground"
                                        >
                                            Link to today&apos;s walk-in
                                            appointment (optional)
                                        </Label>
                                        <Select
                                            value={
                                                data.appointment_id || 'none'
                                            }
                                            onValueChange={(value) => {
                                                const nextId =
                                                    value === 'none'
                                                        ? ''
                                                        : value;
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
                                                id="drawer-link-appointment"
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
                                                            key={appt.id}
                                                            value={appt.id}
                                                        >
                                                            {appt.clientName} (
                                                            {
                                                                appt.startTimeLocal
                                                            }
                                                            )
                                                            {appt.clientPhone
                                                                ? ` · ${formatPhPhoneDisplay(appt.clientPhone)}`
                                                                : ''}
                                                        </SelectItem>
                                                    ),
                                                )}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}

                            {permissions.manageAppointments &&
                                data.appointment_id === '' && (
                                    <label className="flex items-center gap-2 text-xs text-foreground">
                                        <Checkbox
                                            checked={data.add_to_queue}
                                            onCheckedChange={(checked) =>
                                                setData(
                                                    'add_to_queue',
                                                    checked === true,
                                                )
                                            }
                                        />
                                        <span>
                                            Add to Today&apos;s Queue (Walk-In)
                                        </span>
                                    </label>
                                )}

                            {errors.client_id && (
                                <p className="text-xs text-destructive">
                                    {errors.client_id}
                                </p>
                            )}
                        </form>

                        {submission.linkHistory.length > 0 && (
                            <div className="mt-3 border-t pt-3">
                                <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                    <History
                                        aria-hidden="true"
                                        className="size-3.5"
                                    />
                                    <span>Link Audit History</span>
                                </p>
                                <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
                                    {submission.linkHistory.map((entry) => (
                                        <li key={entry.id}>
                                            {entry.previousClientName
                                                ? `Moved from ${entry.previousClientName} to `
                                                : 'Linked to '}
                                            <strong className="font-medium text-foreground">
                                                {entry.clientName ?? 'record'}
                                            </strong>{' '}
                                            by {entry.changedByName} on{' '}
                                            <FormattedTimestamp
                                                iso={entry.changedAt}
                                            />
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>

                    {submission.sections.map((section) => (
                        <section
                            key={section.key}
                            className="rounded-lg border bg-card p-4"
                        >
                            <h3 className="mb-3 text-sm font-semibold text-foreground">
                                {section.title}
                            </h3>

                            <dl className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
                                {section.items.map((item) => (
                                    <div
                                        key={item.key}
                                        className="flex flex-col gap-0.5"
                                    >
                                        <dt className="text-xs text-muted-foreground">
                                            {item.label}
                                        </dt>
                                        <dd className="text-sm font-medium break-words text-foreground">
                                            {item.displayValue}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    ))}

                    {(submission.consentSnapshot ||
                        submission.hasSignatureRecord) && (
                        <section className="rounded-lg border bg-muted/40 p-4">
                            <div className="mb-2.5 flex items-center gap-2">
                                <ShieldCheck
                                    aria-hidden="true"
                                    className="size-4"
                                />
                                <h3 className="text-sm font-semibold text-foreground">
                                    Signed Consent Snapshot
                                </h3>
                            </div>

                            {submission.consentSnapshot && (
                                <div className="rounded-md border bg-background p-3.5">
                                    {submission.consentSnapshot.title && (
                                        <p className="mb-1.5 text-xs font-semibold text-foreground">
                                            {submission.consentSnapshot.title}
                                        </p>
                                    )}
                                    <p className="text-xs leading-relaxed text-foreground/90">
                                        {submission.consentSnapshot.text}
                                    </p>
                                </div>
                            )}

                            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
                                {submission.signerName && (
                                    <span>
                                        Signed by:{' '}
                                        <strong className="font-medium text-foreground">
                                            {submission.signerName}
                                        </strong>
                                        {submission.signerRelationship
                                            ? ` (${submission.signerRelationship})`
                                            : ''}
                                    </span>
                                )}

                                {submission.consentedAt && (
                                    <span>
                                        Consented:{' '}
                                        <FormattedTimestamp
                                            iso={submission.consentedAt}
                                            className="tabular-nums"
                                        />
                                    </span>
                                )}
                            </div>

                            {submission.hasSignatureImage &&
                            !signatureFailed ? (
                                <div className="mt-3 overflow-hidden rounded-md border bg-white p-3">
                                    <img
                                        src={showSignature.url(submission.id)}
                                        alt={`Signature of ${submission.signerName ?? 'respondent'}`}
                                        width={420}
                                        height={120}
                                        loading="lazy"
                                        onError={() => setSignatureFailed(true)}
                                        className="max-h-28 w-auto object-contain"
                                    />
                                </div>
                            ) : submission.hasSignatureRecord ? (
                                <div className="mt-3 inline-flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-xs font-medium text-foreground">
                                    <FileCheck2
                                        aria-hidden="true"
                                        className="size-4"
                                    />
                                    <span>
                                        Signed consent recorded on file
                                        {submission.signerName
                                            ? ` (${submission.signerName})`
                                            : ''}
                                    </span>
                                </div>
                            ) : null}
                        </section>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
