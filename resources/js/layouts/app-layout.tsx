import { AlertTriangle, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { GlobalCommandPalette } from '@/components/global-command-palette';
import { ImpersonationBanner } from '@/components/impersonation-banner';
import { WorkflowTourController } from '@/components/workflow-tour-controller';
import { useFlashToast } from '@/hooks/use-flash-toast';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import AppLayoutTemplate from '@/layouts/app/app-sidebar-layout';
import {
    applyContentWidthToDocument,
    applyThemeToDocument,
    useUiPreferencesStore,
} from '@/stores/use-ui-preferences-store';
import type { BreadcrumbItem } from '@/types';

export default function AppLayout({
    breadcrumbs = [],
    children,
}: {
    breadcrumbs?: BreadcrumbItem[];
    children: React.ReactNode;
}) {
    useFlashToast();

    const theme = useUiPreferencesStore((state) => state.theme);
    const contentWidth = useUiPreferencesStore((state) => state.contentWidth);
    const { organization } = useWorkspaceOrganization();
    const [dismissedBanner, setDismissedBanner] = useState(false);

    useEffect(() => {
        applyThemeToDocument(theme);
    }, [theme]);

    useEffect(() => {
        applyContentWidthToDocument(contentWidth);
    }, [contentWidth]);

    const subscription = organization?.subscription;
    const showTrialBanner =
        !dismissedBanner &&
        subscription?.status === 'trialing' &&
        subscription.trialDaysRemaining !== null &&
        subscription.trialDaysRemaining <= 7;

    return (
        <AppLayoutTemplate
            breadcrumbs={breadcrumbs}
            topBanner={<ImpersonationBanner />}
        >
            {showTrialBanner && (
                <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-800 dark:text-amber-300">
                    <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                            <AlertTriangle
                                aria-hidden="true"
                                className="size-3.5 shrink-0"
                            />
                            <span>
                                Your free trial ends in{' '}
                                <strong className="tabular-nums">
                                    {subscription.trialDaysRemaining}{' '}
                                    {subscription.trialDaysRemaining === 1
                                        ? 'day'
                                        : 'days'}
                                </strong>
                                . Contact support to activate your plan without
                                interruption.
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => setDismissedBanner(true)}
                            aria-label="Dismiss trial reminder"
                            className="cursor-pointer rounded p-0.5 hover:bg-amber-500/20"
                        >
                            <X className="size-3.5" />
                        </button>
                    </div>
                </div>
            )}
            {children}
            <GlobalCommandPalette />
            <WorkflowTourController />
        </AppLayoutTemplate>
    );
}
