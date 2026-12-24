import { Head, router } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { IntakeSubmissionItem, WorkspaceLabels } from '@/types';

type PrintIntakeSubmissionProps = {
    organization: {
        name: string;
        slogan?: string | null;
        contactEmail?: string | null;
        displaySettings?: {
            show_slogan_on_prints: boolean;
        };
        logoUrl?: string | null;
        address: string | null;
        phone: string | null;
        labels: WorkspaceLabels;
    };
    client: {
        id: string;
        displayName: string;
        phone: string | null;
        email: string | null;
    } | null;
    submission: IntakeSubmissionItem & {
        submittedAtFormatted: string;
        consentedAtFormatted: string | null;
        timezone: string;
        signatureUrl: string | null;
    };
    backUrl: string;
};

export default function PrintIntakeSubmission({
    organization,
    client,
    submission,
    backUrl,
}: PrintIntakeSubmissionProps) {
    const respondentName =
        client?.displayName ||
        submission.suggestedClient.displayName ||
        submission.signerName ||
        organization.labels.client;

    return (
        <>
            <Head title={`${submission.formName} — ${respondentName}`} />

            <div className="min-h-screen bg-slate-100 px-4 py-6 text-slate-900 print:min-h-0 print:bg-white print:p-0">
                <div className="mx-auto mb-4 flex max-w-3xl items-center justify-between gap-3 print:hidden">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                            if (window.history.length > 1) {
                                window.history.back();

                                return;
                            }

                            router.visit(backUrl);
                        }}
                        className="border-slate-300 bg-white text-slate-900 hover:bg-slate-50 hover:text-slate-900"
                    >
                        <ArrowLeft aria-hidden="true" />
                        <span>Back</span>
                    </Button>

                    <Button
                        type="button"
                        size="sm"
                        onClick={() => window.print()}
                    >
                        <Printer aria-hidden="true" />
                        <span>Print / Save as PDF</span>
                    </Button>
                </div>

                <article className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xs sm:p-10 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
                    <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-start">
                        <div className="flex items-center gap-3">
                            {organization.logoUrl && (
                                <img
                                    src={organization.logoUrl}
                                    alt={`${organization.name} logo`}
                                    className="h-12 max-w-36 shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-1"
                                />
                            )}
                            <div>
                                <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                                    {organization.labels.organization}
                                </p>
                                <h1 className="mt-1 text-xl font-bold text-slate-900">
                                    {organization.name}
                                </h1>
                                {organization.slogan &&
                                    (organization.displaySettings
                                        ?.show_slogan_on_prints ??
                                        true) && (
                                        <p className="mt-0.5 text-xs text-slate-600 italic">
                                            {organization.slogan}
                                        </p>
                                    )}
                                {(organization.address ||
                                    organization.phone ||
                                    organization.contactEmail) && (
                                    <p className="mt-1 text-xs text-slate-600">
                                        {[
                                            organization.address,
                                            organization.phone,
                                            organization.contactEmail,
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="text-left sm:text-right">
                            <p className="text-sm font-semibold text-slate-900">
                                {submission.formName}
                                {submission.versionNumber
                                    ? ` (v${submission.versionNumber})`
                                    : ''}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                                Submitted {submission.submittedAtFormatted} (
                                {submission.timezone})
                            </p>
                        </div>
                    </header>

                    <section className="mt-5 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-3">
                        <div>
                            <p className="text-xs text-slate-500">
                                {organization.labels.client}
                            </p>
                            <p className="font-semibold text-slate-900">
                                {respondentName}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Phone</p>
                            <p className="font-medium text-slate-900 tabular-nums">
                                {client?.phone ||
                                    submission.suggestedClient.phone ||
                                    '—'}
                            </p>
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Email</p>
                            <p className="font-medium text-slate-900">
                                {client?.email ||
                                    submission.suggestedClient.email ||
                                    '—'}
                            </p>
                        </div>
                    </section>

                    <div className="mt-6 space-y-5">
                        {submission.sections.map((section) => (
                            <section
                                key={section.key}
                                className="rounded-lg border border-slate-200 p-4"
                            >
                                <h2 className="mb-3 border-b border-slate-100 pb-2 text-xs font-semibold tracking-wider text-slate-700 uppercase">
                                    {section.title}
                                </h2>

                                <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                                    {section.items.map((item) => (
                                        <div
                                            key={item.key}
                                            className="flex flex-col gap-0.5"
                                        >
                                            <dt className="text-xs text-slate-500">
                                                {item.label}
                                            </dt>
                                            <dd className="text-sm font-medium break-words text-slate-900">
                                                {item.displayValue}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            </section>
                        ))}
                    </div>

                    {(submission.consentSnapshot ||
                        submission.hasSignatureRecord) && (
                        <section className="mt-6 break-inside-avoid rounded-lg border border-slate-300 bg-slate-50/50 p-5">
                            <h2 className="text-sm font-semibold text-slate-900">
                                {submission.consentSnapshot?.title ||
                                    'Consent & Authorization'}
                            </h2>

                            {submission.consentSnapshot && (
                                <p className="mt-2 text-xs leading-relaxed whitespace-pre-line text-slate-700">
                                    {submission.consentSnapshot.text}
                                </p>
                            )}

                            <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2">
                                <div className="space-y-1 text-xs text-slate-700">
                                    <p>
                                        <span className="text-slate-500">
                                            Signed by:{' '}
                                        </span>
                                        <strong className="font-semibold text-slate-900">
                                            {submission.signerName ||
                                                respondentName}
                                        </strong>
                                        {submission.signerRelationship
                                            ? ` (${submission.signerRelationship})`
                                            : ''}
                                    </p>
                                    <p className="tabular-nums">
                                        <span className="text-slate-500">
                                            Consented:{' '}
                                        </span>
                                        {submission.consentedAtFormatted ??
                                            submission.submittedAtFormatted}
                                    </p>
                                </div>

                                {submission.signatureUrl ? (
                                    <div className="flex flex-col items-start sm:items-end">
                                        <div className="rounded-md border border-slate-200 bg-white p-2">
                                            <img
                                                src={submission.signatureUrl}
                                                alt={`Signature of ${submission.signerName ?? respondentName}`}
                                                className="max-h-20 w-auto object-contain"
                                            />
                                        </div>
                                        <span className="mt-1 text-[11px] text-slate-500">
                                            Digital signature on file
                                        </span>
                                    </div>
                                ) : submission.hasSignatureRecord ? (
                                    <p className="text-xs font-medium text-slate-700 sm:text-right">
                                        Signed waiver recorded on file
                                    </p>
                                ) : null}
                            </div>
                        </section>
                    )}

                    <footer className="mt-6 border-t border-slate-200 pt-3 text-center text-[11px] text-slate-500">
                        Immutable signed intake snapshot · Record ID{' '}
                        <span className="font-mono">{submission.id}</span>
                    </footer>
                </article>
            </div>
        </>
    );
}
