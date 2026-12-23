import { createInertiaApp } from '@inertiajs/react';
import type { ComponentType, ReactNode } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { initializeTheme } from '@/hooks/use-appearance';
import AppLayout from '@/layouts/app-layout';
import AuthLayout from '@/layouts/auth-layout';
import SettingsLayout from '@/layouts/settings/layout';

const appName = import.meta.env.VITE_APP_NAME || 'Folix';
const pages = import.meta.glob<Record<string, unknown>>('./pages/**/*.tsx');

async function resolvePage(name: string) {
    const exactKey = `./pages/${name}.tsx`;
    const matchedKey =
        exactKey in pages
            ? exactKey
            : Object.keys(pages).find(
                  (key) => key.toLowerCase() === exactKey.toLowerCase(),
              );

    if (matchedKey) {
        return pages[matchedKey]();
    }

    const errorModule = await pages['./pages/error.tsx']();
    const ErrorComponent = errorModule.default as ComponentType<{
        status: number;
    }>;

    function MissingPageFallback() {
        return <ErrorComponent status={404} />;
    }

    MissingPageFallback.layout = (page: ReactNode) => page;

    return { default: MissingPageFallback };
}

void createInertiaApp({
    title: (title) => (title ? `${title} - ${appName}` : appName),
    resolve: resolvePage,
    layout: (name) => {
        switch (true) {
            case name === 'error':
            case name === 'welcome':
            case name.startsWith('intake/'):
            case name.startsWith('workspace/print/'):
                return null;
            case name.startsWith('auth/'):
            case name.startsWith('invites/'):
                return AuthLayout;
            case name.startsWith('settings/'):
                return [AppLayout, SettingsLayout];
            default:
                return AppLayout;
        }
    },
    strictMode: true,
    withApp(app) {
        return (
            <TooltipProvider delayDuration={0}>
                {app}
                <Toaster />
            </TooltipProvider>
        );
    },
    progress: {
        color: '#4B5563',
    },
});

// This will set light / dark mode on load...
initializeTheme();
