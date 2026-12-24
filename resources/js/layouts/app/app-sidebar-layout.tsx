import type { ReactNode } from 'react';
import { AppContent } from '@/components/app-content';
import { AppShell } from '@/components/app-shell';
import { AppSidebar } from '@/components/app-sidebar';
import { AppSidebarHeader } from '@/components/app-sidebar-header';
import type { AppLayoutProps } from '@/types';

export default function AppSidebarLayout({
    children,
    breadcrumbs = [],
    topBanner,
}: AppLayoutProps & { topBanner?: ReactNode }) {
    return (
        <AppShell variant="sidebar">
            <AppSidebar />
            <AppContent variant="sidebar" className="min-w-0 overflow-x-clip">
                <div className="sticky top-0 z-20 flex flex-col">
                    {topBanner}
                    <AppSidebarHeader breadcrumbs={breadcrumbs} />
                </div>
                <div className="folix-content-width flex flex-1 flex-col pb-16 sm:pb-20">
                    {children}
                </div>
            </AppContent>
        </AppShell>
    );
}
