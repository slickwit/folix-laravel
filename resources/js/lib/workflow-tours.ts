import type { WorkflowTourId } from '@/stores/use-workflow-tour-store';

export type WorkflowCategory = 'operations' | 'retail' | 'finance' | 'setup';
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
    retailInventoryActive?: boolean;
    counterCheckoutActive?: boolean;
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
    const recordLower = ctx.labels.serviceRecord.toLowerCase();
    const providerLower = (ctx.labels.provider || 'Provider').toLowerCase();

    const allTours: WorkflowTourDefinition[] = [
        {
            id: 'receive-client',
            title: `Receive a ${ctx.labels.client}`,
            description: `Walk button-by-button from signed intake QR to appointment check-in, pinned alerts, ${recordLower} with photos/PDFs, payment, and 1-click next booking.`,
            category: 'operations',
            audience: 'all',
            durationLabel: '~3 min',
            steps: [
                step(
                    'intake-qr',
                    '/workspace/check-ins',
                    '[data-tour="intake-qr-button"]',
                    'Share Intake QR',
                    `1. Share your Intake QR or link so arriving ${clientLower}s fill out their details & RA 10173 consent on their phone.`,
                ),
                step(
                    'intake-inspect',
                    '/workspace/check-ins',
                    '[data-tour="sample-intake-inspect-btn"]',
                    'Inspect & Link Submission',
                    `2. New submissions appear here as Needs Link. Click Inspect / Link to verify their signature and attach them to a profile or today's queue.`,
                ),
                step(
                    'appt-new',
                    '/workspace/appointments',
                    '[data-tour="new-appointment-button"]',
                    'Schedule or Add Walk-In',
                    `3. Book upcoming appointments or add walk-ins here. Pick a Catalog Service and assigned ${providerLower} so they carry over later.`,
                ),
                step(
                    'appt-checkin',
                    '/workspace/appointments',
                    '[data-tour="sample-appt-checkin-btn"]',
                    'Check In Arriving Visit',
                    `4. When the ${clientLower} arrives at your desk, click Check In so your team knows they're waiting.`,
                ),
                step(
                    'appt-link',
                    '/workspace/appointments',
                    '[data-tour="sample-appt-link-btn"]',
                    `Link ${ctx.labels.client} Profile`,
                    `5. If a walk-in isn't linked yet, click Link ${ctx.labels.client} to attach their profile or match their recent Intake Queue submission in one click.`,
                ),
                step(
                    'appt-log-service',
                    '/workspace/appointments',
                    '[data-tour="sample-appt-log-service-btn"]',
                    'Hand Off to Visit Logging',
                    `6. Once linked and ready, click Log Service to open their profile with the service and ${providerLower} pre-filled.`,
                ),
                step(
                    'preview-log-service',
                    '/workspace/workflows/preview/client',
                    '[data-tour="client-log-service-btn"]',
                    `Log ${ctx.labels.serviceRecord}`,
                    `7. Click + Log ${ctx.labels.serviceRecord} to save what was done. Picking a catalog service auto-fills default fee, notes, and next follow-up date.`,
                ),
                step(
                    'preview-record-payment',
                    '/workspace/workflows/preview/client',
                    '[data-tour="client-record-payment-btn"]',
                    'Record Payment',
                    '8. Click + Record Payment to log Cash, GCash, Card, or HMO payments (full or partial). The balance updates automatically.',
                ),
                step(
                    'preview-send-summary',
                    '/workspace/workflows/preview/client',
                    '[data-tour="sample-record-send-summary-btn"]',
                    'Send Visit Summary',
                    '9. Finish up by clicking Send Summary to email the visit summary or copy a clean message for Messenger / Viber.',
                ),
            ],
        },
        {
            id: 'online-booking',
            title: 'Set Up & Run Online Booking',
            description: isOwner
                ? 'Follow the exact setup order (Link, Mode, Hours, Services, Slot Rules, Alerts), share your link & QR standee, and handle incoming requests.'
                : 'Filter incoming booking queues, spot Overlap vs. Buffer gap warnings, confirm or reschedule slots, and share ready-made booking links.',
            category: 'operations',
            audience: 'all',
            durationLabel: isOwner ? '~3 min' : '~2 min',
            steps: isOwner
                ? [
                      step(
                          'ob-checklist',
                          '/workspace/online-booking?tab=settings',
                          '[data-tour="ob-checklist"]',
                          'Track Your Go-Live Checklist',
                          'This checklist updates automatically from your real settings and services. Follow each step in order until all 5 required items turn green.',
                      ),
                      step(
                          'ob-step-link',
                          '/workspace/online-booking?tab=settings',
                          '[data-tour="ob-step-link"]',
                          '1. Link, Alert Email & Go Live',
                          'Confirm your public /book/ slug and notification email for team alerts. Keep the switch Paused until Steps 2–4 are ready, then toggle Live.',
                      ),
                      step(
                          'ob-step-mode',
                          '/workspace/online-booking?tab=settings',
                          '[data-tour="ob-step-mode"]',
                          '2. Choose Booking Mode',
                          'Pick Request to Book (recommended to start so your front desk reviews slots first) or Instant Confirm to book open slots straight onto Appointments.',
                      ),
                      step(
                          'ob-step-hours',
                          '/workspace/online-booking?tab=settings',
                          '[data-tour="ob-step-hours"]',
                          '3. Hours, Breaks & Booking Window',
                          'Enable open days, set midday breaks and blocked dates, and choose Max Advance Days for your public 7-column calendar.',
                      ),
                      step(
                          'ob-step-services',
                          '/workspace/online-booking?tab=settings',
                          '[data-tour="ob-step-services"]',
                          '4. Enable Bookable Services',
                          'Toggle which active services appear online and optionally override booking duration. Inactive services never show publicly.',
                      ),
                      step(
                          'ob-step-rules',
                          '/workspace/online-booking?tab=settings',
                          '[data-tour="ob-step-rules"]',
                          '5. Slot Rules & Overlap Safety',
                          'Leave Allow overlapping bookings OFF for strict no-double-booking (turn on only for multiple chairs, rooms, or staff). Set buffer minutes and lead time here.',
                      ),
                      step(
                          'ob-step-alerts',
                          '/workspace/online-booking?tab=settings',
                          '[data-tour="ob-step-alerts"]',
                          '6. Missed & Expired Alerts',
                          'Pick the grace period and team alert toggle. Only your team is emailed—clients are never auto-emailed and confirmed bookings are never auto-marked No-Show.',
                      ),
                      step(
                          'ob-share-kit',
                          '/workspace/online-booking?tab=share',
                          '[data-tour="ob-share-kit"]',
                          'Share Link & Print QR Standee',
                          'Copy channel-tagged links for Facebook, Instagram, SMS, or Viber, grab ready-made replies, and open QR Studio for a printable Book Online card.',
                      ),
                      step(
                          'ob-requests-inbox',
                          '/workspace/online-booking?tab=requests',
                          '[data-tour="ob-requests-table"]',
                          'Review & Recover Bookings',
                          'New submissions land here. Check Overlap vs. Buffer gap warnings before confirming, reschedule or decline in one click, and recover Expired or Past due bookings.',
                      ),
                  ]
                : [
                      step(
                          'ob-requests-pills',
                          '/workspace/online-booking?tab=requests',
                          '[data-tour="ob-status-pills"]',
                          'Filter Booking Queues',
                          'Switch between Pending, Confirmed, Rescheduled, Past due, Expired, and Declined queues with live counts.',
                      ),
                      step(
                          'ob-requests-inbox',
                          '/workspace/online-booking?tab=requests',
                          '[data-tour="ob-requests-table"]',
                          'Check Conflicts & Handle Requests',
                          'Inspect the Schedule column for separate Overlap vs. Buffer gap warnings before confirming, or open a row menu for recovery actions.',
                      ),
                      step(
                          'ob-requests-sample-actions',
                          '/workspace/online-booking?tab=requests',
                          '[data-tour="sample-ob-confirm-btn"]',
                          '1-Click Actions & Client Replies',
                          `Confirm requests directly onto Appointments, reschedule or decline with notes, and copy SMS / Messenger / Viber replies for the ${clientLower}.`,
                      ),
                      step(
                          'ob-share-kit',
                          '/workspace/online-booking?tab=share',
                          '[data-tour="ob-share-kit"]',
                          'Share Booking Links & Replies',
                          'Copy tagged links and ready-made replies anytime you answer Messenger, Viber, or SMS inquiries.',
                      ),
                  ],
        },
        {
            id: 'record-payments',
            title: 'Record & Manage Payments',
            description: `Master balance tracking, discounts & SC/PWD auto-calculation, acknowledgment receipts, partial payments, confirmations${isOwner ? ', void/replace' : ''}${ctx.acceptsThirdPartyPayers ? `, and ${ctx.labels.receivables}` : ''}.`,
            category: 'finance',
            audience: 'all',
            durationLabel: '~2 min',
            steps: [
                step(
                    'payment-balance-summary',
                    '/workspace/workflows/preview/client',
                    '[data-tour="client-balance-summary"]',
                    'Read the Balance Summary',
                    'Total Billed, Confirmed Paid, Pending, and Remaining Balance update automatically as payments are logged or confirmed.',
                ),
                step(
                    'payment-record-btn',
                    '/workspace/workflows/preview/client',
                    '[data-tour="client-record-payment-btn"]',
                    'Log Full or Partial Payments',
                    'Click + Record Payment to auto-fill the remaining balance. Folix warns you before saving an overpayment or duplicate payment.',
                ),
                step(
                    'payment-edit-confirm',
                    '/workspace/payments',
                    '[data-tour="sample-payment-confirm-btn"]',
                    'Edit or Confirm Pending',
                    'Pending payments stay editable until funds clear (use Edit to fix amount or reference), then click Confirm to lock them in.',
                ),
                ...(isOwner
                    ? [
                          step(
                              'payment-void-replace',
                              '/workspace/payments',
                              '[data-tour="sample-payment-void-replace-btn"]',
                              'Void / Replace Confirmed',
                              'Confirmed entries lock for financial integrity—if a mistake happens later, use Void / Replace to leave a clean audit trail.',
                          ),
                      ]
                    : []),
                ...(ctx.acceptsThirdPartyPayers
                    ? [
                          step(
                              'receivables-action',
                              '/workspace/receivables',
                              '[data-tour="sample-receivable-action"]',
                              ctx.labels.receivables,
                              'Track pending HMO or third-party claims grouped by payer, update LOA references inline, and batch-confirm payouts.',
                          ),
                      ]
                    : []),
                ...(isOwner
                    ? [
                          step(
                              'reports-print',
                              '/workspace/reports',
                              '[data-tour="reports-print-button"]',
                              'Print Confirmed Totals',
                              'Open Reports to review confirmed collections by method or date range and print or save a clean light-mode PDF.',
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
            durationLabel: '~2 min',
            steps: [
                step(
                    'qr-default-print',
                    '/workspace/qr-studio',
                    '[data-tour="qr-default-intake-print"]',
                    'Permanent Intake QR Card',
                    'Your permanent Intake Form QR card is always ready. Click Print anytime to open a crisp light-mode desk standee.',
                ),
                step(
                    'qr-new-card',
                    '/workspace/qr-studio',
                    '[data-tour="qr-new-card-button"]',
                    'Create a New QR Card',
                    'Click + New QR Card to add standees for GCash/QRPh payments, review links, Guest Wi-Fi, or fully custom QR codes.',
                ),
                step(
                    'qr-editor',
                    '/workspace/qr-studio',
                    '[data-tour="qr-editor-panel"]',
                    'Customize & Upload Existing QR',
                    'Adjust layout, logo position, colors, or upload an existing GCash/QRPh screenshot—decoded privately in your browser.',
                ),
                step(
                    'qr-preview',
                    '/workspace/qr-studio',
                    '[data-tour="qr-live-preview"]',
                    'Live Print Preview',
                    'Check the sticky light-mode preview as you edit, then save and open Print View to print or save as PDF.',
                ),
            ],
        },
        {
            id: 'service-catalog',
            title: 'Set Up Service Catalog & Auto-Fill',
            description: `Configure standard prices, durations, and default ${recordLower} templates to save front-desk typing.`,
            category: 'setup',
            audience: 'owner',
            durationLabel: '~2 min',
            steps: [
                step(
                    'catalog-new',
                    '/workspace/service-catalog',
                    '[data-tour="catalog-new-button"]',
                    'Add a Service',
                    'Click Add Service to define your standard price, default duration, and optional visit template fields.',
                ),
                step(
                    'catalog-import',
                    '/workspace/service-catalog',
                    '[data-tour="catalog-import-button"]',
                    'Import from CSV',
                    'Already have a price list? Click Import CSV to download a template, preview rows, and bulk-import safely.',
                ),
                step(
                    'catalog-edit-defaults',
                    '/workspace/service-catalog',
                    '[data-tour="sample-catalog-edit-btn"]',
                    'Configure Default Templates',
                    'Click Edit on any service to set default Summary, Detailed Notes, and Follow-Up Days for fast logging.',
                ),
                step(
                    'catalog-use-in-profile',
                    '/workspace/workflows/preview/client',
                    '[data-tour="client-log-service-btn"]',
                    'Auto-Fill When Logging Visits',
                    `Back on a ${clientLower}'s profile, clicking + Log ${ctx.labels.serviceRecord} and picking that service fills everything in one click.`,
                ),
            ],
        },
        {
            id: 'daily-monthly-closeout',
            title: 'Daily & Monthly Close-Out',
            description: `Clear due follow-ups, share visit summaries, export the ledger${isOwner ? ', and print your monthly report.' : '.'}`,
            category: 'finance',
            audience: 'all',
            durationLabel: '~2 min',
            steps: [
                step(
                    'closeout-followup',
                    '/workspace/follow-ups',
                    '[data-tour="sample-followup-done-btn"]',
                    'Clear Due Follow-Ups',
                    'Start with overdue and due-today reminders. Click Mark Done once contacted (with Undo) or reschedule to a new date.',
                ),
                step(
                    'closeout-send-summary',
                    '/workspace/service-records',
                    '[data-tour="sample-service-record-send-btn"]',
                    'Share Visit Summaries',
                    'Click Send Summary to email the visit receipt or copy a clean Messenger / Viber message. Internal notes stay private.',
                ),
                step(
                    'closeout-export-payments',
                    '/workspace/payments',
                    '[data-tour="payments-export-print"]',
                    'Export or Print Ledger',
                    'Use Export CSV or Record Payment from the Payment Ledger toolbar to keep daily collections accurate.',
                ),
                ...(isOwner
                    ? [
                          step(
                              'closeout-reports-print',
                              '/workspace/reports',
                              '[data-tour="reports-print-button"]',
                              'Print Monthly Report',
                              'On the 1st of every month, Folix alerts you with a direct link to the previous month ready for Print Close-Out Report.',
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
                    'setup-intake-forms',
                    '/workspace/intake-forms',
                    '[data-tour="intake-forms-actions"]',
                    'Intake Forms & Permanent QR',
                    'Edit sections and publish new versions anytime—your public intake link and QR code stay permanent.',
                ),
                step(
                    'setup-org-display',
                    '/settings/organization',
                    '[data-tour="settings-org-display"]',
                    'Branding & Display Settings',
                    'Upload your logo, manage contact details, toggle Third-Party Payers / HMO and VAT-Registered (12% VAT for SC/PWD exemption), and control where your slogan appears.',
                ),
                step(
                    'setup-notifications-test',
                    '/settings/notifications',
                    '[data-tour="settings-notifications-test"]',
                    'Verify Alert Delivery',
                    'Toggle your in-app bell and email alerts, then click Send Test Notification to confirm delivery works.',
                ),
                step(
                    'setup-team-invite',
                    '/settings/team',
                    '[data-tour="settings-team-invite"]',
                    'Invite Team Members',
                    'Click Create Invite Link to generate a single-use 7-day link for new owner or staff members.',
                ),
            ],
        },
        {
            id: 'reminders-retention',
            title: 'Reminders & Retention',
            description:
                'Use Tomorrow filters, single or bulk reminders, No-Show rebook messages, and follow-up queues to keep schedules full.',
            category: 'operations',
            audience: 'all',
            durationLabel: '~2 min',
            steps: [
                step(
                    'reminders-appts-view',
                    '/workspace/appointments',
                    '[data-tour="new-appointment-button"]',
                    'Tomorrow Filter & Reminders',
                    'Switch to the Tomorrow filter to review next-day visits. Select rows for bulk reminders or send a 1-click rebook note on No-Show / Cancelled rows.',
                ),
                step(
                    'reminders-followups',
                    '/workspace/follow-ups',
                    '[data-tour="sample-followup-done-btn"]',
                    'Follow-Up Status Tabs & Bulk Queue',
                    'Filter Overdue, Due Today, or Upcoming rows, send single reminders, or select multiple rows for batch email and 1-by-1 SMS / Messenger reminders.',
                ),
                step(
                    'reminders-receipts',
                    '/workspace/payments',
                    '[data-tour="payments-export-print"]',
                    'Acknowledgment Receipts',
                    'On confirmed payments, click Receipt to email/SMS/copy proof of payment, or open the light-mode A5 / Thermal 80mm / 58mm print view.',
                ),
            ],
        },
        ...(ctx.retailInventoryActive
            ? [
                  {
                      id: 'retail-inventory' as const,
                      title: 'Manage Retail Inventory & Stock',
                      description:
                          'Add retail products with optional photos, filter low-stock items, scan barcodes, and log stock changes in an append-only ledger.',
                      category: 'retail' as const,
                      audience: 'all' as const,
                      durationLabel: '~2 min',
                      steps: [
                          step(
                              'inv-kpis',
                              '/workspace/inventory',
                              '[data-tour="inventory-kpis"]',
                              'Track Stock Health at a Glance',
                              'Monitor Active Products, Low Stock, Out of Stock, and total Retail Stock Value (with owner-only cost valuation). Click Low Stock or Out of Stock cards to filter instantly.',
                          ),
                          ...(isOwner
                              ? [
                                    step(
                                        'inv-add-product',
                                        '/workspace/inventory',
                                        '[data-tour="inventory-add-product"]',
                                        'Add Products & Optional Photos',
                                        'Click Add Product to define SKU, barcode, retail/cost pricing, reorder threshold, and an optional product photo shown across Inventory and Counter Checkout.',
                                    ),
                                ]
                              : []),
                          step(
                              'inv-status-tabs',
                              '/workspace/inventory',
                              '[data-tour="inventory-status-tabs"]',
                              'Filter by Stock Status',
                              'Switch between All, Low Stock, Out of Stock, Untracked, and Inactive items with live counts.',
                          ),
                          step(
                              'inv-search-bar',
                              '/workspace/inventory',
                              '[data-tour="inventory-search-bar"]',
                              'Search or Scan Barcodes',
                              'Search by product name or SKU, filter by category, or scan directly with a plug-and-play USB barcode scanner.',
                          ),
                          step(
                              'inv-catalog-card',
                              '/workspace/inventory',
                              '[data-tour="inventory-catalog-card"]',
                              'Append-Only Stock Ledger & History',
                              'Stock quantities are never overwritten silently. Click any product row to inspect its history drawer and record Stock In, Adjustment, or Damage / Shrinkage movements with a reason.',
                          ),
                      ],
                  },
              ]
            : []),
        ...(ctx.counterCheckoutActive
            ? [
                  {
                      id: 'counter-checkout' as const,
                      title: 'Run Counter Checkout & Order Slips',
                      description: `Ring up retail products and unpaid ${ctx.labels.serviceRecords.toLowerCase()} in one cart with split payments and light-mode supplementary order slips.`,
                      category: 'retail' as const,
                      audience: 'all' as const,
                      durationLabel: '~2 min',
                      steps: [
                          step(
                              'checkout-scan-bar',
                              '/workspace/checkout',
                              '[data-tour="checkout-scan-bar"]',
                              'Scan Barcodes or Add Custom Items',
                              'Search by name/SKU, scan a barcode and press Enter to add straight to the cart, or click Custom Item for one-off counter charges.',
                          ),
                          step(
                              'checkout-client-picker',
                              '/workspace/checkout',
                              '[data-tour="checkout-client-picker"]',
                              `Attach a ${ctx.labels.client} & Unpaid ${ctx.labels.serviceRecords}`,
                              `Keep Walk-In Customer for quick retail sales, or attach a ${clientLower} to pull in unpaid ${ctx.labels.serviceRecords.toLowerCase()} and settle them alongside retail products without double-discounting.`,
                          ),
                          step(
                              'checkout-cart-totals',
                              '/workspace/checkout',
                              '[data-tour="checkout-cart-totals"]',
                              'Review Cart, Discounts & Grand Total',
                              'Eligible retail discounts (including PH SC/PWD & 12% VAT exemption when VAT-registered) apply strictly to retail items while pre-discounted services keep their original net balance.',
                          ),
                          step(
                              'checkout-split-payments',
                              '/workspace/checkout',
                              '[data-tour="checkout-split-payments"]',
                              'Collect Single or Split Payments',
                              `Accept Cash (with automatic change calculation), GCash, Card, Bank Transfer${ctx.acceptsThirdPartyPayers ? ', or HMO / Payer' : ''}. Use Split Payment to divide one checkout across multiple tenders.`,
                          ),
                          step(
                              'checkout-mode-tabs',
                              '/workspace/checkout',
                              '[data-tour="checkout-mode-tabs"]',
                              isOwner
                                  ? 'Reprint or Void Recent Order Slips'
                                  : 'Reprint Recent Order Slips',
                              isOwner
                                  ? 'Switch to Recent Slips to reprint A5, Thermal 80mm, or 58mm supplementary Order Slips (bearing the BIR EOPT notice: "THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX."). Owners can also void slips here to restock items and reverse linked payments cleanly.'
                                  : 'Switch to Recent Slips to view or reprint A5, Thermal 80mm, or 58mm supplementary Order Slips (bearing the BIR EOPT notice: "THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX."). Ask an Owner if a completed slip needs to be voided.',
                          ),
                      ],
                  },
              ]
            : []),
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
