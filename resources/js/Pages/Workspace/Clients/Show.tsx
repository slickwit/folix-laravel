import { Head, Link, router, useForm } from '@inertiajs/react';
import {
    Archive,
    ArchiveRestore,
    ArrowLeft,
    ChevronDown,
    ChevronUp,
    FileCheck2,
    History,
    Link2,
    Loader2,
    Mail,
    Pencil,
    Phone,
    Plus,
    ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import {
    destroy as restoreClient,
    store as archiveClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientArchiveController';
import { index as clientsIndex } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import {
    store as storeServiceRecord,
    update as updateServiceRecord,
} from '@/actions/App/Http/Controllers/Workspace/ClientServiceRecordController';
import { update as linkSubmissionClient } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionClientLinkController';
import { show as showSignature } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionSignatureController';
import { DentalClientSummary } from '@/Components/Modules/Dental/DentalClientSummary';
import { DentalServiceRecordBadge } from '@/Components/Modules/Dental/DentalServiceRecordBadge';
import { DentalServiceRecordFields } from '@/Components/Modules/Dental/DentalServiceRecordFields';
import { parseDentalConfig } from '@/Components/Modules/Dental/types';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import { ClientFormDialog } from '@/Components/workspace/client-form-dialog';
import { FormattedTimestamp } from '@/Components/workspace/format-date';
import { IntakeSubmissionDrawer } from '@/Components/workspace/intake-submission-drawer';
import WorkspaceLayout, {
    useWorkspaceOrganization,
} from '@/Layouts/WorkspaceLayout';
import type {
    ClientDetail,
    IntakeSubmissionItem,
    LinkableClient,
    MetadataMap,
    ServiceRecordItem,
} from '@/types';

type ClientShowProps = {
    client: ClientDetail;
    serviceRecords: ServiceRecordItem[];
    intakeSubmissions: IntakeSubmissionItem[];
    unlinkedSubmissions: IntakeSubmissionItem[];
    linkableClients: LinkableClient[];
    defaultOccurredAtLocal: string;
};

type ServiceRecordFormValues = {
    title: string;
    occurred_at: string;
    summary: string;
    notes: string;
    metadata: MetadataMap | null;
};

function ServiceRecordComposer({
    clientId,
    defaultOccurredAtLocal,
    existingRecord,
    isDental,
    verticalConfig,
    serviceRecordLabel,
    onClose,
}: {
    clientId: string;
    defaultOccurredAtLocal: string;
    existingRecord?: ServiceRecordItem;
    isDental: boolean;
    verticalConfig: Record<string, unknown> | null;
    serviceRecordLabel: string;
    onClose: () => void;
}) {
    const isRevising = existingRecord !== undefined;
    const dentalConfig = isDental ? parseDentalConfig(verticalConfig) : null;
    const defaultProcedureKey = dentalConfig
        ? (Object.keys(dentalConfig.procedures)[0] ?? 'consultation')
        : '';
    const defaultDentalTitle = dentalConfig
        ? (dentalConfig.procedures[defaultProcedureKey] ?? '')
        : '';

    const [titleCustomized, setTitleCustomized] = useState(
        Boolean(existingRecord),
    );

    const { data, setData, post, patch, processing, errors } =
        useForm<ServiceRecordFormValues>({
            title: existingRecord?.title ?? (isDental ? defaultDentalTitle : ''),
            occurred_at:
                existingRecord?.occurredAtLocal ?? defaultOccurredAtLocal,
            summary: existingRecord?.summary ?? '',
            notes: existingRecord?.notes ?? '',
            metadata:
                existingRecord?.metadata ??
                (isDental
                    ? {
                          dental: {
                              procedure: defaultProcedureKey,
                              teeth: [],
                              surfaces: [],
                              findings: null,
                          },
                      }
                    : null),
        });

    const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (isRevising && existingRecord) {
            patch(
                updateServiceRecord.url({
                    client: clientId,
                    serviceRecord: existingRecord.id,
                }),
                {
                    preserveScroll: true,
                    onSuccess: () => onClose(),
                },
            );
            return;
        }

        post(storeServiceRecord.url(clientId), {
            preserveScroll: true,
            onSuccess: () => onClose(),
        });
    };

    const inputClass =
        'min-h-12 w-full rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-2.5 text-base text-[#10201E] transition-colors placeholder:text-[#738A86] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]';

    const clientError = (errors as Record<string, string | undefined>).client;

    return (
        <form
            onSubmit={handleSubmit}
            noValidate
            className="flex flex-col gap-4 rounded-2xl border border-[#0F766E]/35 bg-white p-4 shadow-xs sm:p-6 dark:border-teal-500/40 dark:bg-[#131C1B]"
        >
            <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                    {isRevising
                        ? `Revise ${serviceRecordLabel}`
                        : `Log ${serviceRecordLabel}`}
                </h3>
                {isRevising && (
                    <span className="text-xs text-[#4E6360] dark:text-[#97ACA8]">
                        Previous values are retained in revision history
                    </span>
                )}
            </div>

            {clientError && (
                <p
                    role="alert"
                    className="rounded-xl border border-[#B91C1C]/30 bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#991B1B] dark:border-red-500/35 dark:bg-red-950/30 dark:text-red-200"
                >
                    {clientError}
                </p>
            )}

            {isDental && (
                <DentalServiceRecordFields
                    metadata={data.metadata}
                    verticalConfig={verticalConfig}
                    errors={errors as Record<string, string | undefined>}
                    onChange={(nextMetadata, suggestedTitle) => {
                        setData((previous) => ({
                            ...previous,
                            metadata: nextMetadata,
                            title:
                                suggestedTitle && !titleCustomized
                                    ? suggestedTitle
                                    : previous.title,
                        }));
                    }}
                />
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                    <label
                        htmlFor={`sr-title-${existingRecord?.id ?? 'new'}`}
                        className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                    >
                        Title
                        <span
                            aria-hidden="true"
                            className="ml-1 text-[#B91C1C] dark:text-red-400"
                        >
                            *
                        </span>
                    </label>
                    <input
                        id={`sr-title-${existingRecord?.id ?? 'new'}`}
                        name="title"
                        type="text"
                        required
                        autoComplete="off"
                        placeholder={`${serviceRecordLabel} title…`}
                        value={data.title}
                        onChange={(event) => {
                            setTitleCustomized(true);
                            setData('title', event.target.value);
                        }}
                        className={inputClass}
                    />
                    {errors.title && (
                        <p className="text-xs text-[#B91C1C] dark:text-red-400">
                            {errors.title}
                        </p>
                    )}
                </div>

                <div className="flex flex-col gap-1.5">
                    <label
                        htmlFor={`sr-occurred-${existingRecord?.id ?? 'new'}`}
                        className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                    >
                        Date & Time Occurred
                        <span
                            aria-hidden="true"
                            className="ml-1 text-[#B91C1C] dark:text-red-400"
                        >
                            *
                        </span>
                    </label>
                    <input
                        id={`sr-occurred-${existingRecord?.id ?? 'new'}`}
                        name="occurred_at"
                        type="datetime-local"
                        required
                        value={data.occurred_at}
                        onChange={(event) =>
                            setData('occurred_at', event.target.value)
                        }
                        className={inputClass}
                    />
                    {errors.occurred_at && (
                        <p className="text-xs text-[#B91C1C] dark:text-red-400">
                            {errors.occurred_at}
                        </p>
                    )}
                </div>
            </div>

            <div className="flex flex-col gap-1.5">
                <label
                    htmlFor={`sr-summary-${existingRecord?.id ?? 'new'}`}
                    className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                >
                    Summary
                </label>
                <input
                    id={`sr-summary-${existingRecord?.id ?? 'new'}`}
                    name="summary"
                    type="text"
                    autoComplete="off"
                    placeholder="Concise outcome or visit summary…"
                    value={data.summary}
                    onChange={(event) => setData('summary', event.target.value)}
                    className={inputClass}
                />
                {errors.summary && (
                    <p className="text-xs text-[#B91C1C] dark:text-red-400">
                        {errors.summary}
                    </p>
                )}
            </div>

            <div className="flex flex-col gap-1.5">
                <label
                    htmlFor={`sr-notes-${existingRecord?.id ?? 'new'}`}
                    className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]"
                >
                    Detailed Notes
                </label>
                <textarea
                    id={`sr-notes-${existingRecord?.id ?? 'new'}`}
                    name="notes"
                    rows={3}
                    autoComplete="off"
                    placeholder="Additional service or follow-up notes…"
                    value={data.notes}
                    onChange={(event) => setData('notes', event.target.value)}
                    className="w-full rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-2.5 text-base text-[#10201E] transition-colors placeholder:text-[#738A86] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]"
                />
                {errors.notes && (
                    <p className="text-xs text-[#B91C1C] dark:text-red-400">
                        {errors.notes}
                    </p>
                )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                <button
                    type="button"
                    onClick={onClose}
                    disabled={processing}
                    className="inline-flex min-h-11 touch-manipulation items-center justify-center rounded-xl border border-[#C5D3D0] bg-white px-4 py-2 text-sm font-medium text-[#10201E] hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                >
                    Cancel
                </button>

                <button
                    type="submit"
                    disabled={processing}
                    className="inline-flex min-h-11 touch-manipulation items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0D655E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-65 dark:bg-teal-600 dark:hover:bg-teal-500"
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
                            : isRevising
                              ? `Save Revision`
                              : `Save ${serviceRecordLabel}`}
                    </span>
                </button>
            </div>
        </form>
    );
}

function ServiceRecordCard({
    clientId,
    record,
    isClientArchived,
    isDental,
    verticalConfig,
    serviceRecordLabel,
    defaultOccurredAtLocal,
}: {
    clientId: string;
    record: ServiceRecordItem;
    isClientArchived: boolean;
    isDental: boolean;
    verticalConfig: Record<string, unknown> | null;
    serviceRecordLabel: string;
    defaultOccurredAtLocal: string;
}) {
    const [editing, setEditing] = useState(false);
    const [showRevisions, setShowRevisions] = useState(false);

    if (editing) {
        return (
            <ServiceRecordComposer
                clientId={clientId}
                defaultOccurredAtLocal={defaultOccurredAtLocal}
                existingRecord={record}
                isDental={isDental}
                verticalConfig={verticalConfig}
                serviceRecordLabel={serviceRecordLabel}
                onClose={() => setEditing(false)}
            />
        );
    }

    return (
        <article className="flex flex-col gap-3 rounded-2xl border border-[#DCE4E2] bg-white p-4 sm:p-5 dark:border-[#233230] dark:bg-[#131C1B]">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                    <h3 className="text-base font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                        {record.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#4E6360] dark:text-[#97ACA8]">
                        <FormattedTimestamp
                            iso={record.occurredAt}
                            className="font-medium tabular-nums"
                        />
                        {record.recordedByName
                            ? ` — Recorded by ${record.recordedByName}`
                            : ''}
                    </p>
                </div>

                {!isClientArchived && (
                    <button
                        type="button"
                        onClick={() => setEditing(true)}
                        className="inline-flex min-h-9 touch-manipulation items-center gap-1.5 rounded-xl border border-[#DCE4E2] bg-white px-3 py-1.5 text-xs font-medium text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]"
                    >
                        <Pencil aria-hidden="true" className="size-3.5" />
                        <span>Revise</span>
                    </button>
                )}
            </div>

            {isDental && (
                <DentalServiceRecordBadge
                    metadata={record.metadata}
                    verticalConfig={verticalConfig}
                    hideFindingsIfMatchesSummary={record.summary}
                />
            )}

            {record.summary && (
                <p className="text-sm leading-relaxed text-[#243735] dark:text-[#D5E2DF]">
                    {record.summary}
                </p>
            )}

            {record.notes && (
                <p className="rounded-xl bg-[#F8FAFA] p-3 text-sm leading-relaxed whitespace-pre-line text-[#243735] dark:bg-[#101817] dark:text-[#D5E2DF]">
                    {record.notes}
                </p>
            )}

            {record.revisions.length > 0 && (
                <div className="border-t border-[#E6ECEB] pt-2.5 dark:border-[#233230]">
                    <button
                        type="button"
                        aria-expanded={showRevisions}
                        onClick={() =>
                            setShowRevisions((previous) => !previous)
                        }
                        className="inline-flex min-h-8 touch-manipulation items-center gap-1.5 rounded-lg text-xs font-medium text-[#4E6360] hover:text-[#10201E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:text-[#97ACA8] dark:hover:text-[#ECF3F2]"
                    >
                        <History aria-hidden="true" className="size-3.5" />
                        <span>
                            {record.revisions.length}{' '}
                            {record.revisions.length === 1
                                ? 'revision'
                                : 'revisions'}
                        </span>
                        {showRevisions ? (
                            <ChevronUp
                                aria-hidden="true"
                                className="size-3.5"
                            />
                        ) : (
                            <ChevronDown
                                aria-hidden="true"
                                className="size-3.5"
                            />
                        )}
                    </button>

                    {showRevisions && (
                        <ol className="mt-2.5 flex flex-col gap-2.5">
                            {record.revisions.map((revision) => (
                                <li
                                    key={revision.id}
                                    className="rounded-xl border border-[#E6ECEB] bg-[#F8FAFA] p-3 text-xs dark:border-[#243331] dark:bg-[#101817]"
                                >
                                    <p className="font-medium text-[#4E6360] dark:text-[#97ACA8]">
                                        Revised by{' '}
                                        <strong className="text-[#10201E] dark:text-[#ECF3F2]">
                                            {revision.changedByName}
                                        </strong>{' '}
                                        on{' '}
                                        <FormattedTimestamp
                                            iso={revision.changedAt}
                                            className="tabular-nums"
                                        />
                                    </p>

                                    <div className="mt-1.5 flex flex-col gap-1 text-[#243735] dark:text-[#D5E2DF]">
                                        {revision.previousValues.title && (
                                            <p>
                                                Previous title:{' '}
                                                <span className="font-medium">
                                                    {
                                                        revision.previousValues
                                                            .title
                                                    }
                                                </span>
                                            </p>
                                        )}
                                        {revision.previousValues.summary && (
                                            <p>
                                                Previous summary:{' '}
                                                {
                                                    revision.previousValues
                                                        .summary
                                                }
                                            </p>
                                        )}
                                        {revision.previousValues.notes && (
                                            <p>
                                                Previous notes:{' '}
                                                {revision.previousValues.notes}
                                            </p>
                                        )}
                                        {isDental &&
                                            revision.previousValues
                                                .metadata && (
                                                <div className="mt-1">
                                                    <DentalServiceRecordBadge
                                                        metadata={
                                                            revision
                                                                .previousValues
                                                                .metadata
                                                        }
                                                        verticalConfig={
                                                            verticalConfig
                                                        }
                                                    />
                                                </div>
                                            )}
                                    </div>
                                </li>
                            ))}
                        </ol>
                    )}
                </div>
            )}
        </article>
    );
}

export default function ClientShow({
    client,
    serviceRecords,
    intakeSubmissions,
    unlinkedSubmissions,
    linkableClients,
    defaultOccurredAtLocal,
}: ClientShowProps) {
    const { organization, labels } = useWorkspaceOrganization();
    const isDental = organization?.presetKey === 'dental';
    const verticalConfig = organization?.verticalConfig ?? null;

    const [editOpen, setEditOpen] = useState(false);
    const [loggingNewRecord, setLoggingNewRecord] = useState(false);
    const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
    const [isArchiving, setIsArchiving] = useState(false);
    const [activeSubmission, setActiveSubmission] =
        useState<IntakeSubmissionItem | null>(null);
    const [selectedUnlinkedId, setSelectedUnlinkedId] = useState('');
    const [linkingWalkIn, setLinkingWalkIn] = useState(false);
    const [failedSignatures, setFailedSignatures] = useState<
        Record<string, boolean>
    >({});

    const confirmArchive = () => {
        setIsArchiving(true);
        router.post(
            archiveClient.url(client.id),
            {},
            {
                preserveScroll: true,
                onFinish: () => {
                    setIsArchiving(false);
                    setArchiveConfirmOpen(false);
                },
            },
        );
    };

    const handleRestore = () => {
        router.delete(restoreClient.url(client.id), {
            preserveScroll: true,
        });
    };

    const handleAttachWalkIn = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (selectedUnlinkedId === '') {
            return;
        }

        setLinkingWalkIn(true);
        router.patch(
            linkSubmissionClient.url(selectedUnlinkedId),
            { client_id: client.id },
            {
                preserveScroll: true,
                onSuccess: () => setSelectedUnlinkedId(''),
                onFinish: () => setLinkingWalkIn(false),
            },
        );
    };

    return (
        <WorkspaceLayout title={client.displayName}>
            <Head title={`${client.displayName} — ${labels.clients}`} />

            <div className="flex flex-col gap-6">
                <div>
                    <Link
                        href={clientsIndex.url()}
                        prefetch
                        className="inline-flex min-h-9 touch-manipulation items-center gap-1.5 rounded-lg text-sm font-medium text-[#4E6360] transition-colors hover:text-[#10201E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:text-[#97ACA8] dark:hover:text-[#ECF3F2]"
                    >
                        <ArrowLeft aria-hidden="true" className="size-4" />
                        <span>All {labels.clients}</span>
                    </Link>
                </div>

                {client.isArchived && (
                    <div
                        role="status"
                        className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-50 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5 dark:border-amber-500/35 dark:bg-amber-950/35"
                    >
                        <p className="text-sm text-amber-950 dark:text-amber-100">
                            <strong className="font-semibold">
                                Archived {labels.client}.
                            </strong>{' '}
                            History remains read-only until restored.
                        </p>

                        <button
                            type="button"
                            onClick={handleRestore}
                            className="inline-flex min-h-10 shrink-0 touch-manipulation items-center gap-1.5 rounded-xl bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0D655E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:bg-teal-600"
                        >
                            <ArchiveRestore
                                aria-hidden="true"
                                className="size-4"
                            />
                            <span>Restore {labels.client}</span>
                        </button>
                    </div>
                )}

                <section
                    aria-label={`${labels.client} summary`}
                    className="flex flex-col gap-4 rounded-2xl border border-[#DCE4E2] border-t-[3px] border-t-[#0F766E] bg-white p-5 shadow-xs sm:p-6 dark:border-[#233230] dark:border-t-teal-500 dark:bg-[#131C1B]"
                >
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <h1 className="text-2xl font-semibold tracking-tight text-balance text-[#10201E] sm:text-3xl dark:text-[#ECF3F2]">
                                    {client.displayName}
                                </h1>

                                <span
                                    className={`rounded-md px-2.5 py-0.5 text-xs font-medium ${
                                        client.isArchived
                                            ? 'border border-amber-500/35 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200'
                                            : 'border border-[#0F766E]/25 bg-[#F2F6F5] text-[#0F766E] dark:border-teal-500/35 dark:bg-teal-950/35 dark:text-teal-300'
                                    }`}
                                >
                                    {client.isArchived ? 'Archived' : 'Active'}
                                </span>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#4E6360] dark:text-[#97ACA8]">
                                {client.phone && (
                                    <a
                                        href={`tel:${client.phone.replace(/\s+/g, '')}`}
                                        className="inline-flex items-center gap-1.5 font-medium text-[#10201E] tabular-nums hover:text-[#0F766E] dark:text-[#ECF3F2] dark:hover:text-teal-400"
                                    >
                                        <Phone
                                            aria-hidden="true"
                                            className="size-3.5 text-[#0F766E] dark:text-teal-400"
                                        />
                                        <span>{client.phone}</span>
                                    </a>
                                )}

                                {client.email && (
                                    <a
                                        href={`mailto:${client.email}`}
                                        className="inline-flex items-center gap-1.5 hover:text-[#0F766E] dark:hover:text-teal-400"
                                    >
                                        <Mail
                                            aria-hidden="true"
                                            className="size-3.5 text-[#0F766E] dark:text-teal-400"
                                        />
                                        <span>{client.email}</span>
                                    </a>
                                )}

                                {!client.phone && !client.email && (
                                    <span>No phone or email recorded yet</span>
                                )}
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setEditOpen(true)}
                                className="inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-2 text-xs font-medium text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]"
                            >
                                <Pencil
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                                <span>Edit {labels.client}</span>
                            </button>

                            {!client.isArchived && (
                                <button
                                    type="button"
                                    onClick={() => setArchiveConfirmOpen(true)}
                                    className="inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border border-[#DCE4E2] bg-white px-3.5 py-2 text-xs font-medium text-[#4E6360] transition-colors hover:bg-[#FEF2F2] hover:text-[#991B1B] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#97ACA8] dark:hover:text-red-300"
                                >
                                    <Archive
                                        aria-hidden="true"
                                        className="size-3.5"
                                    />
                                    <span>Archive</span>
                                </button>
                            )}
                        </div>
                    </div>

                    {isDental && (
                        <DentalClientSummary
                            metadata={client.metadata}
                            variant="full"
                        />
                    )}
                </section>

                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
                    <section
                        aria-labelledby="service-records-heading"
                        className="flex flex-col gap-4"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <h2
                                id="service-records-heading"
                                className="text-lg font-semibold tracking-tight text-[#10201E] dark:text-[#ECF3F2]"
                            >
                                {labels.serviceRecords} ({serviceRecords.length}
                                )
                            </h2>

                            {!client.isArchived && !loggingNewRecord && (
                                <button
                                    type="button"
                                    onClick={() => setLoggingNewRecord(true)}
                                    className="inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#0D655E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-teal-600 dark:hover:bg-teal-500"
                                >
                                    <Plus
                                        aria-hidden="true"
                                        className="size-4"
                                    />
                                    <span>Log {labels.serviceRecord}</span>
                                </button>
                            )}
                        </div>

                        {loggingNewRecord && !client.isArchived && (
                            <ServiceRecordComposer
                                clientId={client.id}
                                defaultOccurredAtLocal={defaultOccurredAtLocal}
                                isDental={isDental}
                                verticalConfig={verticalConfig}
                                serviceRecordLabel={labels.serviceRecord}
                                onClose={() => setLoggingNewRecord(false)}
                            />
                        )}

                        {serviceRecords.length === 0 ? (
                            <div className="rounded-2xl border border-[#DCE4E2] bg-white px-5 py-10 text-center dark:border-[#233230] dark:bg-[#131C1B]">
                                <p className="text-sm font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                                    No {labels.serviceRecords.toLowerCase()}{' '}
                                    logged yet
                                </p>
                                <p className="mt-1 text-xs text-[#4E6360] dark:text-[#97ACA8]">
                                    {client.isArchived
                                        ? `Restore this ${labels.client.toLowerCase()} to record a new visit.`
                                        : `Record a completed visit using the Log ${labels.serviceRecord} button above.`}
                                </p>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-3.5">
                                {serviceRecords.map((record) => (
                                    <ServiceRecordCard
                                        key={record.id}
                                        clientId={client.id}
                                        record={record}
                                        isClientArchived={client.isArchived}
                                        isDental={isDental}
                                        verticalConfig={verticalConfig}
                                        serviceRecordLabel={
                                            labels.serviceRecord
                                        }
                                        defaultOccurredAtLocal={
                                            defaultOccurredAtLocal
                                        }
                                    />
                                ))}
                            </div>
                        )}
                    </section>

                    <aside
                        aria-labelledby="signed-intakes-heading"
                        className="flex flex-col gap-4"
                    >
                        <h2
                            id="signed-intakes-heading"
                            className="text-lg font-semibold tracking-tight text-[#10201E] dark:text-[#ECF3F2]"
                        >
                            Signed Intakes ({intakeSubmissions.length})
                        </h2>

                        {!client.isArchived &&
                            unlinkedSubmissions.length > 0 && (
                                <form
                                    onSubmit={handleAttachWalkIn}
                                    className="flex flex-col gap-2.5 rounded-2xl border border-[#DCE4E2] bg-white p-4 dark:border-[#233230] dark:bg-[#131C1B]"
                                >
                                    <label
                                        htmlFor="attach-walkin-select"
                                        className="flex items-center gap-1.5 text-xs font-semibold text-[#10201E] dark:text-[#ECF3F2]"
                                    >
                                        <Link2
                                            aria-hidden="true"
                                            className="size-3.5 text-[#0F766E] dark:text-teal-400"
                                        />
                                        <span>
                                            Attach Waiting Walk-In Intake
                                        </span>
                                    </label>

                                    <div className="flex flex-col gap-2">
                                        <select
                                            id="attach-walkin-select"
                                            value={selectedUnlinkedId}
                                            onChange={(event) =>
                                                setSelectedUnlinkedId(
                                                    event.target.value,
                                                )
                                            }
                                            className="min-h-11 w-full rounded-xl border border-[#C5D3D0] bg-white px-3 py-2 text-sm text-[#10201E] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]"
                                        >
                                            <option
                                                value=""
                                                className="bg-white text-[#10201E] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                                            >
                                                Select unlinked response…
                                            </option>
                                            {unlinkedSubmissions.map((item) => (
                                                <option
                                                    key={item.id}
                                                    value={item.id}
                                                    className="bg-white text-[#10201E] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                                                >
                                                    {item.suggestedClient
                                                        .displayName ||
                                                        item.signerName ||
                                                        'Walk-in'}
                                                    {item.suggestedClient.phone
                                                        ? ` (${item.suggestedClient.phone})`
                                                        : ''}
                                                </option>
                                            ))}
                                        </select>

                                        <button
                                            type="submit"
                                            disabled={
                                                linkingWalkIn ||
                                                selectedUnlinkedId === ''
                                            }
                                            className="inline-flex min-h-10 touch-manipulation items-center justify-center rounded-xl border border-[#0F766E] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F766E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 dark:border-teal-500 dark:bg-[#101817] dark:text-teal-300"
                                        >
                                            {linkingWalkIn
                                                ? 'Linking…'
                                                : `Link to ${client.displayName}`}
                                        </button>
                                    </div>
                                </form>
                            )}

                        {intakeSubmissions.length === 0 ? (
                            <div className="rounded-2xl border border-[#DCE4E2] bg-white px-5 py-8 text-center dark:border-[#233230] dark:bg-[#131C1B]">
                                <p className="text-sm font-medium text-[#10201E] dark:text-[#ECF3F2]">
                                    No linked intake forms
                                </p>
                                <p className="mt-1 text-xs text-[#4E6360] dark:text-[#97ACA8]">
                                    Responses linked to this{' '}
                                    {labels.client.toLowerCase()} appear here
                                    with their immutable consent snapshot.
                                </p>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-3.5">
                                {intakeSubmissions.map((submission) => (
                                    <article
                                        key={submission.id}
                                        className="flex flex-col gap-3 rounded-2xl border border-[#DCE4E2] bg-white p-4 dark:border-[#233230] dark:bg-[#131C1B]"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <h3 className="text-sm font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                                                        {submission.formName}
                                                    </h3>
                                                    {submission.versionNumber && (
                                                        <span className="rounded-md bg-[#F2F6F5] px-1.5 py-0.5 text-xs font-medium text-[#0F766E] tabular-nums dark:bg-[#1C2A28] dark:text-teal-300">
                                                            v
                                                            {
                                                                submission.versionNumber
                                                            }
                                                        </span>
                                                    )}
                                                </div>

                                                <p className="mt-0.5 text-xs text-[#4E6360] dark:text-[#97ACA8]">
                                                    Submitted{' '}
                                                    <FormattedTimestamp
                                                        iso={
                                                            submission.submittedAt
                                                        }
                                                        className="tabular-nums"
                                                    />
                                                </p>
                                            </div>

                                            <ShieldCheck
                                                aria-hidden="true"
                                                className="size-4 shrink-0 text-[#0F766E] dark:text-teal-400"
                                            />
                                        </div>

                                        {submission.signerName && (
                                            <p className="text-xs text-[#4E6360] dark:text-[#97ACA8]">
                                                Signed by{' '}
                                                <strong className="font-medium text-[#10201E] dark:text-[#ECF3F2]">
                                                    {submission.signerName}
                                                </strong>
                                                {submission.signerRelationship
                                                    ? ` (${submission.signerRelationship})`
                                                    : ''}
                                            </p>
                                        )}

                                        {submission.hasSignatureImage &&
                                        !failedSignatures[submission.id] ? (
                                            <div className="overflow-hidden rounded-xl border border-[#DCE4E2] bg-white p-2.5 dark:border-[#2D403D]">
                                                <img
                                                    src={showSignature.url(
                                                        submission.id,
                                                    )}
                                                    alt={`Signature of ${submission.signerName ?? client.displayName}`}
                                                    width={320}
                                                    height={96}
                                                    loading="lazy"
                                                    onError={() =>
                                                        setFailedSignatures(
                                                            (previous) => ({
                                                                ...previous,
                                                                [submission.id]: true,
                                                            }),
                                                        )
                                                    }
                                                    className="max-h-20 w-auto object-contain"
                                                />
                                            </div>
                                        ) : submission.hasSignatureRecord ? (
                                            <div className="inline-flex items-center gap-1.5 rounded-lg border border-[#0F766E]/25 bg-[#F2F6F5] px-2.5 py-1.5 text-xs font-medium text-[#0F766E] dark:border-teal-500/35 dark:bg-[#1C2A28] dark:text-teal-300">
                                                <FileCheck2
                                                    aria-hidden="true"
                                                    className="size-3.5"
                                                />
                                                <span>
                                                    Signed waiver on file
                                                </span>
                                            </div>
                                        ) : null}

                                        <button
                                            type="button"
                                            onClick={() =>
                                                setActiveSubmission(submission)
                                            }
                                            className="inline-flex min-h-10 w-full touch-manipulation items-center justify-center rounded-xl border border-[#C5D3D0] bg-white px-3.5 py-2 text-xs font-semibold text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#101817] dark:text-[#ECF3F2]"
                                        >
                                            View Snapshot & Signature
                                        </button>
                                    </article>
                                ))}
                            </div>
                        )}
                    </aside>
                </div>
            </div>

            <ClientFormDialog
                open={editOpen}
                onOpenChange={setEditOpen}
                client={client}
            />

            <IntakeSubmissionDrawer
                submission={activeSubmission}
                open={activeSubmission !== null}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setActiveSubmission(null);
                    }
                }}
                linkableClients={linkableClients}
            />

            <Dialog
                open={archiveConfirmOpen}
                onOpenChange={setArchiveConfirmOpen}
            >
                <DialogContent className="border-[#DCE4E2] bg-white sm:max-w-md dark:border-[#243331] dark:bg-[#131C1B]">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-semibold text-[#10201E] dark:text-[#ECF3F2]">
                            Archive {client.displayName}?
                        </DialogTitle>
                        <DialogDescription className="text-sm text-[#4E6360] dark:text-[#97ACA8]">
                            Past {labels.serviceRecords.toLowerCase()} and
                            signed intake forms stay available, and you can
                            restore this {labels.client.toLowerCase()} anytime.
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter className="gap-2 pt-2">
                        <button
                            type="button"
                            onClick={() => setArchiveConfirmOpen(false)}
                            disabled={isArchiving}
                            className="inline-flex min-h-11 touch-manipulation items-center justify-center rounded-xl border border-[#C5D3D0] bg-white px-4 py-2 text-sm font-medium text-[#10201E] hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:outline-none dark:border-[#2D403D] dark:bg-[#131C1B] dark:text-[#ECF3F2]"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={confirmArchive}
                            disabled={isArchiving}
                            className="inline-flex min-h-11 touch-manipulation items-center justify-center rounded-xl bg-[#B91C1C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#991B1B] focus-visible:ring-2 focus-visible:ring-[#B91C1C] focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-60"
                        >
                            {isArchiving
                                ? 'Archiving…'
                                : `Archive ${labels.client}`}
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </WorkspaceLayout>
    );
}
