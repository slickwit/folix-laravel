import { createInertiaApp } from '@inertiajs/react';
import { Toaster } from '@/Components/ui/sonner';
import { TooltipProvider } from '@/Components/ui/tooltip';
import { initializeTheme } from '@/hooks/use-appearance';
import AppLayout from '@/Layouts/app-layout';
import AuthLayout from '@/Layouts/auth-layout';
import SettingsLayout from '@/Layouts/settings/layout';

const appName = import.meta.env.VITE_APP_NAME || 'Folix';

void createInertiaApp({
    title: (title) => (title ? `${title} - ${appName}` : appName),
    layout: (name) => {
        switch (true) {
            case name === 'Error':
            case name === 'welcome':
            case name.startsWith('Intake/'):
            case name.startsWith('Workspace/Print/'):
                return null;
            case name.startsWith('auth/'):
            case name.startsWith('Invites/'):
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
