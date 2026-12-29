import { Head, setLayoutProps } from '@inertiajs/react';
import {
    Bell,
    CheckCircle2,
    Clock,
    Compass,
    Globe,
    Layers,
    Package,
    Play,
    QrCode,
    RotateCcw,
    Settings2,
    ShoppingBag,
    Tags,
    UserCheck,
    Wallet,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { index as workflowsIndex } from '@/actions/App/Http/Controllers/Workspace/WorkflowController';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import {
    getVisibleWorkflowTours,
    type WorkflowCategory,
    type WorkflowTourDefinition,
} from '@/lib/workflow-tours';
import {
    useWorkflowTourStore,
    type WorkflowTourId,
} from '@/stores/use-workflow-tour-store';

type Readiness = {
    has_clients: boolean;
    has_appointments: boolean;
    has_service_records: boolean;
    has_payments: boolean;
    has_catalog_items: boolean;
    has_custom_qr_cards: boolean;
    has_follow_ups: boolean;
    accepts_third_party_payers: boolean;
    retail_inventory_active: boolean;
    counter_checkout_active: boolean;
    has_products: boolean;
    has_counter_sales: boolean;
    online_booking_live: boolean;
    has_online_bookings: boolean;
    user_role: 'owner' | 'staff';
};

type WorkflowsHubProps = {
    readiness: Readiness;
};

const TOUR_ICONS: Record<WorkflowTourId, typeof Compass> = {
    'receive-client': UserCheck,
    'online-booking': Globe,
    'record-payments': Wallet,
    'qr-studio': QrCode,
    'service-catalog': Tags,
    'daily-monthly-closeout': Clock,
    'clinic-setup-team': Settings2,
    'reminders-retention': Bell,
    'retail-inventory': Package,
    'counter-checkout': ShoppingBag,
};

function hasEmptyDataForTour(
    tour: WorkflowTourDefinition,
    readiness: Readiness,
): boolean {
    switch (tour.id) {
        case 'receive-client':
            return (
                !readiness.has_clients ||
                !readiness.has_appointments ||
                !readiness.has_service_records ||
                !readiness.has_payments
            );
        case 'record-payments':
            return !readiness.has_payments;
        case 'qr-studio':
            return !readiness.has_custom_qr_cards;
        case 'service-catalog':
            return !readiness.has_catalog_items;
        case 'daily-monthly-closeout':
            return !readiness.has_follow_ups || !readiness.has_payments;
        case 'retail-inventory':
            return !readiness.has_products;
        case 'counter-checkout':
            return !readiness.has_products && !readiness.has_counter_sales;
        case 'online-booking':
            return (
                !readiness.online_booking_live || !readiness.has_online_bookings
            );
        default:
            return false;
    }
}

export default function WorkflowsHub({ readiness }: WorkflowsHubProps) {
    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'Guided Workflows',
                    href: workflowsIndex(),
                },
            ],
        });
    }, []);

    const { labels } = useWorkspaceOrganization();
    const completedTourIds = useWorkflowTourStore(
        (state) => state.completedTourIds,
    );
    const startTour = useWorkflowTourStore((state) => state.startTour);
    const resetCompletedTours = useWorkflowTourStore(
        (state) => state.resetCompletedTours,
    );
    const [activeCategory, setActiveCategory] = useState<
        'all' | WorkflowCategory
    >('all');

    const visibleTours = useMemo(
        () =>
            getVisibleWorkflowTours({
                role: readiness.user_role,
                acceptsThirdPartyPayers: readiness.accepts_third_party_payers,
                retailInventoryActive: readiness.retail_inventory_active,
                counterCheckoutActive: readiness.counter_checkout_active,
                labels,
            }),
        [
            readiness.user_role,
            readiness.accepts_third_party_payers,
            readiness.retail_inventory_active,
            readiness.counter_checkout_active,
            labels,
        ],
    );

    const hasRetailTours = visibleTours.some(
        (tour) => tour.category === 'retail',
    );
    const hasSetupTours = visibleTours.some(
        (tour) => tour.category === 'setup',
    );

    const filteredTours = useMemo(
        () =>
            activeCategory === 'all'
                ? visibleTours
                : visibleTours.filter(
                      (tour) => tour.category === activeCategory,
                  ),
        [visibleTours, activeCategory],
    );

    const completedVisibleCount = visibleTours.filter((tour) =>
        completedTourIds.includes(tour.id),
    ).length;
    const progressPercent =
        visibleTours.length > 0
            ? Math.round((completedVisibleCount / visibleTours.length) * 100)
            : 0;

    return (
        <>
            <Head title="Guided Workflows" />

            <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
                {/* Header & Progress */}
                <Card className="py-5">
                    <CardHeader className="flex flex-col gap-4 pb-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                                    Guided Workflows
                                </h1>
                                <Badge
                                    variant="outline"
                                    className="tabular-nums"
                                >
                                    {completedVisibleCount} of{' '}
                                    {visibleTours.length} completed
                                </Badge>
                            </div>
                            <CardDescription className="max-w-2xl text-sm">
                                Interactive, step-by-step spotlight walkthroughs
                                across real workspace screens. Tours never alter
                                or delete your data.
                            </CardDescription>
                        </div>

                        {completedTourIds.length > 0 && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="shrink-0"
                                onClick={resetCompletedTours}
                            >
                                <RotateCcw
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                                <span>Reset Progress</span>
                            </Button>
                        )}
                    </CardHeader>
                    <CardContent className="pt-0">
                        <div className="flex items-center gap-3">
                            <Progress
                                value={progressPercent}
                                aria-label={`Guided workflows progress: ${completedVisibleCount} of ${visibleTours.length} completed`}
                                className="flex-1"
                            />
                            <span className="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                                {progressPercent}%
                            </span>
                        </div>
                    </CardContent>
                </Card>

                {/* Category Filter Tabs */}
                <Tabs
                    value={activeCategory}
                    onValueChange={(value) =>
                        setActiveCategory(value as 'all' | WorkflowCategory)
                    }
                >
                    <TabsList className="h-auto w-full justify-start gap-1 overflow-x-auto sm:w-auto">
                        <TabsTrigger value="all" className="shrink-0">
                            All
                        </TabsTrigger>
                        <TabsTrigger value="operations" className="shrink-0">
                            Operations
                        </TabsTrigger>
                        {hasRetailTours && (
                            <TabsTrigger value="retail" className="shrink-0">
                                Retail
                            </TabsTrigger>
                        )}
                        <TabsTrigger value="finance" className="shrink-0">
                            Finance
                        </TabsTrigger>
                        {hasSetupTours && (
                            <TabsTrigger value="setup" className="shrink-0">
                                Setup
                            </TabsTrigger>
                        )}
                    </TabsList>
                </Tabs>

                {/* Workflow Cards Grid */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {filteredTours.map((tour) => {
                        const Icon = TOUR_ICONS[tour.id] ?? Layers;
                        const isCompleted = completedTourIds.includes(tour.id);
                        const showsEmptyNote = hasEmptyDataForTour(
                            tour,
                            readiness,
                        );

                        return (
                            <Card
                                key={tour.id}
                                className="flex flex-col justify-between py-5"
                            >
                                <CardHeader className="space-y-2 pb-3">
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                                <Icon
                                                    aria-hidden="true"
                                                    className="size-4"
                                                />
                                            </div>
                                            <CardTitle className="text-base">
                                                {tour.title}
                                            </CardTitle>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {isCompleted && (
                                                <Badge variant="success">
                                                    <CheckCircle2
                                                        aria-hidden="true"
                                                        className="mr-1 size-3"
                                                    />
                                                    Completed
                                                </Badge>
                                            )}
                                            <Badge
                                                variant={
                                                    tour.audience === 'owner'
                                                        ? 'warning'
                                                        : 'secondary'
                                                }
                                            >
                                                {tour.audience === 'owner'
                                                    ? 'Owner Only'
                                                    : 'Owner & Staff'}
                                            </Badge>
                                        </div>
                                    </div>

                                    <CardDescription className="text-xs leading-relaxed">
                                        {tour.description}
                                    </CardDescription>

                                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground tabular-nums">
                                        <span>{tour.steps.length} steps</span>
                                        <span>·</span>
                                        <span>{tour.durationLabel}</span>
                                    </div>
                                </CardHeader>

                                <CardContent className="space-y-3 pt-0 pb-4">
                                    <ol className="space-y-1.5 rounded-lg border bg-muted/20 p-3 text-xs">
                                        {tour.steps.map((step, index) => (
                                            <li
                                                key={step.key}
                                                className="flex items-center gap-2 text-foreground/90"
                                            >
                                                <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground tabular-nums">
                                                    {index + 1}
                                                </span>
                                                <span className="truncate">
                                                    {step.title}
                                                </span>
                                            </li>
                                        ))}
                                    </ol>

                                    {showsEmptyNote && (
                                        <p className="text-[11px] text-muted-foreground">
                                            Some screens in this tour have no
                                            records yet — the walkthrough safely
                                            highlights real controls without
                                            changing your data.
                                        </p>
                                    )}
                                </CardContent>

                                <CardFooter className="pt-0">
                                    <Button
                                        type="button"
                                        variant={
                                            isCompleted ? 'outline' : 'default'
                                        }
                                        size="sm"
                                        onClick={() => startTour(tour.id)}
                                    >
                                        <Play
                                            aria-hidden="true"
                                            className="size-3.5"
                                        />
                                        <span>
                                            {isCompleted
                                                ? 'Replay Walkthrough'
                                                : 'Start Walkthrough'}
                                        </span>
                                    </Button>
                                </CardFooter>
                            </Card>
                        );
                    })}
                </div>
            </div>
        </>
    );
}
