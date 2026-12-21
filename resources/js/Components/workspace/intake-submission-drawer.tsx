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
import { useEffect, useMemo, useState } from 'react';
import { show as showClient } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { update as linkSubmissionClient } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionClientLinkController';
import { show as printIntakeSubmission } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionPrintController';
import { show as showSignature } from '@/actions/App/Http/Controllers/Workspace/IntakeSubmissionSignatureController';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { FormattedTimestamp } from '@/Components/workspace/format-date';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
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

                            {linkableClients.length > 8 && (
                                <Input
                                    type="search"
                                    aria-label={`Filter ${labels.clients}`}
                                    autoComplete="off"
                                    placeholder={`Filter ${labels.clients.toLowerCase()} by name or phone…`}
                                    value={clientFilter}
                                    onChange={(event) =>
                                        setClientFilter(event.target.value)
                                    }
                                    className="h-9"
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
                                    className="flex h-10 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                >
                                    <option value="">
                                        Select {labels.client.toLowerCase()}…
                                    </option>
                                    {filteredClients.map((client) => (
                                        <option
                                            key={client.id}
                                            value={client.id}
                                        >
                                            {client.displayName}
                                            {client.phone
                                                ? ` (${client.phone})`
                                                : ''}
                                        </option>
                                    ))}
                                </select>

                                <Button
                                    type="submit"
                                    variant="outline"
                                    className="h-10 shrink-0"
                                    disabled={
                                        processing ||
                                        data.client_id === '' ||
                                        data.client_id ===
                                            (submission.linkedClient?.id ?? '')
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
