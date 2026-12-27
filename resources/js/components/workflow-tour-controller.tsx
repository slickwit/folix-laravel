import { router, usePage } from '@inertiajs/react';
import { driver, type Driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { useEffect, useMemo, useRef } from 'react';
import { toast } from 'sonner';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { getWorkflowTourById } from '@/lib/workflow-tours';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';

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
    const { organization, labels } = useWorkspaceOrganization();
    const activeTourId = useWorkflowTourStore((state) => state.activeTourId);
    const tourActive = useWorkflowTourStore((state) => state.tourActive);
    const tourStepIndex = useWorkflowTourStore((state) => state.tourStepIndex);
    const setTourStep = useWorkflowTourStore((state) => state.setTourStep);
    const completeTour = useWorkflowTourStore((state) => state.completeTour);
    const stopTour = useWorkflowTourStore((state) => state.stopTour);

    const driverRef = useRef<Driver | null>(null);
    const navigatingRef = useRef<string | null>(null);

    const currentPathname = extractPathname(page.url);
    const isExcludedRoute = EXCLUDED_PATH_PREFIXES.some(
        (prefix) =>
            currentPathname === prefix ||
            currentPathname.startsWith(`${prefix}/`),
    );

    const role: 'owner' | 'staff' =
        organization?.currentRole === 'owner' ? 'owner' : 'staff';

    const activeTour = useMemo(() => {
        if (!organization || !tourActive) {
            return null;
        }

        return getWorkflowTourById(activeTourId ?? 'receive-client', {
            role,
            acceptsThirdPartyPayers:
                organization.acceptsThirdPartyPayers !== false,
            retailInventoryActive: Boolean(
                organization.enabledModules?.includes('retail_inventory'),
            ),
            counterCheckoutActive: Boolean(
                organization.enabledModules?.includes('counter_checkout'),
            ),
            labels,
        });
    }, [organization, tourActive, activeTourId, role, labels]);

    useEffect(() => {
        const destroyActiveDriver = () => {
            if (driverRef.current) {
                driverRef.current.destroy();
                driverRef.current = null;
            }
        };

        if (!tourActive || !organization || isExcludedRoute || !activeTour) {
            navigatingRef.current = null;
            destroyActiveDriver();

            if (tourActive && (!organization || !activeTour)) {
                stopTour();
            }

            return;
        }

        const steps = activeTour.steps;

        if (tourStepIndex >= steps.length) {
            navigatingRef.current = null;
            destroyActiveDriver();
            stopTour();

            return;
        }

        const activeStep = steps[tourStepIndex];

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
        const maxAttempts = 30;

        const tryHighlight = () => {
            if (cancelled) {
                return;
            }

            const target =
                document.querySelector(activeStep.selector) ??
                (activeStep.fallbackSelector
                    ? document.querySelector(activeStep.fallbackSelector)
                    : null);

            if (!target) {
                attempts += 1;

                if (attempts < maxAttempts) {
                    retryTimer = window.setTimeout(() => {
                        window.requestAnimationFrame(tryHighlight);
                    }, 50);

                    return;
                }

                // Target failed to mount: skip gracefully to next step or complete.
                if (tourStepIndex + 1 < steps.length) {
                    setTourStep(tourStepIndex + 1);
                } else {
                    completeTour(activeTour.id);
                }

                return;
            }

            destroyActiveDriver();

            target.scrollIntoView({
                behavior: 'smooth',
                block: 'center',
                inline: 'nearest',
            });

            const total = steps.length;
            const stepNumber = tourStepIndex + 1;
            const isFirst = tourStepIndex === 0;
            const isLast = stepNumber === total;

            const currentStepConfig = {
                element: target,
                popover: {
                    title: activeStep.title,
                    description: `${activeTour.title} · Step ${stepNumber} of ${total}: ${activeStep.body}`,
                    side: 'bottom' as const,
                    align: 'start' as const,
                },
            };

            const instance = driver({
                animate: true,
                allowClose: true,
                overlayOpacity: 0.55,
                stagePadding: 6,
                stageRadius: 10,
                popoverClass: 'folix-tour-popover',
                showProgress: true,
                progressText: `${activeTour.title} · Step ${stepNumber} of ${total}`,
                showButtons: isFirst
                    ? ['next', 'close']
                    : ['previous', 'next', 'close'],
                prevBtnText: 'Back',
                nextBtnText: isLast ? 'Finish' : 'Next',
                doneBtnText: 'Finish',
                // Include a placeholder step at index 0 when !isFirst so driver.js
                // sees hasPrevious === true and does not disable the Back button.
                steps: isFirst
                    ? [currentStepConfig]
                    : [{ popover: { title: '' } }, currentStepConfig],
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
                        completeTour(activeTour.id);
                        toast.success(
                            `Walkthrough completed: ${activeTour.title}`,
                        );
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
            instance.drive(isFirst ? 0 : 1);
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
        activeTour,
        setTourStep,
        completeTour,
        stopTour,
    ]);

    return null;
}
