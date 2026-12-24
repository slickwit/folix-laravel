import { useEffect } from 'react';
import { AdminSidebar } from '@/components/admin-sidebar';
import { AppContent } from '@/components/app-content';
import { AppShell } from '@/components/app-shell';
import { AppSidebarHeader } from '@/components/app-sidebar-header';
import { useFlashToast } from '@/hooks/use-flash-toast';
import {
    applyContentWidthToDocument,
    applyThemeToDocument,
    useUiPreferencesStore,
} from '@/stores/use-ui-preferences-store';
import type { BreadcrumbItem } from '@/types';

export default function AdminLayout({
    breadcrumbs = [],
    children,
}: {
    breadcrumbs?: BreadcrumbItem[];
    children: React.ReactNode;
}) {
    useFlashToast();

    const theme = useUiPreferencesStore((state) => state.theme);
    const contentWidth = useUiPreferencesStore((state) => state.contentWidth);

    useEffect(() => {
        applyThemeToDocument(theme);
    }, [theme]);

    useEffect(() => {
        applyContentWidthToDocument(contentWidth);
    }, [contentWidth]);

    return (
        <AppShell variant="sidebar">
            <AdminSidebar />
            <AppContent variant="sidebar" className="min-w-0 overflow-x-clip">
                <AppSidebarHeader
                    breadcrumbs={breadcrumbs}
                    showQuickSearch={false}
                />
                <div className="folix-content-width flex flex-1 flex-col pb-16 sm:pb-20">
                    {children}
                </div>
            </AppContent>
        </AppShell>
    );
}
