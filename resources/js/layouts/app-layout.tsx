import { useEffect } from 'react';
import { GlobalCommandPalette } from '@/components/global-command-palette';
import { useFlashToast } from '@/hooks/use-flash-toast';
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

    useEffect(() => {
        applyThemeToDocument(theme);
    }, [theme]);

    useEffect(() => {
        applyContentWidthToDocument(contentWidth);
    }, [contentWidth]);

    return (
        <AppLayoutTemplate breadcrumbs={breadcrumbs}>
            {children}
            <GlobalCommandPalette />
        </AppLayoutTemplate>
    );
}
