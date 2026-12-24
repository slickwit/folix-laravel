import type { Auth } from '@/types/auth';
import type { SharedNotificationsProp } from '@/types/notifications';
import type { WorkspaceOrganizationProp } from '@/types/workspace';

declare module 'react' {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    interface InputHTMLAttributes<T> {
        passwordrules?: string;
    }
}

declare module '@inertiajs/core' {
    export interface InertiaConfig {
        sharedPageProps: {
            name: string;
            auth: Auth;
            canRegister?: boolean;
            workspaceOrganization?: WorkspaceOrganizationProp | null;
            notifications?: SharedNotificationsProp | null;
            sidebarOpen: boolean;
            [key: string]: unknown;
        };
    }
}
