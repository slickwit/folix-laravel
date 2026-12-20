import { Link, useForm } from '@inertiajs/react';
import {
    FileCheck2,
    History,
    Link2,
    Loader2,
    ShieldCheck,
    UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { update as linkSubmissionClient } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionClientLinkController';
import { show as showSignature } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionSignatureController';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import { FormattedTimestamp } from '@/Components/workspace/format-date';
import { useWorkspaceOrganization } from '@/Layouts/WorkspaceLayout';
import type { IntakeSubmissionItem, LinkableClient } from '@/types';

type IntakeSubmissionDrawerProps = {
    submission: IntakeSubmissionItem | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    linkableClients: LinkableClient[];
    onCreateAndLink?: (submission: IntakeSubmissionItem) => void;
};

export function IntakeSubmissionDrawer({
    submission,
    open,
    onOpenChange,
    linkableClients,
    onCreateAndLink,
}: IntakeSubmissionDrawerProps) {
    const { labels } = useWorkspaceOrganization();
    const [clientFilter, setClientFilter] = useState('');
    const [signatureFailed, setSignatureFailed] = useState(false);

    const { data, setData, patch, processing, errors, clearErrors } = useForm({
        client_id: '',
    });

    useEffect(() => {
        if (!open || !submission) {
            return;
        }

        clearErrors();
        setClientFilter('');
        setSignatureFailed(false);
        setData('client_id', submission.linkedClient?.id ?? '');
    }, [open, submission, clearErrors, setData]);

    const filteredClients = useMemo(() => {
        const needle = clientFilter.trim().toLowerCase();

        if (needle === '') {
            return linkableClients;
        }

        return linkableClients.filter(
            (client) =>
                client.displayName.toLowerCase().includes(needle) ||
                (client.phone ?? '').toLowerCase().includes(needle),
        );
    }, [clientFilter, linkableClients]);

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
            <DialogContent className="max-h-[92dvh] overflow-y-auto overscroll-contain border-[#DCE4E2] bg-white sm:max-w-2xl dark:border-[#243331] dark:bg-[#131C1B]">
                <DialogHeader>
                    <div className="flex flex-wrap items-center gap-2">
                        <DialogTitle className="text-xl font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                            {submission.suggestedClient.displayName ||
                                labels.intakeSubmission}
                        </DialogTitle>

                        {submission.versionNumber && (
                            <span className="rounded-md border border-[#DCE4E2] bg-[#F2F6F5] px-2 py-0.5 text-xs font-medium text-[#0F766E] tabular-nums dark:border-[#2D403D] dark:bg-[#1C2A28] dark:text-teal-300">
                                {submission.formName} v
                                {submission.versionNumber}
                            </span>
                        )}
                    </div>

                    <DialogDescription className="text-sm text-[#4E6360] dark:text-[#97ACA8]">
                        Submitted{' '}
                        <FormattedTimestamp
                            iso={submission.submittedAt}
                            className="font-medium text-[#10201E] tabular-nums dark:text-[#ECF3F2]"
                        />{' '}
                        — immutable snapshot preserved as shown at check-in.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex flex-col gap-5">
                    <div className="rounded-xl border border-[#DCE4E2] bg-[#F8FAFA] p-4 dark:border-[#243331] dark:bg-[#101817]">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2 text-sm font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                                <Link2
                                    aria-hidden="true"
                                    className="size-4 text-[#0F766E] dark:text-teal-400"
                                />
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
                                        className="text-[#0F766E] underline-offset-2 hover:underline dark:text-teal-400"
                                    >
                                        {submission.linkedClient.displayName}
                                    </Link>
                                )}
                            </div>

                            {!submission.linkedClient && onCreateAndLink && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        onOpenChange(false);
                                        onCreateAndLink(submission);
                                    }}
                                    className="inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0D655E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:bg-teal-600"
                                >
                                    <UserPlus
                                        aria-hidden="true"
                                        className="size-3.5"
                                    />
                                    <span>
                                        Create & Link New {labels.client}
                                    </span>
                                </button>
                            )}
                        </div>

                        <form
                            onSubmit={handleLinkSubmit}
                            className="mt-3 flex flex-col gap-2.5"
                        >
                            <label
                                htmlFor="link-client-select"
                                className="text-xs font-medium text-[#4E6360] dark:text-[#97ACA8]"
                            >
                                {submission.linkedClient
                                    ? `Re-link to a different active ${labels.client}`
                                    : `Or link to an existing active ${labels.client}`}
                            </label>

                            {linkableClients.length > 8 && (
                                <input
                                    type="search"
                                    aria-label={`Filter ${labels.clients}`}
                                    autoComplete="off"
                                    placeholder={`Filter ${labels.clients.toLowerCase()} by name or phone…`}
                                    value={clientFilter}
                                    onChange={(event) =>
                                        setClientFilter(event.target.value)
                                    }
                                    className="min-h-10 w-full rounded-xl border border-[#C5D3D0] bg-white px-3 py-1.5 text-sm text-[#10201E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                                />
                            )}

                            <div className="flex flex-col gap-2 sm:flex-row">
                                <select
                                    id="link-client-select"
                                    name="client_id"
                                    value={data.client_id}
                                    onChange={(event) =>
                                        setData('client_id', event.target.value)
                                    }
                                    className="min-h-11 flex-1 rounded-xl border border-[#C5D3D0] bg-white px-3 py-2 text-base text-[#10201E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                                >
                                    <option
                                        value=""
                                        className="bg-white text-[#10201E] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                                    >
                                        Select {labels.client.toLowerCase()}…
                                    </option>
                                    {filteredClients.map((client) => (
                                        <option
                                            key={client.id}
                                            value={client.id}
                                            className="bg-white text-[#10201E] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                                        >
                                            {client.displayName}
                                            {client.phone
                                                ? ` (${client.phone})`
                                                : ''}
                                        </option>
                                    ))}
                                </select>

                                <button
                                    type="submit"
                                    disabled={
                                        processing ||
                                        data.client_id === '' ||
                                        data.client_id ===
                                            (submission.linkedClient?.id ?? '')
                                    }
                                    className="inline-flex min-h-11 shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-[#0F766E] bg-white px-4 py-2 text-sm font-semibold text-[#0F766E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 dark:border-teal-500 dark:bg-[#131C1B] dark:text-teal-300"
                                >
                                    {processing && (
                                        <Loader2
                                            aria-hidden="true"
                                            className="size-4 animate-spin"
                                        />
                                    )}
                                    <span>
                                        {submission.linkedClient
                                            ? 'Update Link'
                                            : `Link ${labels.client}`}
                                    </span>
                                </button>
                            </div>

                            {errors.client_id && (
                                <p className="text-xs text-[#B91C1C] dark:text-red-400">
                                    {errors.client_id}
                                </p>
                            )}
                        </form>

                        {submission.linkHistory.length > 0 && (
                            <div className="mt-3 border-t border-[#DCE4E2] pt-3 dark:border-[#243331]">
                                <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#4E6360] dark:text-[#97ACA8]">
                                    <History
                                        aria-hidden="true"
                                        className="size-3.5"
                                    />
                                    <span>Link Audit History</span>
                                </p>
                                <ul className="flex flex-col gap-1 text-xs text-[#4E6360] dark:text-[#97ACA8]">
                                    {submission.linkHistory.map((entry) => (
                                        <li key={entry.id}>
                                            {entry.previousClientName
                                                ? `Moved from ${entry.previousClientName} to `
                                                : 'Linked to '}
                                            <strong className="font-medium text-[#10201E] dark:text-[#ECF3F2]">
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
                            className="rounded-xl border border-[#DCE4E2] bg-white p-4 dark:border-[#243331] dark:bg-[#131C1B]"
                        >
                            <h3 className="mb-3 text-sm font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                                {section.title}
                            </h3>

                            <dl className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
                                {section.items.map((item) => (
                                    <div
                                        key={item.key}
                                        className="flex flex-col gap-0.5"
                                    >
                                        <dt className="text-xs text-[#4E6360] dark:text-[#97ACA8]">
                                            {item.label}
                                        </dt>
                                        <dd className="text-sm font-medium break-words text-[#10201E] dark:text-[#ECF3F2]">
                                            {item.displayValue}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    ))}

                    {(submission.consentSnapshot ||
                        submission.hasSignatureRecord) && (
                        <section className="rounded-xl border border-[#DCE4E2] bg-[#F2F6F5]/75 p-4 dark:border-[#243331] dark:bg-[#101817]">
                            <div className="mb-2.5 flex items-center gap-2">
                                <ShieldCheck
                                    aria-hidden="true"
                                    className="size-4 text-[#0F766E] dark:text-teal-400"
                                />
                                <h3 className="text-sm font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                                    Signed Consent Snapshot
                                </h3>
                            </div>

                            {submission.consentSnapshot && (
                                <p className="rounded-lg border border-[#DCE4E2] bg-white p-3.5 text-xs leading-relaxed text-[#243735] dark:border-[#243331] dark:bg-[#131C1B] dark:text-[#D5E2DF]">
                                    {submission.consentSnapshot.text}
                                </p>
                            )}

                            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#4E6360] dark:text-[#97ACA8]">
                                {submission.signerName && (
                                    <span>
                                        Signed by:{' '}
                                        <strong className="font-medium text-[#10201E] dark:text-[#ECF3F2]">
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
                                <div className="mt-3 overflow-hidden rounded-xl border border-[#C5D3D0] bg-white p-3 dark:border-[#2D403D]">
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
                                <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-[#0F766E]/25 bg-white px-3 py-2 text-xs font-medium text-[#0F766E] dark:border-teal-500/35 dark:bg-[#131C1B] dark:text-teal-300">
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
