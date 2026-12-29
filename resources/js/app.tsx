import { createInertiaApp } from '@inertiajs/react';
import type { ComponentType, ReactNode } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { initializeTheme } from '@/hooks/use-appearance';
import AdminLayout from '@/layouts/admin-layout';
import AppLayout from '@/layouts/app-layout';
import AuthLayout from '@/layouts/auth-layout';
import SettingsLayout from '@/layouts/settings/layout';

type InertiaPageComponent = ComponentType<Record<string, unknown>> & {
    layout?: (page: ReactNode) => ReactNode;
};

type InertiaPageModule = {
    default: InertiaPageComponent;
};

function resolveAppName(): string {
    const envName = import.meta.env.VITE_APP_NAME;
    if (
        typeof envName === 'string' &&
        envName.trim() !== '' &&
        !envName.includes('${')
    ) {
        return envName.trim();
    }

    if (typeof document !== 'undefined') {
        const metaName = document
            .querySelector('meta[name="application-name"]')
            ?.getAttribute('content')
            ?.trim();
        if (metaName && !metaName.includes('${')) {
            return metaName;
        }
    }

    return 'Folix';
}

const appName = resolveAppName();
const pages = import.meta.glob<InertiaPageModule>('./pages/**/*.tsx');

async function resolvePage(name: string): Promise<InertiaPageComponent> {
    const exactKey = `./pages/${name}.tsx`;
    const matchedKey =
        exactKey in pages
            ? exactKey
            : Object.keys(pages).find(
                  (key) => key.toLowerCase() === exactKey.toLowerCase(),
              );

    if (matchedKey) {
        const pageModule = await pages[matchedKey]();

        return pageModule.default;
    }

    const errorModule = await pages['./pages/error.tsx']();
    const ErrorComponent = errorModule.default as ComponentType<{
        status: number;
    }>;

    function MissingPageFallback() {
        return <ErrorComponent status={404} />;
    }

    MissingPageFallback.layout = (page: ReactNode) => page;

    return MissingPageFallback;
}

void createInertiaApp({
    title: (title) => (title ? `${title} - ${appName}` : appName),
    resolve: resolvePage,
    layout: (name) => {
        switch (true) {
            case name === 'error':
            case name === 'subscription-expired':
            case name.startsWith('setup/'):
            case name.startsWith('intake/'):
            case name.startsWith('booking/'):
            case name.startsWith('workspace/print/'):
            case name === 'workspace/clients/print-profile':
            case name === 'workspace/clients/print-payments':
            case name === 'workspace/qr-studio/print':
                return null;
            case name.startsWith('admin/'):
                return AdminLayout;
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
