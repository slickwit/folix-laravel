import { Link } from '@inertiajs/react';
import {
    Building2,
    LayoutGrid,
    Mail,
    MailPlus,
    Send,
    Settings,
    Users,
} from 'lucide-react';
import { index as adminEmailTemplatesIndex } from '@/actions/App/Http/Controllers/Admin/AdminEmailTemplateController';
import { index as adminIndex } from '@/actions/App/Http/Controllers/Admin/AdminOrganizationController';
import { index as adminOutreachIndex } from '@/actions/App/Http/Controllers/Admin/AdminOutreachController';
import { index as adminSentMailIndex } from '@/actions/App/Http/Controllers/Admin/AdminSentMailController';
import { index as adminUsersIndex } from '@/actions/App/Http/Controllers/Admin/AdminUserController';
import AppLogoIcon from '@/components/app-logo-icon';
import { NavMain } from '@/components/nav-main';
import { NavUser } from '@/components/nav-user';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
} from '@/components/ui/sidebar';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { dashboard } from '@/routes';
import { edit as editProfile } from '@/routes/profile';
import type { NavGroup } from '@/types';

export function AdminSidebar() {
    const { organization } = useWorkspaceOrganization();

    const navGroups: NavGroup[] = [
        {
            label: 'Platform',
            items: [
                {
                    title: 'Organizations',
                    href: adminIndex(),
                    icon: Building2,
                },
                {
                    title: 'Users',
                    href: adminUsersIndex(),
                    icon: Users,
                },
                {
                    title: 'Email Templates',
                    href: adminEmailTemplatesIndex(),
                    icon: Mail,
                },
                {
                    title: 'Sent Mail',
                    href: adminSentMailIndex(),
                    icon: Send,
                },
                {
                    title: 'Outreach',
                    href: adminOutreachIndex(),
                    icon: MailPlus,
                },
            ],
        },
        {
            label: 'Account',
            items: [
                ...(organization
                    ? [
                          {
                              title: 'Back to Workspace',
                              href: dashboard(),
                              icon: LayoutGrid,
                          },
                      ]
                    : []),
                {
                    title: 'Settings',
                    href: editProfile(),
                    icon: Settings,
                },
            ],
        },
    ];

    return (
        <Sidebar
            collapsible="icon"
            variant="sidebar"
            className="border-r border-dashed border-sidebar-border"
        >
            <SidebarHeader className="px-3 py-4">
                <SidebarMenu>
                    <SidebarMenuItem>
                        <SidebarMenuButton size="lg" asChild>
                            <Link href={adminIndex()} prefetch>
                                <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 shadow-xs dark:bg-slate-800">
                                    <AppLogoIcon
                                        className="size-5"
                                        aria-hidden="true"
                                    />
                                </div>
                                <div className="ml-1 grid flex-1 text-left text-sm leading-tight">
                                    <span className="truncate font-semibold text-foreground">
                                        Folix
                                    </span>
                                    <span className="truncate text-xs text-muted-foreground">
                                        Super Admin
                                    </span>
                                </div>
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <SidebarContent className="px-3">
                <NavMain groups={navGroups} />
            </SidebarContent>

            <SidebarFooter className="px-3 py-4">
                <NavUser />
            </SidebarFooter>
        </Sidebar>
    );
}
