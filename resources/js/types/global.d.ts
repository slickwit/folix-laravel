import type { Auth } from '@/types/auth';
import type { SharedNotificationsProp } from '@/types/notifications';
import type { WorkspaceOrganizationProp } from '@/types/workspace';

export type ImpersonationContextProp = {
    active: true;
    impersonator_name: string;
    target_user_name: string;
    target_user_email: string;
    target_role: string;
    organization_name: string;
};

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
            impersonation?: ImpersonationContextProp | null;
            notifications?: SharedNotificationsProp | null;
            sidebarOpen: boolean;
            [key: string]: unknown;
        };
    }
}
