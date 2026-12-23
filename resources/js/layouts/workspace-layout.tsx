import { Link, usePage } from '@inertiajs/react';
import {
    LayoutDashboard,
    LogOut,
    Settings,
    Users,
} from 'lucide-react';
import type { PropsWithChildren } from 'react';
import { index as clientsIndex } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { useFlashToast } from '@/hooks/use-flash-toast';
import { dashboard, logout } from '@/routes';
import { edit as editProfile } from '@/routes/profile';
import type { User, WorkspaceLabels, WorkspaceOrganizationProp } from '@/types';

type WorkspaceLayoutProps = PropsWithChildren<{
    title?: string;
}>;

const DEFAULT_LABELS: WorkspaceLabels = {
    organization: 'Organization',
    client: 'Client',
    clients: 'Clients',
    serviceRecord: 'Service Record',
    serviceRecords: 'Service Records',
    intakeForm: 'Intake Form',
    intakeSubmission: 'Intake Submission',
    receivables: 'Payer Receivables',
};

function getMonogram(name: string): string {
    const words = name
        .trim()
        .split(/\s+/)
        .filter((word) => /^[A-Za-z0-9]/.test(word));

    if (words.length === 0) {
        return 'FX';
    }

    if (words.length === 1) {
        return words[0].slice(0, 2).toUpperCase();
    }

    return (words[0][0] + words[1][0]).toUpperCase();
}

export function useWorkspaceOrganization(): {
    organization: WorkspaceOrganizationProp | null;
    labels: WorkspaceLabels;
} {
    const page = usePage<{
        workspaceOrganization?: WorkspaceOrganizationProp | null;
    }>();
    const organization = page.props.workspaceOrganization ?? null;

    return {
        organization,
        labels: organization?.labels ?? DEFAULT_LABELS,
    };
}

export default function WorkspaceLayout({
    children,
    title,
}: WorkspaceLayoutProps) {
    useFlashToast();

    const page = usePage<{
        auth?: { user?: User | null };
        workspaceOrganization?: WorkspaceOrganizationProp | null;
    }>();

    const user = page.props.auth?.user ?? null;
    const organization = page.props.workspaceOrganization ?? null;
    const labels = organization?.labels ?? DEFAULT_LABELS;
    const orgName = organization?.name ?? 'Folix Workspace';
    const currentPath = page.url.split('?')[0];

    const navItems = [
        {
            key: 'overview',
            label: 'Overview',
            href: dashboard.url(),
            icon: LayoutDashboard,
            active: currentPath === '/dashboard',
        },
        {
            key: 'clients',
            label: labels.clients,
            href: clientsIndex.url(),
            icon: Users,
            active: currentPath.startsWith('/workspace/clients'),
        },
        {
            key: 'settings',
            label: 'Account',
            href: editProfile.url(),
            icon: Settings,
            active: currentPath.startsWith('/settings'),
        },
    ];

    return (
        <div className="min-h-dvh overflow-x-hidden bg-[#F4F7F6] text-[#10201E] dark:bg-[#0C1211] dark:text-[#ECF3F2]">
            <a
                href="#workspace-main"
                className="sr-only rounded-md bg-[#0F766E] px-4 py-2 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:outline-none"
            >
                Skip to workspace content
            </a>

            <header className="border-b border-[#DCE4E2] bg-white dark:border-[#233230] dark:bg-[#131C1B]">
                <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
                    <div className="flex min-w-0 items-center gap-3">
                        <Link
                            href={clientsIndex.url()}
                            prefetch
                            className="flex min-w-0 items-center gap-3 rounded-xl focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 focus-visible:outline-none"
                        >
                            <span
                                aria-hidden="true"
                                translate="no"
                                className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#0F766E] text-xs font-semibold tracking-tight text-white dark:bg-teal-600"
                            >
                                {getMonogram(orgName)}
                            </span>

                            <span className="min-w-0">
                                <span
                                    translate="no"
                                    className="block truncate text-base font-semibold tracking-tight text-[#10201E] dark:text-[#ECF3F2]"
                                >
                                    {orgName}
                                </span>
                                <span className="block truncate text-xs text-[#4E6360] dark:text-[#97ACA8]">
                                    {title ?? labels.organization}
                                </span>
                            </span>
                        </Link>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                        {user && (
                            <span className="hidden max-w-44 truncate text-sm font-medium text-[#4E6360] sm:inline dark:text-[#97ACA8]">
                                {user.name}
                            </span>
                        )}

                        <Link
                            href={logout.url()}
                            method="post"
                            as="button"
                            className="inline-flex min-h-10 touch-manipulation items-center gap-1.5 rounded-xl border border-[#DCE4E2] bg-white px-3 py-2 text-xs font-medium text-[#10201E] transition-colors hover:bg-[#F2F6F5] focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1 focus-visible:outline-none dark:border-[#2A3C39] dark:bg-[#131C1B] dark:text-[#ECF3F2] dark:hover:bg-[#1C2A28]"
                        >
                            <LogOut aria-hidden="true" className="size-3.5" />
                            <span>Sign Out</span>
                        </Link>
                    </div>
                </div>
            </header>

            <div className="mx-auto grid max-w-6xl gap-6 px-4 py-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-7 lg:grid-cols-[13.5rem_1fr]">
                <nav
                    aria-label="Workspace"
                    className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0"
                >
                    {navItems.map((item) => {
                        const Icon = item.icon;

                        return (
                            <Link
                                key={item.key}
                                href={item.href}
                                prefetch
                                aria-current={item.active ? 'page' : undefined}
                                className={`inline-flex min-h-11 shrink-0 touch-manipulation items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1 focus-visible:outline-none ${
                                    item.active
                                        ? 'bg-[#0F766E] text-white shadow-xs dark:bg-teal-600'
                                        : 'text-[#4E6360] hover:bg-white hover:text-[#10201E] dark:text-[#97ACA8] dark:hover:bg-[#131C1B] dark:hover:text-[#ECF3F2]'
                                }`}
                            >
                                <Icon aria-hidden="true" className="size-4" />
                                <span>{item.label}</span>
                            </Link>
                        );
                    })}
                </nav>

                <main id="workspace-main" className="min-w-0">
                    {children}
                </main>
            </div>
        </div>
    );
}
