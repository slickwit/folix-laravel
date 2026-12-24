import { router, usePage } from '@inertiajs/react';
import { driver, type Driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { useEffect, useMemo, useRef } from 'react';
import { index as appointmentsIndex } from '@/actions/App/Http/Controllers/Workspace/AppointmentController';
import { index as checkInsIndex } from '@/actions/App/Http/Controllers/Workspace/CheckInController';
import { index as clientsIndex } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { index as paymentsIndex } from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import { index as serviceRecordsIndex } from '@/actions/App/Http/Controllers/Workspace/ServiceRecordController';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';

type WorkflowTourStep = {
    key: string;
    href: string;
    pathname: string;
    selector: string;
    title: string;
    body: string;
    allowed: boolean;
};

const EXCLUDED_PATH_PREFIXES = [
    '/setup',
    '/admin',
    '/subscription-expired',
    '/intake',
];

function extractPathname(url: string): string {
    const clean = url.split('?')[0]?.split('#')[0] ?? '/';

    if (clean.length > 1 && clean.endsWith('/')) {
        return clean.slice(0, -1);
    }

    return clean || '/';
}

export function WorkflowTourController() {
    const page = usePage();
    const { organization, labels, permissions } = useWorkspaceOrganization();
    const tourActive = useWorkflowTourStore((state) => state.tourActive);
    const tourStepIndex = useWorkflowTourStore((state) => state.tourStepIndex);
    const setTourStep = useWorkflowTourStore((state) => state.setTourStep);
    const stopTour = useWorkflowTourStore((state) => state.stopTour);

    const driverRef = useRef<Driver | null>(null);
    const navigatingRef = useRef<string | null>(null);

    const currentPathname = extractPathname(page.url);
    const isExcludedRoute = EXCLUDED_PATH_PREFIXES.some(
        (prefix) =>
            currentPathname === prefix ||
            currentPathname.startsWith(`${prefix}/`),
    );

    const permittedSteps = useMemo<WorkflowTourStep[]>(() => {
        const clientLower = labels.client.toLowerCase();
        const providerLower = (labels.provider ?? 'Provider').toLowerCase();

        const rawSteps: WorkflowTourStep[] = [
            {
                key: 'intake-queue',
                href: checkInsIndex.url(),
                pathname: extractPathname(checkInsIndex.url()),
                selector: '[data-tour="intake-qr-button"]',
                title: 'Intake Queue',
                body: 'Share your Intake QR or copy the link so walk-ins sign their intake & consent form from their phone or desk tablet.',
                allowed: Boolean(organization && permissions.manageClients),
            },
            {
                key: 'appointments',
                href: appointmentsIndex.url(),
                pathname: extractPathname(appointmentsIndex.url()),
                selector: '[data-tour="new-appointment-button"]',
                title: 'Appointments',
                body: `Schedule bookings or add walk-ins here. Click Check In when they arrive, then Link ${labels.client} to match their intake form in one step.`,
                allowed: Boolean(
                    organization && permissions.manageAppointments,
                ),
            },
            {
                key: 'clients',
                href: clientsIndex.url(),
                pathname: extractPathname(clientsIndex.url()),
                selector: '[data-tour="clients-page-header"]',
                title: labels.clients,
                body: `Open a ${clientLower}'s profile to check signed consent alerts, visit history, notes, attachments, and remaining balances.`,
                allowed: Boolean(organization && permissions.manageClients),
            },
            {
                key: 'service-records',
                href: serviceRecordsIndex.url(),
                pathname: extractPathname(serviceRecordsIndex.url()),
                selector: '[data-tour="service-records-page-header"]',
                title: labels.serviceRecords,
                body: `Log completed visits from a ${clientLower}'s profile or straight from an appointment to track ${providerLower}, billed fee, and follow-up dates.`,
                allowed: Boolean(
                    organization && permissions.manageServiceRecords,
                ),
            },
            {
                key: 'payments',
                href: paymentsIndex.url(),
                pathname: extractPathname(paymentsIndex.url()),
                selector: '[data-tour="payments-page-header"]',
                title: 'Payment Ledger',
                body: 'Record Cash, GCash, or HMO payments here. Pending entries stay editable; confirmed payments lock safely into your ledger.',
                allowed: Boolean(organization && permissions.managePayments),
            },
        ];

        return rawSteps.filter((step) => step.allowed);
    }, [organization, labels, permissions]);

    useEffect(() => {
        const destroyActiveDriver = () => {
            if (driverRef.current) {
                driverRef.current.destroy();
                driverRef.current = null;
            }
        };

        if (
            !tourActive ||
            !organization ||
            isExcludedRoute ||
            permittedSteps.length === 0
        ) {
            navigatingRef.current = null;
            destroyActiveDriver();

            if (tourActive && (!organization || permittedSteps.length === 0)) {
                stopTour();
            }

            return;
        }

        if (tourStepIndex >= permittedSteps.length) {
            navigatingRef.current = null;
            destroyActiveDriver();
            stopTour();

            return;
        }

        const activeStep = permittedSteps[tourStepIndex];

        if (currentPathname !== activeStep.pathname) {
            destroyActiveDriver();

            if (navigatingRef.current !== activeStep.pathname) {
                navigatingRef.current = activeStep.pathname;
                router.visit(activeStep.href, {
                    preserveScroll: false,
                });
            }

            return;
        }

        navigatingRef.current = null;

        let cancelled = false;
        let attempts = 0;
        let retryTimer: number | null = null;
        const maxAttempts = 20;

        const tryHighlight = () => {
            if (cancelled) {
                return;
            }

            const target = document.querySelector(activeStep.selector);

            if (!target) {
                attempts += 1;

                if (attempts < maxAttempts) {
                    retryTimer = window.setTimeout(() => {
                        window.requestAnimationFrame(tryHighlight);
                    }, 40);

                    return;
                }

                // Target failed to mount: skip gracefully to next step or stop.
                if (tourStepIndex + 1 < permittedSteps.length) {
                    setTourStep(tourStepIndex + 1);
                } else {
                    stopTour();
                }

                return;
            }

            destroyActiveDriver();

            const total = permittedSteps.length;
            const stepNumber = tourStepIndex + 1;
            const isFirst = tourStepIndex === 0;
            const isLast = stepNumber === total;

            const instance = driver({
                animate: true,
                allowClose: true,
                overlayOpacity: 0.55,
                stagePadding: 6,
                stageRadius: 10,
                popoverClass: 'folix-tour-popover',
                showProgress: true,
                progressText: `Step ${stepNumber} of ${total}`,
                showButtons: isFirst
                    ? ['next', 'close']
                    : ['previous', 'next', 'close'],
                prevBtnText: 'Back',
                nextBtnText: isLast ? 'Finish' : 'Next',
                doneBtnText: 'Finish',
                steps: [
                    {
                        element: target,
                        popover: {
                            title: activeStep.title,
                            description: `Step ${stepNumber} of ${total}: ${activeStep.body}`,
                            side: 'bottom',
                            align: 'start',
                        },
                    },
                ],
                onPrevClick: () => {
                    if (tourStepIndex > 0) {
                        instance.destroy();
                        driverRef.current = null;
                        setTourStep(tourStepIndex - 1);
                    }
                },
                onNextClick: () => {
                    instance.destroy();
                    driverRef.current = null;

                    if (isLast) {
                        stopTour();
                    } else {
                        setTourStep(tourStepIndex + 1);
                    }
                },
                onCloseClick: () => {
                    instance.destroy();
                    driverRef.current = null;
                    stopTour();
                },
                onDestroyed: (_el, _step, opts) => {
                    if (
                        opts.reason === 'close' ||
                        opts.reason === 'escape' ||
                        opts.reason === 'overlay'
                    ) {
                        driverRef.current = null;
                        stopTour();
                    }
                },
            });

            driverRef.current = instance;
            instance.drive(0);
        };

        window.requestAnimationFrame(tryHighlight);

        return () => {
            cancelled = true;
            if (retryTimer !== null) {
                window.clearTimeout(retryTimer);
            }
            destroyActiveDriver();
        };
    }, [
        tourActive,
        tourStepIndex,
        currentPathname,
        isExcludedRoute,
        organization,
        permittedSteps,
        setTourStep,
        stopTour,
    ]);

    return null;
}
