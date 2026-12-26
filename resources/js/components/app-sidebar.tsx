import { Link, usePage } from '@inertiajs/react';
import {
    BarChart3,
    BookOpen,
    Building2,
    CalendarClock,
    CalendarDays,
    ClipboardCheck,
    ClipboardList,
    Compass,
    FileText,
    History,
    LayoutGrid,
    QrCode,
    Tags,
    Users,
    Wallet,
} from 'lucide-react';
import { AdminSidebar } from '@/components/admin-sidebar';
import { index as activityLogIndex } from '@/actions/App/Http/Controllers/Workspace/ActivityLogController';
import { index as appointmentsIndex } from '@/actions/App/Http/Controllers/Workspace/AppointmentController';
import { index as checkInsIndex } from '@/actions/App/Http/Controllers/Workspace/CheckInController';
import { index as clientsIndex } from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { index as followUpsIndex } from '@/actions/App/Http/Controllers/Workspace/FollowUpController';
import { index as helpIndex } from '@/actions/App/Http/Controllers/Workspace/HelpController';
import { index as intakeFormsIndex } from '@/actions/App/Http/Controllers/Workspace/IntakeFormController';
import { index as paymentsIndex } from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import { index as qrStudioIndex } from '@/actions/App/Http/Controllers/Workspace/QrCardController';
import { index as receivablesIndex } from '@/actions/App/Http/Controllers/Workspace/ReceivablesController';
import { index as reportsIndex } from '@/actions/App/Http/Controllers/Workspace/ReportController';
import { index as serviceCatalogIndex } from '@/actions/App/Http/Controllers/Workspace/ServiceCatalogController';
import { index as serviceRecordsIndex } from '@/actions/App/Http/Controllers/Workspace/ServiceRecordController';
import { index as workflowsIndex } from '@/actions/App/Http/Controllers/Workspace/WorkflowController';
import AppLogo from '@/components/app-logo';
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
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { useCurrentUrl } from '@/hooks/use-current-url';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { cn } from '@/lib/utils';
import { dashboard } from '@/routes';
import type { NavGroup } from '@/types';

export function AppSidebar() {
    const { auth } = usePage().props;
    const { isCurrentOrParentUrl } = useCurrentUrl();
    const { organization, labels, permissions, sidebarCounts } =
        useWorkspaceOrganization();

    if (auth?.user?.is_super_admin === true && !organization) {
        return <AdminSidebar />;
    }

    const navGroups: NavGroup[] = [
        {
            label: 'Overview',
            items: [
                {
                    title: 'Dashboard',
                    href: dashboard(),
                    icon: LayoutGrid,
                },
            ],
        },
        ...(organization
            ? [
                  {
                      label: 'Operations',
                      items: [
                          ...(permissions.manageAppointments
                              ? [
                                    {
                                        title: 'Appointments',
                                        href: appointmentsIndex(),
                                        icon: CalendarDays,
                                        badge: sidebarCounts.todayAppointments,
                                        badgeVariant: 'neutral' as const,
                                    },
                                ]
                              : []),
                          ...(permissions.manageClients
                              ? [
                                    {
                                        title: 'Intake Queue',
                                        href: checkInsIndex(),
                                        icon: ClipboardCheck,
                                        badge: sidebarCounts.unlinkedCheckIns,
                                        badgeVariant: 'warning' as const,
                                    },
                                ]
                              : []),
                          ...(permissions.manageServiceRecords
                              ? [
                                    {
                                        title: 'Follow-Ups',
                                        href: followUpsIndex(),
                                        icon: CalendarClock,
                                        badge: sidebarCounts.dueFollowUps,
                                        badgeVariant: 'danger' as const,
                                    },
                                ]
                              : []),
                          ...(permissions.manageClients
                              ? [
                                    {
                                        title: labels.clients,
                                        href: clientsIndex(),
                                        icon: Users,
                                    },
                                ]
                              : []),
                          ...(permissions.manageServiceRecords
                              ? [
                                    {
                                        title: labels.serviceRecords,
                                        href: serviceRecordsIndex(),
                                        icon: FileText,
                                    },
                                ]
                              : []),
                          {
                              title: 'QR Studio',
                              href: qrStudioIndex(),
                              icon: QrCode,
                          },
                      ],
                  },
              ]
            : []),
        ...(organization &&
        (permissions.managePayments ||
            permissions.viewReports ||
            permissions.manageServiceRecords)
            ? [
                  {
                      label: 'Finance',
                      items: [
                          ...(permissions.managePayments
                              ? [
                                    {
                                        title: 'Payment Ledger',
                                        href: paymentsIndex(),
                                        icon: Wallet,
                                    },
                                    ...(organization?.acceptsThirdPartyPayers !==
                                    false
                                        ? [
                                              {
                                                  title: labels.receivables,
                                                  href: receivablesIndex(),
                                                  icon: Building2,
                                                  badge:
                                                      sidebarCounts.pendingReceivables >
                                                      0
                                                          ? sidebarCounts.pendingReceivables
                                                          : undefined,
                                                  badgeVariant:
                                                      'warning' as const,
                                              },
                                          ]
                                        : []),
                                ]
                              : []),
                          ...(permissions.manageServiceCatalog ||
                          permissions.manageServiceRecords ||
                          permissions.createPayments
                              ? [
                                    {
                                        title: 'Service Catalog',
                                        href: serviceCatalogIndex(),
                                        icon: Tags,
                                    },
                                ]
                              : []),
                          ...(permissions.viewReports
                              ? [
                                    {
                                        title: 'Reports',
                                        href: reportsIndex(),
                                        icon: BarChart3,
                                    },
                                ]
                              : []),
                      ],
                  },
              ]
            : []),
        ...(organization &&
        (permissions.manageIntakeForms || permissions.viewActivityLog)
            ? [
                  {
                      label: 'Administration',
                      items: [
                          ...(permissions.manageIntakeForms
                              ? [
                                    {
                                        title: 'Intake Forms',
                                        href: intakeFormsIndex(),
                                        icon: ClipboardList,
                                    },
                                ]
                              : []),
                          ...(permissions.viewActivityLog
                              ? [
                                    {
                                        title: 'Activity Log',
                                        href: activityLogIndex(),
                                        icon: History,
                                    },
                                ]
                              : []),
                      ],
                  },
              ]
            : []),
    ];

    return (
        <Sidebar
            collapsible="icon"
            variant="sidebar"
            className="border-r border-dashed border-sidebar-border"
        >
            <SidebarHeader className="px-3 py-3">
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
                <NavMain groups={navGroups} />
            </SidebarContent>

            <SidebarFooter className="gap-1.5 px-3 py-3">
                {organization && (
                    <SidebarMenu className="mb-1">
                        <SidebarMenuItem>
                            <SidebarMenuButton
                                asChild
                                isActive={isCurrentOrParentUrl(
                                    workflowsIndex(),
                                )}
                                tooltip={{ children: 'Workflows' }}
                                className={cn(
                                    'relative h-9 gap-3 rounded-lg px-3 text-sm font-medium text-sidebar-foreground transition-colors hover:bg-muted hover:text-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground data-[active=true]:ring-1 data-[active=true]:ring-primary/25 data-[active=true]:ring-inset data-[active=true]:before:absolute data-[active=true]:before:inset-y-1.5 data-[active=true]:before:left-0 data-[active=true]:before:w-[3px] data-[active=true]:before:rounded-r-full data-[active=true]:before:bg-primary',
                                )}
                            >
                                <Link href={workflowsIndex()} prefetch>
                                    <Compass aria-hidden="true" />
                                    <span>Workflows</span>
                                </Link>
                            </SidebarMenuButton>
                        </SidebarMenuItem>
                        <SidebarMenuItem>
                            <SidebarMenuButton
                                asChild
                                isActive={isCurrentOrParentUrl(helpIndex())}
                                tooltip={{ children: 'Help & Docs' }}
                                className={cn(
                                    'relative h-9 gap-3 rounded-lg px-3 text-sm font-medium text-sidebar-foreground transition-colors hover:bg-muted hover:text-foreground data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground data-[active=true]:ring-1 data-[active=true]:ring-primary/25 data-[active=true]:ring-inset data-[active=true]:before:absolute data-[active=true]:before:inset-y-1.5 data-[active=true]:before:left-0 data-[active=true]:before:w-[3px] data-[active=true]:before:rounded-r-full data-[active=true]:before:bg-primary',
                                )}
                            >
                                <Link href={helpIndex()} prefetch>
                                    <BookOpen aria-hidden="true" />
                                    <span>Help &amp; Docs</span>
                                </Link>
                            </SidebarMenuButton>
                        </SidebarMenuItem>
                    </SidebarMenu>
                )}
                <NavUser />
                <div className="border-t border-sidebar-border/60 pt-2">
                    <div className="flex items-center gap-2 px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">
                        <AppLogoIcon
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                        />
                        <span className="truncate">Powered by Folix</span>
                    </div>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <div
                                className="hidden items-center justify-center py-0.5 group-data-[collapsible=icon]:flex"
                                aria-label="Powered by Folix"
                            >
                                <AppLogoIcon
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                            </div>
                        </TooltipTrigger>
                        <TooltipContent side="right">
                            Powered by Folix
                        </TooltipContent>
                    </Tooltip>
                </div>
            </SidebarFooter>
        </Sidebar>
    );
}
