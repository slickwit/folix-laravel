import { Head, Link, setLayoutProps } from '@inertiajs/react';
import {
    ArrowRight,
    CalendarClock,
    CalendarDays,
    CheckCircle2,
    Circle,
    ClipboardCheck,
    ClipboardList,
    Clock,
    Plus,
    QrCode,
    Sparkles,
    Stethoscope,
    Tags,
    TrendingDown,
    TrendingUp,
    Wallet,
    X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { index as appointmentsIndex } from '@/actions/App/Http/Controllers/Workspace/AppointmentController';
import { index as checkInsIndex } from '@/actions/App/Http/Controllers/Workspace/CheckInController';
import {
    index as clientsIndex,
    show as showClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { index as followUpsIndex } from '@/actions/App/Http/Controllers/Workspace/FollowUpController';
import { index as intakeFormsIndex } from '@/actions/App/Http/Controllers/Workspace/IntakeFormController';
import { index as paymentsIndex } from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import { index as serviceCatalogIndex } from '@/actions/App/Http/Controllers/Workspace/ServiceCatalogController';
import { index as serviceRecordsIndex } from '@/actions/App/Http/Controllers/Workspace/ServiceRecordController';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { FormattedTimestamp } from '@/components/workspace/format-date';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { IntakeQrDialog } from '@/components/workspace/intake-qr-dialog';
import { PaymentFormDialog } from '@/components/workspace/payment-form-dialog';
import { PaymentMethodMixCard } from '@/components/workspace/payment-method-mix-card';
import { RevenueTrendChart } from '@/components/workspace/revenue-trend-chart';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';
import { dashboard } from '@/routes';
import type { DashboardRange, DashboardSummary } from '@/types';

type DashboardProps = {
    hasOrganization: boolean;
    summary: DashboardSummary | null;
};

const RANGE_OPTIONS: Array<{ key: DashboardRange; label: string }> = [
    { key: '7d', label: 'Last 7 Days' },
    { key: '30d', label: 'Last 30 Days' },
    { key: 'month', label: 'This Month' },
];

function CountComparison({
    current,
    previous,
    comparisonLabel,
}: {
    current: number;
    previous: number;
    comparisonLabel: string;
}) {
    const diff = current - previous;

    if (previous === 0 && current === 0) {
        return (
            <span className="text-xs text-muted-foreground">
                No activity {comparisonLabel.replace(/^vs\.\s*/, 'in ')}
            </span>
        );
    }

    if (diff === 0) {
        return (
            <span className="text-xs text-muted-foreground tabular-nums">
                Same as prior ({previous})
            </span>
        );
    }

    const isUp = diff > 0;

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 text-xs font-medium tabular-nums',
                isUp
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-muted-foreground',
            )}
        >
            {isUp ? (
                <TrendingUp aria-hidden="true" className="size-3.5" />
            ) : (
                <TrendingDown aria-hidden="true" className="size-3.5" />
            )}
            <span>
                {isUp ? '+' : ''}
                {diff} {comparisonLabel}
            </span>
        </span>
    );
}

export default function Dashboard({
    hasOrganization,
    summary,
}: DashboardProps) {
    const { organization, labels, permissions } = useWorkspaceOrganization();
    const [qrOpen, setQrOpen] = useState(false);
    const [recordPaymentOpen, setRecordPaymentOpen] = useState(false);
    const [onboardingDismissed, setOnboardingDismissed] = useState(false);

    useEffect(() => {
        if (!organization?.id || typeof window === 'undefined') {
            return;
        }
        setOnboardingDismissed(
            window.localStorage.getItem(
                `folix.onboarding.dismissed.${organization.id}`,
            ) === '1',
        );
    }, [organization?.id]);

    const dismissOnboarding = () => {
        setOnboardingDismissed(true);
        if (organization?.id && typeof window !== 'undefined') {
            window.localStorage.setItem(
                `folix.onboarding.dismissed.${organization.id}`,
                '1',
            );
        }
    };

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

    if (!hasOrganization || !organization || !summary) {
        return (
            <>
                <Head title="Dashboard" />
                <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">
                    <Card className="border-dashed">
                        <CardHeader>
                            <CardTitle>No active workspace yet</CardTitle>
                            <CardDescription>
                                This account is not currently a member of any
                                organization. Ask an administrator to add you to
                                a workspace before viewing analytics.
                            </CardDescription>
                        </CardHeader>
                    </Card>
                </div>
            </>
        );
    }

    const { unlinkedCheckIns, dueFollowUps, pendingPayments } =
        summary.needsAttention;
    const followUpsLink = followUpsIndex.url({
        query: {
            tab: dueFollowUps.overdueCount > 0 ? 'overdue' : 'due_today',
        },
    });

    return (
        <>
            <Head title="Dashboard" />

            <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
                {/* Quick-Start Checklist Card */}
                {summary.showOnboarding && !onboardingDismissed && (
                    <Card className="border-primary/30 bg-primary/5">
                        <CardHeader className="flex flex-row items-start justify-between gap-4 pb-3">
                            <div className="flex items-start gap-2.5">
                                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                                    <Sparkles
                                        aria-hidden="true"
                                        className="size-4"
                                    />
                                </div>
                                <div>
                                    <CardTitle className="text-base">
                                        Get Started with Folix
                                    </CardTitle>
                                    <CardDescription>
                                        Set up your workspace in three quick
                                        steps to start checking in{' '}
                                        {labels.clients.toLowerCase()}.
                                    </CardDescription>
                                </div>
                            </div>
                            <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="size-8 shrink-0"
                                aria-label="Dismiss quick-start checklist"
                                onClick={dismissOnboarding}
                            >
                                <X aria-hidden="true" className="size-4" />
                            </Button>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-3">
                            <Link
                                href={serviceCatalogIndex()}
                                className="flex items-start gap-3 rounded-lg border bg-card p-3.5 transition-colors hover:border-primary/50"
                            >
                                {summary.onboarding?.hasCatalogItems ? (
                                    <CheckCircle2
                                        aria-hidden="true"
                                        className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                                    />
                                ) : (
                                    <Circle
                                        aria-hidden="true"
                                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                                    />
                                )}
                                <div className="min-w-0">
                                    <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                                        <Tags
                                            aria-hidden="true"
                                            className="size-3.5 text-muted-foreground"
                                        />
                                        <span>1. Service Catalog</span>
                                    </p>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                        Add your standard services, fees, and
                                        durations.
                                    </p>
                                </div>
                            </Link>

                            <Link
                                href={
                                    permissions.manageIntakeForms
                                        ? intakeFormsIndex()
                                        : checkInsIndex()
                                }
                                className="flex items-start gap-3 rounded-lg border bg-card p-3.5 transition-colors hover:border-primary/50"
                            >
                                {summary.onboarding?.hasPublishedForm ? (
                                    <CheckCircle2
                                        aria-hidden="true"
                                        className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                                    />
                                ) : (
                                    <Circle
                                        aria-hidden="true"
                                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                                    />
                                )}
                                <div className="min-w-0">
                                    <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                                        <ClipboardList
                                            aria-hidden="true"
                                            className="size-3.5 text-muted-foreground"
                                        />
                                        <span>
                                            2. Intake Form &amp; QR Code
                                        </span>
                                    </p>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                        Review or customize your digital
                                        check-in form and QR code.
                                    </p>
                                </div>
                            </Link>

                            <Link
                                href={
                                    permissions.manageAppointments
                                        ? appointmentsIndex()
                                        : clientsIndex()
                                }
                                className="flex items-start gap-3 rounded-lg border bg-card p-3.5 transition-colors hover:border-primary/50"
                            >
                                {summary.onboarding?.hasAppointmentOrClient ? (
                                    <CheckCircle2
                                        aria-hidden="true"
                                        className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                                    />
                                ) : (
                                    <Circle
                                        aria-hidden="true"
                                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                                    />
                                )}
                                <div className="min-w-0">
                                    <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                                        <CalendarDays
                                            aria-hidden="true"
                                            className="size-3.5 text-muted-foreground"
                                        />
                                        <span>
                                            3. First Appointment or{' '}
                                            {labels.client}
                                        </span>
                                    </p>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                        Book an appointment or add your first{' '}
                                        {labels.client.toLowerCase()}.
                                    </p>
                                </div>
                            </Link>
                        </CardContent>
                    </Card>
                )}

                {/* Header & Timeframe Selector */}
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                            {organization.name}
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Analytics overview · {summary.todayLabel} (
                            {summary.timezone})
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center rounded-full border border-border bg-card p-1">
                            {RANGE_OPTIONS.map((option) => {
                                const isActive = summary.range === option.key;

                                return (
                                    <Link
                                        key={option.key}
                                        href={dashboard.url({
                                            query: { range: option.key },
                                        })}
                                        preserveScroll
                                        className={cn(
                                            'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                                            isActive
                                                ? 'bg-primary text-primary-foreground shadow-xs'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {option.label}
                                    </Link>
                                );
                            })}
                        </div>

                        {summary.publicIntakeUrl &&
                            summary.publicIntakeQrSvg && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setQrOpen(true)}
                                >
                                    <QrCode aria-hidden="true" />
                                    <span>Show QR Code</span>
                                </Button>
                            )}

                        {permissions.createPayments && (
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => setRecordPaymentOpen(true)}
                            >
                                <Plus aria-hidden="true" />
                                <span>Record Payment</span>
                            </Button>
                        )}
                    </div>
                </div>

                {/* Top 4 Analytics KPI Cards */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    <Card className="gap-2 py-5">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 px-5 pb-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Confirmed Revenue
                            </CardTitle>
                            <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                                <Wallet aria-hidden="true" className="size-4" />
                            </span>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-1.5 px-5">
                            <div className="text-2xl font-semibold tracking-tight tabular-nums">
                                {formatMinorAmount(
                                    summary.confirmedTotalMinor,
                                    summary.currency,
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
                                <span>
                                    {summary.confirmedCount}{' '}
                                    {summary.confirmedCount === 1
                                        ? 'payment'
                                        : 'payments'}
                                </span>
                                {summary.revenueDeltaPercent !== null && (
                                    <span
                                        className={cn(
                                            'inline-flex items-center gap-0.5 font-medium',
                                            summary.revenueDeltaPercent >= 0
                                                ? 'text-emerald-600 dark:text-emerald-400'
                                                : 'text-red-600 dark:text-red-400',
                                        )}
                                    >
                                        {summary.revenueDeltaPercent >= 0 ? (
                                            <TrendingUp
                                                aria-hidden="true"
                                                className="size-3"
                                            />
                                        ) : (
                                            <TrendingDown
                                                aria-hidden="true"
                                                className="size-3"
                                            />
                                        )}
                                        {summary.revenueDeltaPercent >= 0
                                            ? '+'
                                            : ''}
                                        {summary.revenueDeltaPercent.toFixed(1)}
                                        % {summary.comparisonLabel}
                                    </span>
                                )}
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="gap-2 py-5">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 px-5 pb-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Pending Receivables
                            </CardTitle>
                            <span className="flex size-8 items-center justify-center rounded-lg bg-status-warning text-status-warning-foreground">
                                <Clock aria-hidden="true" className="size-4" />
                            </span>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-1.5 px-5">
                            <div className="text-2xl font-semibold tracking-tight tabular-nums">
                                {formatMinorAmount(
                                    summary.pendingTotalMinor,
                                    summary.currency,
                                )}
                            </div>
                            <Link
                                href={paymentsIndex.url({
                                    query: { status: 'pending' },
                                })}
                                prefetch
                                className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline tabular-nums"
                            >
                                <span>
                                    {summary.pendingCount}{' '}
                                    {summary.pendingCount === 1
                                        ? 'pending payment'
                                        : 'pending payments'}
                                </span>
                                <ArrowRight
                                    aria-hidden="true"
                                    className="size-3"
                                />
                            </Link>
                        </CardContent>
                    </Card>

                    <Card className="gap-2 py-5">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 px-5 pb-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                {labels.serviceRecords}
                            </CardTitle>
                            <span className="flex size-8 items-center justify-center rounded-lg bg-status-success text-status-success-foreground">
                                <Stethoscope
                                    aria-hidden="true"
                                    className="size-4"
                                />
                            </span>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-1.5 px-5">
                            <div className="text-2xl font-semibold tracking-tight tabular-nums">
                                {summary.serviceRecordsCount}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <CountComparison
                                    current={summary.serviceRecordsCount}
                                    previous={
                                        summary.previousServiceRecordsCount
                                    }
                                    comparisonLabel={summary.comparisonLabel}
                                />
                                <Link
                                    href={serviceRecordsIndex()}
                                    prefetch
                                    className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                                >
                                    View all
                                </Link>
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="gap-2 py-5">
                        <CardHeader className="flex flex-row items-center justify-between space-y-0 px-5 pb-0">
                            <CardTitle className="text-sm font-medium text-muted-foreground">
                                Intake Queue
                            </CardTitle>
                            <span className="flex size-8 items-center justify-center rounded-lg bg-status-info text-status-info-foreground">
                                <ClipboardList
                                    aria-hidden="true"
                                    className="size-4"
                                />
                            </span>
                        </CardHeader>
                        <CardContent className="flex flex-col gap-1.5 px-5">
                            <div className="flex items-center gap-2">
                                <span className="text-2xl font-semibold tracking-tight tabular-nums">
                                    {summary.submissionsCount}
                                </span>
                                {summary.unlinkedIntakeCount > 0 && (
                                    <Badge
                                        variant="warning"
                                        className="tabular-nums"
                                    >
                                        {summary.unlinkedIntakeCount} Needs Link
                                    </Badge>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <CountComparison
                                    current={summary.submissionsCount}
                                    previous={summary.previousSubmissionsCount}
                                    comparisonLabel={summary.comparisonLabel}
                                />
                                <Link
                                    href={checkInsIndex()}
                                    prefetch
                                    className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                                >
                                    View all
                                </Link>
                            </div>
                        </CardContent>
                    </Card>
                </div>

                {/* Charts Row */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.65fr_1fr]">
                    <RevenueTrendChart
                        data={summary.trend}
                        currency={summary.currency}
                        rangeLabel={summary.rangeLabel}
                        serviceRecordsLabel={labels.serviceRecords}
                    />

                    <PaymentMethodMixCard
                        methods={summary.byMethod}
                        currency={summary.currency}
                        confirmedTotalMinor={summary.confirmedTotalMinor}
                        rangeLabel={summary.rangeLabel}
                    />
                </div>

                {/* Compact Needs Attention Strip */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    {/* 1. Unlinked Intake Forms */}
                    <Card className="flex flex-col justify-between">
                        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                            <div className="flex items-center gap-2">
                                <ClipboardCheck
                                    aria-hidden="true"
                                    className="size-4 text-muted-foreground"
                                />
                                <CardTitle className="text-sm font-semibold">
                                    Unlinked Intake Forms
                                </CardTitle>
                            </div>
                            <Badge
                                variant={
                                    unlinkedCheckIns.count > 0
                                        ? 'warning'
                                        : 'outline'
                                }
                                className="tabular-nums"
                            >
                                {unlinkedCheckIns.count}
                            </Badge>
                        </CardHeader>
                        <CardContent className="flex flex-1 flex-col justify-between gap-3 pt-0">
                            {unlinkedCheckIns.items.length === 0 ? (
                                <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                                    All intake submissions are linked to{' '}
                                    {labels.clients.toLowerCase()}.
                                </p>
                            ) : (
                                <ul className="divide-y divide-dashed divide-border/80">
                                    {unlinkedCheckIns.items.map((item) => (
                                        <li
                                            key={item.id}
                                            className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                                        >
                                            <div className="min-w-0">
                                                <Link
                                                    href={checkInsIndex.url({
                                                        query: {
                                                            inspect: item.id,
                                                        },
                                                    })}
                                                    prefetch
                                                    className="block truncate text-sm font-medium text-foreground underline-offset-4 hover:underline"
                                                >
                                                    {item.displayName}
                                                </Link>
                                                <p className="truncate text-xs text-muted-foreground tabular-nums">
                                                    <FormattedTimestamp
                                                        iso={item.submittedAt}
                                                    />
                                                </p>
                                            </div>
                                            {item.phone && (
                                                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                                    {item.phone}
                                                </span>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}

                            <Link
                                href={checkInsIndex.url({
                                    query: { status: 'unlinked' },
                                })}
                                prefetch
                                className="inline-flex items-center gap-1 border-t border-dashed pt-3 text-xs font-medium text-primary underline-offset-4 hover:underline"
                            >
                                <span>Review in Intake Queue</span>
                                <ArrowRight
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                            </Link>
                        </CardContent>
                    </Card>

                    {/* 2. Due & Overdue Follow-Ups */}
                    <Card className="flex flex-col justify-between">
                        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                            <div className="flex items-center gap-2">
                                <CalendarClock
                                    aria-hidden="true"
                                    className="size-4 text-muted-foreground"
                                />
                                <CardTitle className="text-sm font-semibold">
                                    Due &amp; Overdue Follow-Ups
                                </CardTitle>
                            </div>
                            <Badge
                                variant={
                                    dueFollowUps.overdueCount > 0
                                        ? 'danger'
                                        : dueFollowUps.count > 0
                                          ? 'warning'
                                          : 'outline'
                                }
                                className="tabular-nums"
                            >
                                {dueFollowUps.count}
                            </Badge>
                        </CardHeader>
                        <CardContent className="flex flex-1 flex-col justify-between gap-3 pt-0">
                            {dueFollowUps.items.length === 0 ? (
                                <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                                    No overdue or due-today follow-ups.
                                </p>
                            ) : (
                                <ul className="divide-y divide-dashed divide-border/80">
                                    {dueFollowUps.items.map((item) => (
                                        <li
                                            key={item.id}
                                            className="flex items-start justify-between gap-2 py-2 first:pt-0 last:pb-0"
                                        >
                                            <div className="min-w-0">
                                                <Link
                                                    href={showClient.url(
                                                        item.clientId,
                                                    )}
                                                    prefetch
                                                    className="block truncate text-sm font-medium text-foreground underline-offset-4 hover:underline"
                                                >
                                                    {item.clientName}
                                                </Link>
                                                <p className="truncate text-xs text-muted-foreground">
                                                    {item.followUpNote ??
                                                        item.title}
                                                </p>
                                            </div>
                                            <Badge
                                                variant={
                                                    item.bucket === 'overdue'
                                                        ? 'danger'
                                                        : 'warning'
                                                }
                                                className="shrink-0 tabular-nums"
                                            >
                                                {item.bucket === 'overdue'
                                                    ? 'Overdue'
                                                    : 'Today'}
                                            </Badge>
                                        </li>
                                    ))}
                                </ul>
                            )}

                            <Link
                                href={followUpsLink}
                                prefetch
                                className="inline-flex items-center gap-1 border-t border-dashed pt-3 text-xs font-medium text-primary underline-offset-4 hover:underline"
                            >
                                <span>Open Follow-Ups</span>
                                <ArrowRight
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                            </Link>
                        </CardContent>
                    </Card>

                    {/* 3. Pending Payments */}
                    <Card className="flex flex-col justify-between">
                        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
                            <div className="flex items-center gap-2">
                                <Wallet
                                    aria-hidden="true"
                                    className="size-4 text-muted-foreground"
                                />
                                <CardTitle className="text-sm font-semibold">
                                    Pending Payments
                                </CardTitle>
                            </div>
                            <Badge
                                variant={
                                    pendingPayments.count > 0
                                        ? 'warning'
                                        : 'outline'
                                }
                                className="tabular-nums"
                            >
                                {pendingPayments.count}
                            </Badge>
                        </CardHeader>
                        <CardContent className="flex flex-1 flex-col justify-between gap-3 pt-0">
                            {pendingPayments.items.length === 0 ? (
                                <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                                    No payments awaiting confirmation.
                                </p>
                            ) : (
                                <ul className="divide-y divide-dashed divide-border/80">
                                    {pendingPayments.items.map((item) => (
                                        <li
                                            key={item.id}
                                            className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                                        >
                                            <div className="min-w-0">
                                                <Link
                                                    href={showClient.url(
                                                        item.clientId,
                                                    )}
                                                    prefetch
                                                    className="block truncate text-sm font-medium text-foreground underline-offset-4 hover:underline"
                                                >
                                                    {item.clientName}
                                                </Link>
                                                <p className="truncate text-xs text-muted-foreground">
                                                    {item.methodLabel}
                                                    {item.payerName
                                                        ? ` · ${item.payerName}`
                                                        : ''}
                                                </p>
                                            </div>
                                            <span className="shrink-0 text-sm font-semibold text-foreground tabular-nums">
                                                {formatMinorAmount(
                                                    item.amountMinor,
                                                    item.currency,
                                                )}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}

                            <Link
                                href={paymentsIndex.url({
                                    query: { status: 'pending' },
                                })}
                                prefetch
                                className="inline-flex items-center gap-1 border-t border-dashed pt-3 text-xs font-medium text-primary underline-offset-4 hover:underline"
                            >
                                <span>Open Payment Ledger</span>
                                <ArrowRight
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                            </Link>
                        </CardContent>
                    </Card>
                </div>
            </div>

            <PaymentFormDialog
                open={recordPaymentOpen}
                onOpenChange={setRecordPaymentOpen}
                currency={summary.currency}
                defaultPaidAtLocal={summary.defaultPaidAtLocal}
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
