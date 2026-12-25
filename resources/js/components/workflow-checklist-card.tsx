import { Link } from '@inertiajs/react';
import {
    CalendarDays,
    CheckCircle2,
    Circle,
    Compass,
    HelpCircle,
    QrCode,
    Stethoscope,
    UserPlus,
    Wallet,
    X,
} from 'lucide-react';
import { useEffect } from 'react';
import { index as appointmentsIndex } from '@/actions/App/Http/Controllers/Workspace/AppointmentController';
import { index as checkInsIndex } from '@/actions/App/Http/Controllers/Workspace/CheckInController';
import { index as clientsIndex } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { index as intakeFormsIndex } from '@/actions/App/Http/Controllers/Workspace/IntakeFormController';
import { index as paymentsIndex } from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import { index as serviceRecordsIndex } from '@/actions/App/Http/Controllers/Workspace/ServiceRecordController';
import { index as workflowsIndex } from '@/actions/App/Http/Controllers/Workspace/WorkflowController';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';
import type { OnboardingChecklist } from '@/types';

type WorkflowChecklistCardProps = {
    checklist: OnboardingChecklist;
    publicIntakeUrl: string | null;
    publicIntakeQrSvg: string | null;
    onOpenIntakeQr: () => void;
};

export function WorkflowChecklistCard({
    checklist,
    publicIntakeUrl,
    publicIntakeQrSvg,
    onOpenIntakeQr,
}: WorkflowChecklistCardProps) {
    const { labels, permissions } = useWorkspaceOrganization();
    const checklistDismissed = useWorkflowTourStore(
        (state) => state.checklistDismissed,
    );
    const intakeQrOpened = useWorkflowTourStore(
        (state) => state.intakeQrOpened,
    );
    const startTour = useWorkflowTourStore((state) => state.startTour);
    const dismissChecklist = useWorkflowTourStore(
        (state) => state.dismissChecklist,
    );
    const markIntakeQrOpened = useWorkflowTourStore(
        (state) => state.markIntakeQrOpened,
    );
    const setChecklistCompleted = useWorkflowTourStore(
        (state) => state.setChecklistCompleted,
    );

    const step1Done = checklist.has_intake_submission || intakeQrOpened;
    const steps = [
        {
            key: 'intake',
            number: 1,
            title: 'Share Intake QR / Link',
            description:
                'Display your QR code or link so walk-ins sign their intake & consent form.',
            hint: `To complete this step, click "Show QR" here to open your desk QR code, or wait until your first real ${labels.client.toLowerCase()} submits the public intake form.`,
            done: step1Done,
            icon: QrCode,
            href:
                publicIntakeUrl !== null || !permissions.manageIntakeForms
                    ? checkInsIndex.url()
                    : intakeFormsIndex.url(),
            canOpenQr: Boolean(publicIntakeUrl && publicIntakeQrSvg),
            allowed: permissions.manageClients || permissions.manageIntakeForms,
        },
        {
            key: 'client',
            number: 2,
            title: `Add or Link First ${labels.client}`,
            description: `Create a ${labels.client.toLowerCase()} profile or match a submission from Intake Queue.`,
            hint: `Save your first real ${labels.client.toLowerCase()} in ${labels.clients} (or import via CSV), or link a submitted form from Intake Queue. Guided walkthrough sample rows do not count.`,
            done: checklist.has_client,
            icon: UserPlus,
            href: clientsIndex.url(),
            canOpenQr: false,
            allowed: permissions.manageClients,
        },
        {
            key: 'appointment',
            number: 3,
            title: 'Book or Check In First Appointment',
            description:
                'Schedule an upcoming booking or check in an arriving walk-in.',
            hint: 'Create your first real appointment or walk-in entry on the Appointments page. Sample tour rows are temporary and do not mark this step done.',
            done: checklist.has_appointment,
            icon: CalendarDays,
            href: appointmentsIndex.url(),
            canOpenQr: false,
            allowed: permissions.manageAppointments,
        },
        {
            key: 'service_record',
            number: 4,
            title: `Log First ${labels.serviceRecord}`,
            description: `Record a completed ${labels.serviceRecord.toLowerCase()}, billed amount, and follow-up.`,
            hint: `Open a real ${labels.client.toLowerCase()} profile and click "+ Log ${labels.serviceRecord}" to save your first visit record (or use "Log Service" from an appointment).`,
            done: checklist.has_service_record,
            icon: Stethoscope,
            href: permissions.manageClients
                ? clientsIndex.url()
                : serviceRecordsIndex.url(),
            canOpenQr: false,
            allowed: permissions.manageServiceRecords,
        },
        {
            key: 'payment',
            number: 5,
            title: 'Record First Payment',
            description:
                'Log a Cash, GCash, or third-party payment into your ledger.',
            hint: `Record at least one real payment (Pending or Confirmed) from a ${labels.client.toLowerCase()} profile or the Payment Ledger to complete your first-client setup.`,
            done: checklist.has_payment,
            icon: Wallet,
            href: paymentsIndex.url(),
            canOpenQr: false,
            allowed: permissions.managePayments,
        },
    ];

    const completedCount = steps.filter((step) => step.done).length;
    const totalCount = steps.length;
    const allCompleted = completedCount === totalCount;
    const progressPercent = Math.round((completedCount / totalCount) * 100);

    useEffect(() => {
        setChecklistCompleted(allCompleted);
    }, [allCompleted, setChecklistCompleted]);

    if (allCompleted || checklistDismissed) {
        return null;
    }

    return (
        <Card className="border-primary/30 bg-primary/5 py-4">
            <CardHeader className="flex flex-col gap-3 px-5 pb-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base">
                            First {labels.client} Workflow
                        </CardTitle>
                        <Badge variant="outline" className="tabular-nums">
                            {completedCount} of {totalCount} completed
                        </Badge>
                    </div>
                    <CardDescription>
                        Follow these five steps to walk a{' '}
                        {labels.client.toLowerCase()} from arrival to payment —
                        or take a quick spotlight tour.
                    </CardDescription>
                    <div className="mt-2 flex items-center gap-3">
                        <Progress
                            value={progressPercent}
                            aria-label={`First ${labels.client.toLowerCase()} workflow progress: ${completedCount} of ${totalCount} completed`}
                            className="flex-1"
                        />
                        <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                            {progressPercent}%
                        </span>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    <Button
                        type="button"
                        size="sm"
                        onClick={() => startTour('receive-client')}
                    >
                        <Compass aria-hidden="true" />
                        <span>Start Walkthrough</span>
                    </Button>

                    <Button asChild variant="outline" size="sm">
                        <Link href={workflowsIndex()}>All Workflows</Link>
                    </Button>

                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={dismissChecklist}
                        aria-label="Dismiss setup checklist"
                    >
                        <X aria-hidden="true" />
                        <span>Dismiss</span>
                    </Button>
                </div>
            </CardHeader>

            <CardContent className="grid grid-cols-1 gap-2.5 px-5 pt-1 md:grid-cols-5">
                {steps.map((step) => {
                    const StepIcon = step.icon;

                    if (step.canOpenQr) {
                        return (
                            <div
                                key={step.key}
                                className={cn(
                                    'flex flex-col justify-between gap-2.5 rounded-lg border bg-card p-3 transition-colors',
                                    step.done
                                        ? 'border-emerald-500/30 bg-emerald-500/5'
                                        : 'hover:border-primary/50',
                                )}
                            >
                                <div className="flex items-start gap-2.5">
                                    {step.done ? (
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
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-start justify-between gap-1.5">
                                            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                                                <StepIcon
                                                    aria-hidden="true"
                                                    className="size-3.5 shrink-0 text-muted-foreground"
                                                />
                                                <span>
                                                    {step.number}. {step.title}
                                                </span>
                                            </p>
                                            <Popover>
                                                <PopoverTrigger asChild>
                                                    <button
                                                        type="button"
                                                        aria-label={`How to complete: ${step.title}`}
                                                        onClick={(event) => {
                                                            event.stopPropagation();
                                                        }}
                                                        className="-m-1 shrink-0 cursor-pointer rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                                                    >
                                                        <HelpCircle
                                                            aria-hidden="true"
                                                            className="size-3.5"
                                                        />
                                                    </button>
                                                </PopoverTrigger>
                                                <PopoverContent
                                                    align="end"
                                                    collisionPadding={12}
                                                    onClick={(event) => {
                                                        event.preventDefault();
                                                        event.stopPropagation();
                                                    }}
                                                    className="w-72 max-w-[calc(100vw-2rem)] space-y-1.5 p-3.5 text-xs"
                                                >
                                                    <p className="font-semibold text-foreground">
                                                        How to complete step{' '}
                                                        {step.number}
                                                    </p>
                                                    <p className="leading-relaxed text-muted-foreground">
                                                        {step.hint}
                                                    </p>
                                                </PopoverContent>
                                            </Popover>
                                        </div>
                                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                            {step.description}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 pl-6">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 px-2.5 text-xs"
                                        onClick={() => {
                                            markIntakeQrOpened();
                                            onOpenIntakeQr();
                                        }}
                                    >
                                        Show QR
                                    </Button>
                                    <Link
                                        href={step.href}
                                        className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                                    >
                                        Intake Queue
                                    </Link>
                                </div>
                            </div>
                        );
                    }

                    const hintPopover = (
                        <Popover>
                            <PopoverTrigger asChild>
                                <button
                                    type="button"
                                    aria-label={`How to complete: ${step.title}`}
                                    title="Click for hint"
                                    className="cursor-pointer rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                                >
                                    <HelpCircle
                                        aria-hidden="true"
                                        className="size-3.5"
                                    />
                                </button>
                            </PopoverTrigger>
                            <PopoverContent
                                align="end"
                                collisionPadding={12}
                                className="w-72 max-w-[calc(100vw-2rem)] space-y-1.5 p-3.5 text-xs"
                            >
                                <p className="font-semibold text-foreground">
                                    How to complete step {step.number}
                                </p>
                                <p className="leading-relaxed text-muted-foreground">
                                    {step.hint}
                                </p>
                            </PopoverContent>
                        </Popover>
                    );

                    const inner = (
                        <div className="flex items-start gap-2.5 pr-6">
                            {step.done ? (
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
                            <div className="min-w-0 flex-1">
                                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                                    <StepIcon
                                        aria-hidden="true"
                                        className="size-3.5 shrink-0 text-muted-foreground"
                                    />
                                    <span>
                                        {step.number}. {step.title}
                                    </span>
                                </p>
                                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                    {step.description}
                                </p>
                            </div>
                        </div>
                    );

                    if (!step.allowed) {
                        return (
                            <div
                                key={step.key}
                                className="relative flex flex-col justify-between rounded-lg border bg-card/60 p-3 opacity-75"
                            >
                                {inner}
                                <div className="absolute top-2.5 right-2.5">
                                    {hintPopover}
                                </div>
                            </div>
                        );
                    }

                    return (
                        <div
                            key={step.key}
                            className={cn(
                                'relative flex flex-col justify-between rounded-lg border bg-card transition-colors',
                                step.done
                                    ? 'border-emerald-500/30 bg-emerald-500/5'
                                    : 'hover:border-primary/50',
                            )}
                        >
                            <Link
                                href={step.href}
                                className="flex flex-1 flex-col justify-between p-3"
                            >
                                {inner}
                            </Link>
                            <div className="absolute top-2.5 right-2.5">
                                {hintPopover}
                            </div>
                        </div>
                    );
                })}
            </CardContent>
        </Card>
    );
}
