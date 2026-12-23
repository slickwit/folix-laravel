import { Link } from '@inertiajs/react';
import {
    ClipboardList,
    History,
    LayoutGrid,
    Settings,
    Users,
} from 'lucide-react';
import { index as activityLogIndex } from '@/actions/App/Http/Controllers/Workspace/ActivityLogController';
import { index as clientsIndex } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { index as intakeFormsIndex } from '@/actions/App/Http/Controllers/Workspace/IntakeFormController';
import AppLogo from '@/Components/app-logo';
import { NavMain } from '@/Components/nav-main';
import { NavUser } from '@/Components/nav-user';
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarHeader,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
} from '@/Components/ui/sidebar';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { dashboard } from '@/routes';
import { edit as editProfile } from '@/routes/profile';
import type { NavItem } from '@/types';

export function AppSidebar() {
    const { organization, labels, permissions } = useWorkspaceOrganization();

    const mainNavItems: NavItem[] = [
        {
            title: 'Dashboard',
            href: dashboard(),
            icon: LayoutGrid,
        },
        ...(organization
            ? [
                  {
                      title: labels.clients,
                      href: clientsIndex(),
                      icon: Users,
                  },
              ]
            : []),
        ...(organization && permissions.manageIntakeForms
            ? [
                  {
                      title: 'Intake Forms',
                      href: intakeFormsIndex(),
                      icon: ClipboardList,
                  },
              ]
            : []),
        ...(organization && permissions.viewActivityLog
            ? [
                  {
                      title: 'Activity Log',
                      href: activityLogIndex(),
                      icon: History,
                  },
              ]
            : []),
        {
            title: 'Settings',
            href: editProfile(),
            icon: Settings,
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
                            <Link href={dashboard()} prefetch>
                                <AppLogo />
                            </Link>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <SidebarContent className="px-3">
                <NavMain items={mainNavItems} />
            </SidebarContent>

            <SidebarFooter className="px-3 py-4">
                <NavUser />
            </SidebarFooter>
        </Sidebar>
    );
}
