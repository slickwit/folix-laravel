import { router } from '@inertiajs/react';
import {
    BarChart3,
    Bell,
    BookOpen,
    Building2,
    CalendarClock,
    CalendarDays,
    CalendarPlus,
    ClipboardCheck,
    ClipboardList,
    Compass,
    FileText,
    History,
    LayoutGrid,
    Loader2,
    Package,
    Palette,
    QrCode,
    Search,
    Settings,
    Shield,
    ShoppingBag,
    Tags,
    User,
    UserPlus,
    Users,
    Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { index as activityLogIndex } from '@/actions/App/Http/Controllers/Workspace/ActivityLogController';
import { index as appointmentsIndex } from '@/actions/App/Http/Controllers/Workspace/AppointmentController';
import { index as checkInsIndex } from '@/actions/App/Http/Controllers/Workspace/CheckInController';
import { index as checkoutIndex } from '@/actions/App/Http/Controllers/Workspace/CounterCheckoutController';
import {
    index as clientsIndex,
    search as searchClients,
    show as showClient,
} from '@/actions/App/Http/Controllers/Workspace/ClientController';
import { index as followUpsIndex } from '@/actions/App/Http/Controllers/Workspace/FollowUpController';
import { index as helpIndex } from '@/actions/App/Http/Controllers/Workspace/HelpController';
import { index as intakeFormsIndex } from '@/actions/App/Http/Controllers/Workspace/IntakeFormController';
import { index as inventoryIndex } from '@/actions/App/Http/Controllers/Workspace/InventoryController';
import { index as paymentsIndex } from '@/actions/App/Http/Controllers/Workspace/PaymentController';
import { index as qrStudioIndex } from '@/actions/App/Http/Controllers/Workspace/QrCardController';
import { index as receivablesIndex } from '@/actions/App/Http/Controllers/Workspace/ReceivablesController';
import { index as reportsIndex } from '@/actions/App/Http/Controllers/Workspace/ReportController';
import { index as serviceCatalogIndex } from '@/actions/App/Http/Controllers/Workspace/ServiceCatalogController';
import { index as serviceRecordsIndex } from '@/actions/App/Http/Controllers/Workspace/ServiceRecordController';
import { index as workflowsIndex } from '@/actions/App/Http/Controllers/Workspace/WorkflowController';
import { Badge } from '@/components/ui/badge';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import {
    formatPhPhoneDisplay,
    normalizePhPhoneSearch,
} from '@/lib/format-phone';
import { getVisibleWorkflowTours } from '@/lib/workflow-tours';
import { useWorkflowTourStore } from '@/stores/use-workflow-tour-store';
import { cn } from '@/lib/utils';
import { dashboard } from '@/routes';
import { edit as editAppearance } from '@/routes/appearance';
import { edit as editOrganization } from '@/routes/organization';
import { edit as editProfile } from '@/routes/profile';
import { edit as editSecurity } from '@/routes/security';
import { edit as editNotifications } from '@/routes/settings/notifications';
import { index as teamIndex } from '@/routes/team';
import { index as notificationsIndex } from '@/routes/workspace/notifications';

export const OPEN_COMMAND_PALETTE_EVENT = 'folix:open-command-palette';

type ClientResult = {
    id: string;
    displayName: string;
    phone: string | null;
    balanceDueMinor: number;
};

type CommandItem = {
    id: string;
    group: 'clients' | 'pages' | 'actions';
    title: string;
    subtitle?: string;
    badge?: string;
    icon: LucideIcon;
    onSelect: () => void;
};

export function GlobalCommandPalette() {
    const { organization, labels, permissions } = useWorkspaceOrganization();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [clients, setClients] = useState<ClientResult[]>([]);
    const [loadingClients, setLoadingClients] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);

    const currency = organization?.defaultCurrency ?? 'PHP';

    // Global Cmd/Ctrl + K & custom trigger event
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (
                (event.metaKey || event.ctrlKey) &&
                event.key.toLowerCase() === 'k'
            ) {
                event.preventDefault();
                setOpen((prev) => !prev);
            }
        };

        const handleOpenEvent = () => {
            setOpen(true);
        };

        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, handleOpenEvent);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener(
                OPEN_COMMAND_PALETTE_EVENT,
                handleOpenEvent,
            );
        };
    }, []);

    // Reset query & focus input on open
    useEffect(() => {
        if (!open) {
            setQuery('');
            setActiveIndex(0);
            return;
        }

        window.setTimeout(() => {
            inputRef.current?.focus();
        }, 20);
    }, [open]);

    // Debounced live client search (250ms)
    useEffect(() => {
        if (!open || !organization || !permissions.manageClients) {
            setClients([]);
            return;
        }

        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            setLoadingClients(true);
            try {
                const normalized = normalizePhPhoneSearch(query);
                const url = searchClients.url({
                    query: normalized !== '' ? { q: normalized } : {},
                });
                const response = await fetch(url, {
                    headers: { Accept: 'application/json' },
                    signal: controller.signal,
                });

                if (response.ok) {
                    const payload = (await response.json()) as {
                        clients?: ClientResult[];
                    };
                    setClients(payload.clients ?? []);
                }
            } catch (error) {
                if ((error as Error).name !== 'AbortError') {
                    setClients([]);
                }
            } finally {
                setLoadingClients(false);
            }
        }, 250);

        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [open, query, organization, permissions.manageClients]);

    const navigateTo = (href: string) => {
        setOpen(false);
        router.visit(href);
    };

    const pageItems = useMemo<CommandItem[]>(() => {
        const allPages: Array<CommandItem & { allowed: boolean }> = [
            {
                id: 'page-dashboard',
                group: 'pages',
                title: 'Dashboard',
                subtitle: 'Overview & daily pulse',
                icon: LayoutGrid,
                allowed: true,
                onSelect: () => navigateTo(dashboard.url()),
            },
            {
                id: 'page-appointments',
                group: 'pages',
                title: 'Appointments',
                subtitle: 'Daily & weekly schedule',
                icon: CalendarDays,
                allowed: Boolean(
                    organization && permissions.manageAppointments,
                ),
                onSelect: () => navigateTo(appointmentsIndex.url()),
            },
            {
                id: 'page-check-ins',
                group: 'pages',
                title: 'Intake Queue',
                subtitle: 'Public intake submissions queue (check-ins)',
                icon: ClipboardCheck,
                allowed: Boolean(organization && permissions.manageClients),
                onSelect: () => navigateTo(checkInsIndex.url()),
            },
            {
                id: 'page-follow-ups',
                group: 'pages',
                title: 'Follow-Ups',
                subtitle: 'Overdue, due today, and upcoming',
                icon: CalendarClock,
                allowed: Boolean(
                    organization && permissions.manageServiceRecords,
                ),
                onSelect: () => navigateTo(followUpsIndex.url()),
            },
            {
                id: 'page-clients',
                group: 'pages',
                title: labels.clients,
                subtitle: `${labels.client} directory & profiles`,
                icon: Users,
                allowed: Boolean(organization && permissions.manageClients),
                onSelect: () => navigateTo(clientsIndex.url()),
            },
            {
                id: 'page-service-records',
                group: 'pages',
                title: labels.serviceRecords,
                subtitle: 'Chronological visit log',
                icon: FileText,
                allowed: Boolean(
                    organization && permissions.manageServiceRecords,
                ),
                onSelect: () => navigateTo(serviceRecordsIndex.url()),
            },
            {
                id: 'page-inventory',
                group: 'pages',
                title: 'Inventory',
                subtitle: 'Retail product catalog & stock ledger',
                icon: Package,
                allowed: Boolean(
                    organization &&
                    organization.enabledModules?.includes('retail_inventory') &&
                    (permissions.manageServiceCatalog ||
                        permissions.manageServiceRecords ||
                        permissions.createPayments),
                ),
                onSelect: () => navigateTo(inventoryIndex.url()),
            },
            {
                id: 'page-counter-checkout',
                group: 'pages',
                title: 'Counter Checkout',
                subtitle: 'Unified cart, split payments & order slips',
                icon: ShoppingBag,
                allowed: Boolean(
                    organization &&
                    organization.enabledModules?.includes('counter_checkout') &&
                    (permissions.createPayments ||
                        permissions.manageServiceCatalog),
                ),
                onSelect: () => navigateTo(checkoutIndex.url()),
            },
            {
                id: 'page-payments',
                group: 'pages',
                title: 'Payment Ledger',
                subtitle: 'Confirmed, pending, and voided payments',
                icon: Wallet,
                allowed: Boolean(organization && permissions.managePayments),
                onSelect: () => navigateTo(paymentsIndex.url()),
            },
            {
                id: 'page-receivables',
                group: 'pages',
                title: labels.receivables,
                subtitle: 'Third-party payers & batch payouts',
                icon: Building2,
                allowed: Boolean(
                    organization &&
                    permissions.managePayments &&
                    organization.acceptsThirdPartyPayers !== false,
                ),
                onSelect: () => navigateTo(receivablesIndex.url()),
            },
            {
                id: 'page-service-catalog',
                group: 'pages',
                title: 'Service Catalog',
                subtitle: 'Standard services & pricing',
                icon: Tags,
                allowed: Boolean(
                    organization &&
                    (permissions.manageServiceCatalog ||
                        permissions.manageServiceRecords ||
                        permissions.createPayments),
                ),
                onSelect: () => navigateTo(serviceCatalogIndex.url()),
            },
            {
                id: 'page-reports',
                group: 'pages',
                title: 'Reports',
                subtitle: 'Financial & end-of-day close-out',
                icon: BarChart3,
                allowed: Boolean(organization && permissions.viewReports),
                onSelect: () => navigateTo(reportsIndex.url()),
            },
            {
                id: 'page-intake-forms',
                group: 'pages',
                title: 'Intake Forms',
                subtitle: 'Form builder, QR code, and versions',
                icon: ClipboardList,
                allowed: Boolean(organization && permissions.manageIntakeForms),
                onSelect: () => navigateTo(intakeFormsIndex.url()),
            },
            {
                id: 'page-qr-studio',
                group: 'pages',
                title: 'QR Studio',
                subtitle: 'Create, customize, and print desk QR standees',
                icon: QrCode,
                allowed: Boolean(organization),
                onSelect: () => navigateTo(qrStudioIndex.url()),
            },
            {
                id: 'page-activity-log',
                group: 'pages',
                title: 'Activity Log',
                subtitle: 'Org-scoped RA 10173 audit trail',
                icon: History,
                allowed: Boolean(organization && permissions.viewActivityLog),
                onSelect: () => navigateTo(activityLogIndex.url()),
            },
            {
                id: 'page-settings-profile',
                group: 'pages',
                title: 'Settings: Profile',
                subtitle: 'Your account details',
                icon: User,
                allowed: true,
                onSelect: () => navigateTo(editProfile.url()),
            },
            {
                id: 'page-settings-security',
                group: 'pages',
                title: 'Settings: Security',
                subtitle: 'Password & two-factor authentication',
                icon: Shield,
                allowed: true,
                onSelect: () => navigateTo(editSecurity.url()),
            },
            {
                id: 'page-workflows',
                group: 'pages',
                title: 'Guided Workflows',
                subtitle: 'Interactive step-by-step workspace walkthroughs',
                icon: Compass,
                allowed: Boolean(organization),
                onSelect: () => navigateTo(workflowsIndex.url()),
            },
            {
                id: 'page-help',
                group: 'pages',
                title: 'Help & Documentation',
                subtitle: 'Manual, status glossary, FAQ, and PDF guides',
                icon: BookOpen,
                allowed: Boolean(organization),
                onSelect: () => navigateTo(helpIndex.url()),
            },
            {
                id: 'page-notifications',
                group: 'pages',
                title: 'Notifications',
                subtitle: 'Alerts inbox & workspace updates',
                icon: Bell,
                allowed: Boolean(organization),
                onSelect: () => navigateTo(notificationsIndex.url()),
            },
            {
                id: 'page-settings-notifications',
                group: 'pages',
                title: 'Settings: Notifications',
                subtitle: 'In-app bell & email alert preferences',
                icon: Bell,
                allowed: Boolean(organization),
                onSelect: () => navigateTo(editNotifications.url()),
            },
            {
                id: 'page-settings-appearance',
                group: 'pages',
                title: 'Settings: Appearance',
                subtitle: 'Theme & content width',
                icon: Palette,
                allowed: true,
                onSelect: () => navigateTo(editAppearance.url()),
            },
            {
                id: 'page-settings-org',
                group: 'pages',
                title: 'Settings: Organization',
                subtitle: 'Name, timezone, and vertical preset',
                icon: Settings,
                allowed: Boolean(
                    organization && permissions.manageOrganization,
                ),
                onSelect: () => navigateTo(editOrganization.url()),
            },
            {
                id: 'page-settings-team',
                group: 'pages',
                title: 'Settings: Team / Staff',
                subtitle: 'Invites & role management',
                icon: Users,
                allowed: Boolean(organization && permissions.manageTeam),
                onSelect: () => navigateTo(teamIndex.url()),
            },
        ];

        const needle = query.trim().toLowerCase();

        return allPages
            .filter((item) => item.allowed)
            .filter(
                (item) =>
                    needle === '' ||
                    item.title.toLowerCase().includes(needle) ||
                    (item.subtitle?.toLowerCase().includes(needle) ?? false),
            );
    }, [organization, permissions, labels, query]);

    const actionItems = useMemo<CommandItem[]>(() => {
        const allActions: Array<CommandItem & { allowed: boolean }> = [
            {
                id: 'action-new-appointment',
                group: 'actions',
                title: 'New Appointment',
                subtitle: 'Schedule a visit or walk-in',
                icon: CalendarPlus,
                allowed: Boolean(
                    organization && permissions.manageAppointments,
                ),
                onSelect: () => navigateTo(appointmentsIndex.url()),
            },
            {
                id: 'action-new-client',
                group: 'actions',
                title: `New ${labels.client}`,
                subtitle: `Add a ${labels.client.toLowerCase()} profile`,
                icon: UserPlus,
                allowed: Boolean(organization && permissions.manageClients),
                onSelect: () => navigateTo(clientsIndex.url()),
            },
            {
                id: 'action-record-payment',
                group: 'actions',
                title: 'Record Payment',
                subtitle: 'Log cash, GCash, or HMO payment',
                icon: Wallet,
                allowed: Boolean(organization && permissions.createPayments),
                onSelect: () => navigateTo(paymentsIndex.url()),
            },
            {
                id: 'action-show-qr',
                group: 'actions',
                title: 'Show Intake QR Code',
                subtitle: 'Open check-in QR & public link',
                icon: QrCode,
                allowed: Boolean(organization && permissions.manageClients),
                onSelect: () => navigateTo(checkInsIndex.url()),
            },
            ...(organization
                ? getVisibleWorkflowTours({
                      role:
                          organization.currentRole === 'owner'
                              ? 'owner'
                              : 'staff',
                      acceptsThirdPartyPayers:
                          organization.acceptsThirdPartyPayers !== false,
                      retailInventoryActive: Boolean(
                          organization.enabledModules?.includes(
                              'retail_inventory',
                          ),
                      ),
                      counterCheckoutActive: Boolean(
                          organization.enabledModules?.includes(
                              'counter_checkout',
                          ),
                      ),
                      labels,
                  }).map((tour) => ({
                      id: `action-walkthrough-${tour.id}`,
                      group: 'actions' as const,
                      title: `Walkthrough: ${tour.title}`,
                      subtitle: `${tour.steps.length} steps · ${tour.durationLabel}`,
                      icon: Compass,
                      allowed: true,
                      onSelect: () => {
                          setOpen(false);
                          useWorkflowTourStore.getState().startTour(tour.id);
                      },
                  }))
                : []),
        ];

        const needle = query.trim().toLowerCase();

        return allActions
            .filter((item) => item.allowed)
            .filter(
                (item) =>
                    needle === '' ||
                    item.title.toLowerCase().includes(needle) ||
                    (item.subtitle?.toLowerCase().includes(needle) ?? false),
            );
    }, [organization, permissions, labels, query]);

    const clientItems = useMemo<CommandItem[]>(
        () =>
            clients.map((client) => ({
                id: `client-${client.id}`,
                group: 'clients',
                title: client.displayName,
                subtitle: client.phone
                    ? formatPhPhoneDisplay(client.phone)
                    : undefined,
                badge:
                    client.balanceDueMinor > 0
                        ? `Bal: ${formatMinorAmount(client.balanceDueMinor, currency)}`
                        : undefined,
                icon: User,
                onSelect: () => navigateTo(showClient.url(client.id)),
            })),
        [clients, currency],
    );

    const flatItems = useMemo(
        () => [...clientItems, ...actionItems, ...pageItems],
        [clientItems, actionItems, pageItems],
    );

    useEffect(() => {
        setActiveIndex(0);
    }, [flatItems.length, query]);

    useEffect(() => {
        if (!open || !listRef.current) {
            return;
        }

        const activeEl = listRef.current.querySelector<HTMLElement>(
            `[data-command-index="${activeIndex}"]`,
        );
        activeEl?.scrollIntoView({ block: 'nearest' });
    }, [activeIndex, open]);

    const handleInputKeyDown = (
        event: React.KeyboardEvent<HTMLInputElement>,
    ) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (flatItems.length > 0) {
                setActiveIndex((prev) => (prev + 1) % flatItems.length);
            }
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            if (flatItems.length > 0) {
                setActiveIndex(
                    (prev) => (prev - 1 + flatItems.length) % flatItems.length,
                );
            }
        } else if (event.key === 'Enter') {
            event.preventDefault();
            const chosen = flatItems[activeIndex];
            if (chosen) {
                chosen.onSelect();
            }
        }
    };

    const renderGroup = (
        heading: string,
        items: CommandItem[],
        offset: number,
    ) => {
        if (items.length === 0) {
            return null;
        }

        return (
            <div className="py-1.5">
                <p className="px-3 py-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                    {heading}
                </p>
                <div className="mt-0.5 space-y-0.5">
                    {items.map((item, idx) => {
                        const currentIdx = offset + idx;
                        const isActive = currentIdx === activeIndex;
                        const Icon = item.icon;

                        return (
                            <button
                                key={item.id}
                                type="button"
                                data-command-index={currentIdx}
                                onMouseEnter={() => setActiveIndex(currentIdx)}
                                onClick={item.onSelect}
                                className={cn(
                                    'flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                                    isActive
                                        ? 'bg-accent text-accent-foreground'
                                        : 'text-foreground hover:bg-muted/60',
                                )}
                            >
                                <div className="flex min-w-0 items-center gap-2.5">
                                    <Icon
                                        aria-hidden="true"
                                        className={cn(
                                            'size-4 shrink-0',
                                            isActive
                                                ? 'text-primary'
                                                : 'text-muted-foreground',
                                        )}
                                    />
                                    <div className="min-w-0">
                                        <p className="truncate font-medium">
                                            {item.title}
                                        </p>
                                        {item.subtitle && (
                                            <p className="truncate text-xs text-muted-foreground tabular-nums">
                                                {item.subtitle}
                                            </p>
                                        )}
                                    </div>
                                </div>
                                {item.badge && (
                                    <Badge
                                        variant="warning"
                                        className="shrink-0 tabular-nums"
                                    >
                                        {item.badge}
                                    </Badge>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
        );
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent
                showCloseButton={false}
                className="gap-0 overflow-hidden p-0 sm:max-w-xl"
            >
                <DialogTitle className="sr-only">
                    Global Quick Search
                </DialogTitle>
                <DialogDescription className="sr-only">
                    Search {labels.clients.toLowerCase()}, pages, and quick
                    actions.
                </DialogDescription>

                <div className="flex items-center gap-2 border-b px-3.5 py-2.5">
                    {loadingClients ? (
                        <Loader2
                            aria-hidden="true"
                            className="size-4 shrink-0 animate-spin text-primary"
                        />
                    ) : (
                        <Search
                            aria-hidden="true"
                            className="size-4 shrink-0 text-muted-foreground"
                        />
                    )}
                    <Input
                        ref={inputRef}
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        onKeyDown={handleInputKeyDown}
                        placeholder={`Search ${labels.clients.toLowerCase()}, pages, or actions…`}
                        aria-label="Global quick search"
                        className="h-9 border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
                    />
                    <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline-block">
                        Esc
                    </kbd>
                </div>

                <div
                    ref={listRef}
                    className="max-h-[60dvh] overflow-y-auto px-2 py-2"
                >
                    {flatItems.length === 0 ? (
                        <p className="py-10 text-center text-sm text-muted-foreground">
                            {loadingClients
                                ? 'Searching…'
                                : 'No matching results found.'}
                        </p>
                    ) : (
                        <>
                            {renderGroup(labels.clients, clientItems, 0)}
                            {renderGroup(
                                'Quick Actions',
                                actionItems,
                                clientItems.length,
                            )}
                            {renderGroup(
                                'Pages & Navigation',
                                pageItems,
                                clientItems.length + actionItems.length,
                            )}
                        </>
                    )}
                </div>

                <div className="flex items-center justify-between border-t bg-muted/30 px-3.5 py-2 text-[11px] text-muted-foreground">
                    <span>Use ↑ ↓ to navigate, Enter to open</span>
                    <span>Esc to close</span>
                </div>
            </DialogContent>
        </Dialog>
    );
}
