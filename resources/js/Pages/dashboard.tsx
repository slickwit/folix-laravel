import { Head, Link, setLayoutProps } from '@inertiajs/react';
import {
    Check,
    ClipboardList,
    Copy,
    Plus,
    QrCode,
    Stethoscope,
    Users,
    Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { index as checkInsIndex } from '@/actions/App/Http/Controllers/Workspace/CheckInController';
import { index as clientsIndex } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { index as paymentsIndex } from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import { index as serviceRecordsIndex } from '@/actions/App/Http/Controllers/Workspace/ServiceRecordController';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/Components/ui/card';
import { ClientFormDialog } from '@/Components/workspace/client-form-dialog';
import { FollowUpQueueCard } from '@/Components/workspace/follow-up-queue-card';
import { FormattedTimestamp } from '@/Components/workspace/format-date';
import { formatMinorAmount } from '@/Components/workspace/format-money';
import { IntakeQrDialog } from '@/Components/workspace/intake-qr-dialog';
import { IntakeSubmissionDrawer } from '@/Components/workspace/intake-submission-drawer';
import { PaymentExportDialog } from '@/Components/workspace/payment-export-dialog';
import { PaymentFormDialog } from '@/Components/workspace/payment-form-dialog';
import { PaymentLedgerList } from '@/Components/workspace/payment-ledger-list';
import {
    ConfirmPaymentDialog,
    ReplacePaymentDialog,
    VoidPaymentDialog,
} from '@/Components/workspace/payment-lifecycle-dialogs';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { dashboard } from '@/routes';
import type {
    DashboardSummary,
    IntakeSubmissionItem,
    PaymentItem,
} from '@/types';

type DashboardProps = {
    hasOrganization: boolean;
    summary: DashboardSummary | null;
};

export default function Dashboard({
    hasOrganization,
    summary,
}: DashboardProps) {
    const { organization, labels } = useWorkspaceOrganization();
    const [copiedLink, setCopiedLink] = useState(false);
    const [qrOpen, setQrOpen] = useState(false);
    const [recordPaymentOpen, setRecordPaymentOpen] = useState(false);
    const [confirmingPayment, setConfirmingPayment] =
        useState<PaymentItem | null>(null);
    const [replacingPayment, setReplacingPayment] =
        useState<PaymentItem | null>(null);
    const [voidingPayment, setVoidingPayment] = useState<PaymentItem | null>(
        null,
    );
    const [activeSubmission, setActiveSubmission] =
        useState<IntakeSubmissionItem | null>(
            summary?.inspectedSubmission ?? null,
        );
    const [prefillSubmission, setPrefillSubmission] =
        useState<IntakeSubmissionItem | null>(null);
    const [createClientOpen, setCreateClientOpen] = useState(false);

    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Dashboard',
                    href: dashboard(),
                },
            ],
        });
    }, []);

    const replaceServiceRecords = useMemo(() => {
        if (!replacingPayment || !summary) {
            return [];
        }

        return (
            summary.allClientsForPayment.find(
                (client) => client.id === replacingPayment.clientId,
            )?.serviceRecords ?? []
        );
    }, [replacingPayment, summary]);

    const handleCopyIntakeLink = async () => {
        if (!summary?.publicIntakeUrl || !navigator.clipboard) {
            return;
        }

        await navigator.clipboard.writeText(summary.publicIntakeUrl);
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
    };

    if (!hasOrganization || !summary) {
        return (
            <>
                <Head title="Dashboard" />
                <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">
                    <Card>
                        <CardHeader>
                            <CardTitle>No active workspace</CardTitle>
                            <CardDescription>
                                Your account is not assigned to an organization
                                yet. Contact an administrator to get added.
                            </CardDescription>
                        </CardHeader>
                    </Card>
                </div>
            </>
        );
    }

    return (
        <>
            <Head title="Dashboard" />

            <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            Daily Desk Summary
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            {organization?.name ?? 'Workspace'} —{' '}
                            <span className="tabular-nums">
                                {summary.todayLabel}
                            </span>
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {summary.publicIntakeUrl && (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={handleCopyIntakeLink}
                                >
                                    {copiedLink ? (
                                        <Check aria-hidden="true" />
                                    ) : (
                                        <Copy aria-hidden="true" />
                                    )}
                                    <span>
                                        {copiedLink
                                            ? 'Copied Intake URL'
                                            : 'Copy Public Intake Link'}
                                    </span>
                                </Button>

                                {summary.publicIntakeQrSvg && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => setQrOpen(true)}
                                    >
                                        <QrCode aria-hidden="true" />
                                        <span>Show QR Code</span>
                                    </Button>
                                )}
                            </>
                        )}

                        <Button asChild variant="outline">
                            <Link href={clientsIndex()} prefetch>
                                <Users aria-hidden="true" />
                                <span>{labels.clients}</span>
                            </Link>
                        </Button>

                        <Button
                            type="button"
                            onClick={() => setRecordPaymentOpen(true)}
                        >
                            <Plus aria-hidden="true" />
                            <span>Record Payment</span>
                        </Button>
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <Card className="gap-3">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Today’s Check-Ins
                            </CardTitle>
                            <span className="flex size-9 items-center justify-center rounded-xl bg-status-info text-status-info-foreground">
                                <ClipboardList
                                    aria-hidden="true"
                                    className="size-4"
                                />
                            </span>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-2">
                            <div className="text-3xl font-semibold tracking-tight tabular-nums">
                                {summary.todaySubmissionsCount}
                            </div>
                            {summary.unlinkedIntakeCount > 0 ? (
                                <Link
                                    href={clientsIndex()}
                                    prefetch
                                    className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-foreground underline-offset-4 hover:underline"
                                >
                                    <Badge
                                        variant="warning"
                                        className="tabular-nums"
                                    >
                                        {summary.unlinkedIntakeCount} unlinked
                                    </Badge>
                                    <span>Review in {labels.clients}</span>
                                </Link>
                            ) : (
                                <p className="text-xs text-muted-foreground">
                                    All intake responses are linked
                                </p>
                            )}
                        </CardContent>
                    </Card>

                    <Card className="gap-3">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Today’s {labels.serviceRecords}
                            </CardTitle>
                            <span className="flex size-9 items-center justify-center rounded-xl bg-status-success text-status-success-foreground">
                                <Stethoscope
                                    aria-hidden="true"
                                    className="size-4"
                                />
                            </span>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-2">
                            <div className="text-3xl font-semibold tracking-tight tabular-nums">
                                {summary.todayServiceRecordsCount}
                            </div>
                            <Link
                                href={serviceRecordsIndex()}
                                prefetch
                                className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                            >
                                View all {labels.serviceRecords.toLowerCase()}
                            </Link>
                        </CardContent>
                    </Card>

                    <Card className="gap-3">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Confirmed Received Today
                            </CardTitle>
                            <span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                <Wallet aria-hidden="true" className="size-4" />
                            </span>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-3">
                            <div>
                                <div className="text-3xl font-semibold tracking-tight tabular-nums">
                                    {formatMinorAmount(
                                        summary.confirmedTotalMinor,
                                        summary.currency,
                                    )}
                                </div>
                                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                                    {summary.confirmedCount}{' '}
                                    {summary.confirmedCount === 1
                                        ? 'confirmed payment'
                                        : 'confirmed payments'}
                                </p>
                            </div>

                            <div className="space-y-1.5 border-t border-dashed pt-2.5 text-xs">
                                {summary.byMethod.map((item) => (
                                    <div
                                        key={item.key}
                                        className="flex items-center justify-between gap-2"
                                    >
                                        <span className="text-muted-foreground">
                                            {item.label}
                                        </span>
                                        <span className="font-medium tabular-nums">
                                            {formatMinorAmount(
                                                item.totalMinor,
                                                summary.currency,
                                            )}
                                        </span>
                                    </div>
                                ))}

                                {summary.pendingCount > 0 && (
                                    <div className="flex items-center justify-between gap-2 border-t border-dashed pt-1.5">
                                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                                            <Badge
                                                variant="warning"
                                                className="px-1.5 py-0 text-[11px]"
                                            >
                                                Pending
                                            </Badge>
                                            <span className="tabular-nums">
                                                ({summary.pendingCount})
                                            </span>
                                        </span>
                                        <span className="font-medium text-foreground tabular-nums">
                                            {formatMinorAmount(
                                                summary.pendingTotalMinor,
                                                summary.currency,
                                            )}
                                        </span>
                                    </div>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                </div>

                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1.35fr_1fr]">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between gap-3">
                            <div>
                                <CardTitle>Today’s Payment Ledger</CardTitle>
                                <CardDescription>
                                    Confirmed today, pending confirmation, or
                                    updated today
                                </CardDescription>
                            </div>
                            <div className="flex items-center gap-2">
                                <Button asChild variant="ghost" size="sm">
                                    <Link href={paymentsIndex()} prefetch>
                                        View all
                                    </Link>
                                </Button>
                                <PaymentExportDialog
                                    defaultDateLocal={summary.todayDateLocal}
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setRecordPaymentOpen(true)}
                                >
                                    <Plus aria-hidden="true" />
                                    <span>Add</span>
                                </Button>
                            </div>
                        </CardHeader>
                        <CardContent>
                            <PaymentLedgerList
                                payments={summary.todayPayments}
                                showClientLink
                                emptyMessage="No payments recorded or pending today."
                                onConfirm={setConfirmingPayment}
                                onReplace={setReplacingPayment}
                                onVoid={setVoidingPayment}
                            />
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between gap-3">
                            <div>
                                <CardTitle>Recent Check-Ins</CardTitle>
                                <CardDescription>
                                    Latest signed intake submissions
                                </CardDescription>
                            </div>
                            <Button asChild variant="ghost" size="sm">
                                <Link href={checkInsIndex()} prefetch>
                                    View all
                                </Link>
                            </Button>
                        </CardHeader>
                        <CardContent>
                            {summary.recentSubmissions.length === 0 ? (
                                <p className="py-6 text-center text-sm text-muted-foreground">
                                    No intake submissions yet.
                                </p>
                            ) : (
                                <ul className="divide-y divide-dashed divide-border/80">
                                    {summary.recentSubmissions.map(
                                        (submission) => (
                                            <li
                                                key={submission.id}
                                                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                                            >
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <p className="truncate text-sm font-medium text-foreground">
                                                            {submission
                                                                .suggestedClient
                                                                .displayName ||
                                                                submission.signerName ||
                                                                'Unnamed Respondent'}
                                                        </p>
                                                        <Badge
                                                            variant={
                                                                submission.linkedClient
                                                                    ? 'success'
                                                                    : 'warning'
                                                            }
                                                        >
                                                            {submission.linkedClient
                                                                ? 'Linked'
                                                                : 'Needs Link'}
                                                        </Badge>
                                                    </div>
                                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                                        <FormattedTimestamp
                                                            iso={
                                                                submission.submittedAt
                                                            }
                                                            className="tabular-nums"
                                                        />
                                                        {submission.linkedClient
                                                            ? ` — ${submission.linkedClient.displayName}`
                                                            : ''}
                                                    </p>
                                                </div>

                                                <Button
                                                    asChild
                                                    variant="outline"
                                                    size="sm"
                                                >
                                                    <Link
                                                        href={dashboard.url({
                                                            query: {
                                                                inspect:
                                                                    submission.id,
                                                            },
                                                        })}
                                                        preserveScroll
                                                        onClick={(event) => {
                                                            if (
                                                                !event.metaKey &&
                                                                !event.ctrlKey &&
                                                                !event.shiftKey &&
                                                                !event.altKey &&
                                                                event.button ===
                                                                    0
                                                            ) {
                                                                event.preventDefault();
                                                                setActiveSubmission(
                                                                    submission,
                                                                );
                                                            }
                                                        }}
                                                    >
                                                        Inspect
                                                    </Link>
                                                </Button>
                                            </li>
                                        ),
                                    )}
                                </ul>
                            )}
                        </CardContent>
                    </Card>
                </div>

                <FollowUpQueueCard
                    followUps={summary.followUps}
                    clientLabel={labels.client}
                />
            </div>

            <PaymentFormDialog
                open={recordPaymentOpen}
                onOpenChange={setRecordPaymentOpen}
                currency={summary.currency}
                defaultPaidAtLocal={summary.defaultPaidAtLocal}
                clients={summary.allClientsForPayment}
            />

            <ConfirmPaymentDialog
                payment={confirmingPayment}
                defaultPaidAtLocal={summary.defaultPaidAtLocal}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setConfirmingPayment(null);
                    }
                }}
            />

            <ReplacePaymentDialog
                payment={replacingPayment}
                serviceRecords={replaceServiceRecords}
                defaultPaidAtLocal={summary.defaultPaidAtLocal}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setReplacingPayment(null);
                    }
                }}
            />

            <VoidPaymentDialog
                payment={voidingPayment}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setVoidingPayment(null);
                    }
                }}
            />

            <IntakeSubmissionDrawer
                submission={activeSubmission}
                open={activeSubmission !== null}
                onOpenChange={(nextOpen) => {
                    if (!nextOpen) {
                        setActiveSubmission(null);
                    }
                }}
                linkableClients={summary.linkableClients}
                onCreateAndLink={(submission) => {
                    setPrefillSubmission(submission);
                    setCreateClientOpen(true);
                }}
            />

            <ClientFormDialog
                open={createClientOpen}
                onOpenChange={setCreateClientOpen}
                fromSubmission={prefillSubmission}
            />

            {summary.publicIntakeUrl && summary.publicIntakeQrSvg && (
                <IntakeQrDialog
                    open={qrOpen}
                    onOpenChange={setQrOpen}
                    url={summary.publicIntakeUrl}
                    qrSvg={summary.publicIntakeQrSvg}
                    formName={summary.publicIntakeFormName}
                />
            )}
        </>
    );
}
