import type { WorkflowTourId } from '@/stores/use-workflow-tour-store';

export type WorkflowCategory = 'operations' | 'finance' | 'setup';
export type WorkflowAudience = 'all' | 'owner';

export type WorkflowLabels = {
    organization: string;
    client: string;
    clients: string;
    serviceRecord: string;
    serviceRecords: string;
    intakeForm: string;
    intakeSubmission: string;
    receivables: string;
    provider?: string;
};

export type WorkflowTourContext = {
    role: 'owner' | 'staff';
    acceptsThirdPartyPayers: boolean;
    labels: WorkflowLabels;
};

export type WorkflowTourStep = {
    key: string;
    href: string;
    pathname: string;
    selector: string;
    fallbackSelector?: string;
    title: string;
    body: string;
};

export type WorkflowTourDefinition = {
    id: WorkflowTourId;
    title: string;
    description: string;
    category: WorkflowCategory;
    audience: WorkflowAudience;
    durationLabel: string;
    steps: WorkflowTourStep[];
};

function extractPathname(url: string): string {
    const clean = url.split('?')[0]?.split('#')[0] ?? '/';
    if (clean.length > 1 && clean.endsWith('/')) {
        return clean.slice(0, -1);
    }

    return clean || '/';
}

function step(
    key: string,
    href: string,
    selector: string,
    title: string,
    body: string,
    fallbackSelector = 'main h1, h1',
): WorkflowTourStep {
    return {
        key,
        href,
        pathname: extractPathname(href),
        selector,
        fallbackSelector,
        title,
        body,
    };
}

export function getVisibleWorkflowTours(
    ctx: WorkflowTourContext,
): WorkflowTourDefinition[] {
    const isOwner = ctx.role === 'owner';
    const clientLower = ctx.labels.client.toLowerCase();
    const clientsLower = ctx.labels.clients.toLowerCase();
    const recordLower = ctx.labels.serviceRecord.toLowerCase();
    const providerLower = (ctx.labels.provider || 'Provider').toLowerCase();

    const allTours: WorkflowTourDefinition[] = [
        {
            id: 'receive-client',
            title: `Receive a ${ctx.labels.client}`,
            description: `Walk through the core end-to-end journey from signed intake QR to appointment, ${recordLower}, and payment.`,
            category: 'operations',
            audience: 'all',
            durationLabel: '~2 min',
            steps: [
                step(
                    'intake-queue',
                    '/workspace/check-ins',
                    '[data-tour="intake-qr-button"]',
                    'Intake Queue',
                    `Share your Intake QR or link so arriving ${clientLower}s complete and sign their intake & consent form from their phone or desk tablet.`,
                ),
                step(
                    'appointments',
                    '/workspace/appointments',
                    '[data-tour="new-appointment-button"]',
                    'Appointments',
                    `Schedule bookings or add walk-ins here. Click Check In when they arrive, then Link ${ctx.labels.client} to match their intake form in one step.`,
                ),
                step(
                    'clients',
                    '/workspace/clients',
                    '[data-tour="clients-page-header"]',
                    ctx.labels.clients,
                    `Open a ${clientLower}'s profile to check signed consent alerts, visit history, notes, attachments, and remaining balances.`,
                ),
                step(
                    'service-records',
                    '/workspace/service-records',
                    '[data-tour="service-records-page-header"]',
                    ctx.labels.serviceRecords,
                    `Log completed visits from a ${clientLower}'s profile or straight from an appointment to track the assigned ${providerLower}, billed fee, and follow-up date.`,
                ),
                step(
                    'payments',
                    '/workspace/payments',
                    '[data-tour="payments-page-header"]',
                    'Payment Ledger',
                    'Record Cash, GCash, Card, Bank, or HMO payments here. Pending entries stay editable; confirmed payments lock safely into your ledger.',
                ),
            ],
        },
        {
            id: 'record-payments',
            title: 'Record & Manage Payments',
            description: `Master payment logging, partial balances, overpayment guardrails${ctx.acceptsThirdPartyPayers ? `, and ${ctx.labels.receivables}` : ''}.`,
            category: 'finance',
            audience: 'all',
            durationLabel: '~2 min',
            steps: [
                step(
                    'payment-ledger',
                    '/workspace/payments',
                    '[data-tour="payments-page-header"]',
                    'Payment Ledger',
                    'Log Cash, GCash, Card, or Bank payments here. Folix pre-fills remaining balances and warns you before recording an overpayment or double payment.',
                ),
                ...(ctx.acceptsThirdPartyPayers
                    ? [
                          step(
                              'receivables',
                              '/workspace/receivables',
                              '[data-tour="receivables-page-header"]',
                              ctx.labels.receivables,
                              'Track pending third-party / HMO claims grouped by payer, update LOA references inline, and batch-confirm payouts with Undo support.',
                          ),
                      ]
                    : []),
                ...(isOwner
                    ? [
                          step(
                              'reports',
                              '/workspace/reports',
                              '[data-tour="reports-page-header"]',
                              'Reports',
                              'Review confirmed collections and breakdowns by method or date range. Print clean light-mode close-out summaries or save directly as PDF.',
                          ),
                      ]
                    : []),
            ],
        },
        {
            id: 'qr-studio',
            title: 'Create & Print Desk QR Cards',
            description:
                'Build branded A6, A5, or A4 desk standees for Intake, GCash/QRPh payments, review links, and Guest Wi-Fi.',
            category: 'operations',
            audience: 'owner',
            durationLabel: '~1 min',
            steps: [
                step(
                    'qr-studio-main',
                    '/workspace/qr-studio',
                    '[data-tour="qr-studio-header"]',
                    'QR Studio',
                    'Your permanent Intake Form QR card is always ready here—plus you can create standees for Payment/QRPh, Website/Review links, and Guest Wi-Fi.',
                ),
                step(
                    'qr-studio-editor',
                    '/workspace/qr-studio',
                    '[data-tour="qr-studio-header"]',
                    'Upload, Customize & Print',
                    'Upload any existing GCash/QRPh screenshot to decode it locally in your browser and regenerate a sharp printable card with your logo and preferred size.',
                ),
            ],
        },
        {
            id: 'service-catalog',
            title: 'Set Up Service Catalog & Auto-Fill',
            description: `Configure standard prices, durations, and optional default ${recordLower} notes to save front-desk typing.`,
            category: 'setup',
            audience: 'owner',
            durationLabel: '~1 min',
            steps: [
                step(
                    'catalog-list',
                    '/workspace/service-catalog',
                    '[data-tour="service-catalog-header"]',
                    'Service Catalog',
                    'Add your services with default fees and appointment durations so bookings and visit logging stay fast and consistent.',
                ),
                step(
                    'catalog-import',
                    '/workspace/service-catalog',
                    '[data-tour="service-catalog-header"]',
                    'Defaults & CSV Import',
                    `Set optional default Summary, Detailed Notes, and Follow-Up Days on each service—or import your existing price list from CSV (${clientsLower} and catalog).`,
                ),
            ],
        },
        {
            id: 'daily-monthly-closeout',
            title: 'Daily & Monthly Close-Out',
            description: `Clear due follow-ups, share visit summaries, verify collections${isOwner ? ', and print your monthly report.' : '.'}`,
            category: 'finance',
            audience: 'all',
            durationLabel: '~2 min',
            steps: [
                step(
                    'follow-ups',
                    '/workspace/follow-ups',
                    '[data-tour="follow-ups-header"]',
                    'Follow-Ups',
                    'Review overdue and due-today reminders first. Mark completed items Done (with Undo) or reschedule dates directly from the table.',
                ),
                step(
                    'closeout-records',
                    '/workspace/service-records',
                    '[data-tour="service-records-page-header"]',
                    ctx.labels.serviceRecords,
                    `Use the Send Summary icon to email a visit summary or copy a Messenger / Viber message. Internal Detailed Notes stay off by default.`,
                ),
                step(
                    'closeout-payments',
                    '/workspace/payments',
                    '[data-tour="payments-page-header"]',
                    'Payment Ledger',
                    'Confirm all verified Cash and GCash receipts received today so daily totals and balances stay accurate.',
                ),
                ...(isOwner
                    ? [
                          step(
                              'closeout-reports',
                              '/workspace/reports',
                              '[data-tour="reports-page-header"]',
                              'Monthly Reports',
                              'On the 1st of every month, Folix alerts you with a direct link to the previous month ready for 1-click Print / Save PDF.',
                          ),
                      ]
                    : []),
            ],
        },
        {
            id: 'clinic-setup-team',
            title: 'Workspace Setup, Forms & Team',
            description:
                'Manage versioned intake forms, business branding, HMO/payer toggles, alert preferences, and staff access.',
            category: 'setup',
            audience: 'owner',
            durationLabel: '~2 min',
            steps: [
                step(
                    'intake-forms',
                    '/workspace/intake-forms',
                    '[data-tour="intake-forms-header"]',
                    'Intake Forms',
                    'Edit sections inside collapsible accordions and publish new versions anytime—your desk QR code stays permanent and old signed forms never change.',
                ),
                step(
                    'org-settings',
                    '/settings/organization',
                    'h1',
                    'Organization & Branding',
                    'Upload your logo, update your business address and contact email, toggle slogan visibility, and turn Third-Party Payers / HMO on or off.',
                ),
                step(
                    'notifications-settings',
                    '/settings/notifications',
                    'h1',
                    'Notifications',
                    'Choose which in-app bell and email alerts you receive, and use Send Test Notification to verify delivery.',
                ),
                step(
                    'team-settings',
                    '/settings/team',
                    'h1',
                    'Team / Staff',
                    'Invite front-desk or staff accounts cleanly with role-based permissions.',
                ),
            ],
        },
    ];

    return allTours.filter(
        (tour) => (tour.audience === 'all' || isOwner) && tour.steps.length > 0,
    );
}

export function getWorkflowTourById(
    tourId: WorkflowTourId | null,
    ctx: WorkflowTourContext,
): WorkflowTourDefinition | null {
    if (!tourId) {
        return null;
    }

    return (
        getVisibleWorkflowTours(ctx).find((tour) => tour.id === tourId) ?? null
    );
}
