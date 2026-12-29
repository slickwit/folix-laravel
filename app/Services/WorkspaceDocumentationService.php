<?php

namespace App\Services;

use App\Models\Organization;
use App\Support\WorkspaceOrganization;

/**
 * Single structured source of truth for /workspace/help and downloadable Owner/Staff PDF guidelines.
 */
final class WorkspaceDocumentationService
{
    public const DOCS_VERSION = 'v5.0.0';

    public const LAST_UPDATED = 'December 29, 2026';

    public function __construct(
        private readonly ModuleAccessService $modules,
    ) {}

    /**
     * Build the full structured documentation payload tailored to an organization's preset and settings.
     *
     * @return array<string, mixed>
     */
    public function buildForOrganization(Organization $organization, bool $forOwner = true): array
    {
        $labels = WorkspaceOrganization::labelsFor($organization);
        $acceptsPayers = (bool) $organization->accepts_third_party_payers;
        $retailInventoryActive = $this->modules->isActive($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY);
        $counterCheckoutActive = $this->modules->isActive($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT);
        $communicationLogActive = $this->modules->isActive($organization, ModuleAccessService::MODULE_COMMUNICATION_LOG);
        $client = $labels['client'];
        $clients = $labels['clients'];
        $clientLower = strtolower($client);
        $clientsLower = strtolower($clients);
        $record = $labels['serviceRecord'];
        $records = $labels['serviceRecords'];
        $recordLower = strtolower($record);
        $recordsLower = strtolower($records);
        $receivables = $labels['receivables'];
        $provider = $labels['provider'];
        $providerLower = strtolower($provider);
        $orgLabel = $labels['organization'];

        $workflow = $this->workflowSteps($client, $clientLower, $record, $records, $recordLower, $receivables, $providerLower, $acceptsPayers, $counterCheckoutActive);
        $onlineBookingWorkflow = $this->onlineBookingWorkflow($clientLower, $clientsLower);
        $statusGroups = $this->statusGroups($client, $clientLower, $record, $recordLower, $receivables, $acceptsPayers, $retailInventoryActive, $counterCheckoutActive, $communicationLogActive);
        $pages = $this->pageGuides($client, $clients, $clientLower, $clientsLower, $record, $records, $recordLower, $recordsLower, $receivables, $provider, $orgLabel, $acceptsPayers, $retailInventoryActive, $counterCheckoutActive, $communicationLogActive, $forOwner);
        $permissionsMatrix = $this->permissionsMatrix($clients, $records, $receivables, $acceptsPayers, $retailInventoryActive, $counterCheckoutActive, $communicationLogActive);
        $faqs = $this->faqs($clientLower, $clientsLower, $record, $recordLower, $receivables, $acceptsPayers, $retailInventoryActive, $counterCheckoutActive, $communicationLogActive, $forOwner);
        $checklists = $this->checklists($clientLower, $clientsLower, $record, $recordLower, $receivables, $acceptsPayers, $retailInventoryActive, $counterCheckoutActive, $communicationLogActive);

        return [
            'docs_version' => self::DOCS_VERSION,
            'last_updated' => self::LAST_UPDATED,
            'organization_name' => $organization->name,
            'timezone' => $organization->timezone ?: 'Asia/Manila',
            'accepts_third_party_payers' => $acceptsPayers,
            'retail_inventory_active' => $retailInventoryActive,
            'counter_checkout_active' => $counterCheckoutActive,
            'communication_log_active' => $communicationLogActive,
            'eopt_notice' => CounterCheckoutService::EOPT_NOTICE,
            'eopt_summary' => CounterCheckoutService::EOPT_SUB_NOTICE,
            'labels' => $labels,
            'workflow' => $workflow,
            'online_booking_workflow' => $onlineBookingWorkflow,
            'status_groups' => $statusGroups,
            'pages' => $pages,
            'permissions_matrix' => $permissionsMatrix,
            'faqs' => $faqs,
            'owner_checklist' => $checklists['owner'],
            'staff_checklist' => $checklists['staff'],
        ];
    }

    /**
     * @return list<array{step: int, title: string, page: string, audience: string, summary: string, actions: list<string>}>
     */
    private function workflowSteps(
        string $client,
        string $clientLower,
        string $record,
        string $records,
        string $recordLower,
        string $receivables,
        string $providerLower,
        bool $acceptsPayers,
        bool $counterCheckoutActive,
    ): array {
        $paymentActions = [
            'Open the '.$clientLower.'\'s Quick-View Drawer and click + Collect Payment in place (no page redirect), or use Finance → Payment Ledger.',
            'Choose the payment method (Cash, GCash, Card, Bank Transfer'
                .($acceptsPayers ? ', or HMO / Third-Party).' : ').'),
            'When linked to a '.$recordLower.', Folix automatically pre-fills the remaining balance if the Amount field is blank.',
            'For partial or installment payments, enter the amount received today; the remaining Balance Due updates automatically on the '.$clientLower.' profile.',
        ];

        if ($counterCheckoutActive) {
            $paymentActions[] = 'When checking out retail products alongside an unpaid '.$recordLower.', use Retail → Counter Checkout to ring everything in one cart with split payments (Cash + GCash/Card) and automatic balance settlement.';
        }

        if ($acceptsPayers) {
            $paymentActions[] = 'For HMO / third-party claims, save the payment as Pending with the payer name and approval/LOA reference. It automatically appears in '.$receivables.' for later batch confirmation.';
        }

        return [
            [
                'step' => 1,
                'title' => 'Share the Intake QR Code or Public Link',
                'page' => 'Dashboard / Clients / Intake Forms',
                'audience' => 'Owner & Staff',
                'summary' => "Let arriving {$clientLower}s fill out their details and sign the RA 10173 Data Privacy Consent form on their phone or waiting-room tablet.",
                'actions' => [
                    'Open the QR Code dialog from the Dashboard, Clients directory, or Intake Forms page.',
                    'Let the '.$clientLower.' scan the printed desk QR or tap the copied public link.',
                    'Phone fields automatically format Philippine mobile numbers (+63 917 000 0000).',
                ],
            ],
            [
                'step' => 2,
                'title' => 'Review & Link in the Intake Queue',
                'page' => 'Operations → Intake Queue',
                'audience' => 'Owner & Staff',
                'summary' => 'Every submitted public form arrives in the Intake Queue waiting to be linked to an existing or brand-new profile.',
                'actions' => [
                    'Open the submission drawer to verify contact details and view the captured signature.',
                    'Click Link to Existing or Create & Link New '.$client.'. You stay in the Intake Queue with a quick Open Profile toast button.',
                    'Optionally tick Add to Today\'s Queue (Walk-In) or attach directly to an unlinked appointment scheduled for today.',
                ],
            ],
            [
                'step' => 3,
                'title' => 'Manage Arrival in Appointments',
                'page' => 'Operations → Appointments',
                'audience' => 'Owner & Staff',
                'summary' => 'Track scheduled bookings and walk-ins across Day, Week, and From Today views in your workspace timezone.',
                'actions' => [
                    'Click Check In when the '.$clientLower.' arrives (undo is available if clicked by mistake), then Start when the session begins.',
                    'Link online booking requests or unlinked walk-ins to an existing '.$clientLower.', a new profile, or a recent check-in from the last 48 hours.',
                    'Watch for the amber overlap warning card (soft override) when scheduling over an existing appointment or pending online request, and the No Intake Form badge on checked-in/in-progress rows.',
                    'Click Log '.$record.' to jump straight to the '.$clientLower.'\'s profile with the service and assigned '.$providerLower.' pre-filled.',
                ],
            ],
            [
                'step' => 4,
                'title' => "Log the {$record}",
                'page' => "Operations → {$records} / {$client} Quick-View Drawer",
                'audience' => 'Owner & Staff',
                'summary' => "Record what was performed, assign the {$providerLower}, set pricing, and schedule the next follow-up directly in place without leaving your current screen.",
                'actions' => [
                    'Click any '.$clientLower.' row to open the Quick-View Drawer and click + Log '.$record.', or use Operations → '.$records.' (zero redirect).',
                    'Selecting a Service Catalog item auto-fills Title, Billed Amount, default Summary, Detailed Notes, and Follow-up date/note (click any pre-filled field to select-all for fast editing).',
                    'Saving a '.$record.' launched from an appointment automatically links it and marks the appointment Completed.',
                ],
            ],
            [
                'step' => 5,
                'title' => 'Record Payment (Full, Partial, or Pending)',
                'page' => $counterCheckoutActive
                    ? "Retail → Counter Checkout / {$client} Quick-View Drawer / Payment Ledger"
                    : "Operations → {$client} Quick-View Drawer / Finance → Payment Ledger",
                'audience' => 'Owner & Staff',
                'summary' => 'Log payments safely with built-in overpayment and already-paid guardrails.',
                'actions' => $paymentActions,
            ],
            [
                'step' => 6,
                'title' => 'Send Visit Summary & Close Out',
                'page' => "Operations → {$client} Profile / {$records}",
                'audience' => 'Owner & Staff',
                'summary' => 'Share a clean summary or supplementary acknowledgment slip with the '.$clientLower.' via email or chat, print records, and track follow-ups.',
                'actions' => [
                    'Click Send Summary on any '.$record.' to send by Email or switch to Messenger / Viber to copy a ready-made text message.',
                    'Include Detailed Notes is OFF by default so internal notes stay private unless you explicitly toggle it on.',
                    'Send or print Acknowledgment Receipts and supplementary Order Slips (A5, Thermal 80mm, or 58mm) bearing the notice: "'.CounterCheckoutService::EOPT_NOTICE.'"',
                    'Monitor overdue and due-today reminders inside Operations → Follow-Ups.',
                ],
            ],
        ];
    }

    /**
     * @return list<array{module: string, items: list<array{label: string, variant: string, meaning: string, next_action: string}>}>
     */
    private function statusGroups(
        string $client,
        string $clientLower,
        string $record,
        string $recordLower,
        string $receivables,
        bool $acceptsPayers,
        bool $retailInventoryActive,
        bool $counterCheckoutActive,
        bool $communicationLogActive,
    ): array {
        $groups = [
            [
                'module' => 'Appointments',
                'items' => [
                    ['label' => 'Scheduled', 'variant' => 'info', 'meaning' => 'Booked in advance and awaiting arrival.', 'next_action' => 'Click Check In when the '.$clientLower.' arrives, or Edit/Cancel if plans change.'],
                    ['label' => 'Checked In', 'variant' => 'warning', 'meaning' => 'The '.$clientLower.' has arrived and is waiting.', 'next_action' => 'Verify signed intake, then click Start when ready (or Undo Check-In if accidental).'],
                    ['label' => 'In Progress', 'variant' => 'warning', 'meaning' => 'Session is currently underway.', 'next_action' => 'Click Log '.$record.' to record the visit and auto-complete the appointment.'],
                    ['label' => 'Completed', 'variant' => 'success', 'meaning' => 'Visit finished (or linked to a '.$recordLower.').', 'next_action' => 'No action needed; confirm payment and follow-up date on the '.$clientLower.' profile.'],
                    ['label' => 'Cancelled', 'variant' => 'danger', 'meaning' => 'Booking was cancelled before completion.', 'next_action' => 'Book a new slot if rescheduled. Owners can revert recent cancellations in Activity Log.'],
                    ['label' => 'No-Show', 'variant' => 'outline', 'meaning' => 'The '.$clientLower.' did not arrive for their booking.', 'next_action' => 'Follow up to reschedule if needed.'],
                    ['label' => 'Past due', 'variant' => 'warning', 'meaning' => 'Separate indicator shown beside Scheduled when an appointment is past its end time plus grace window and still needs closing out.', 'next_action' => 'Mark Completed, No-Show, Cancelled, or Reschedule in one click. Missed appointments are never auto-marked No-Show.'],
                    ['label' => 'Walk-In', 'variant' => 'secondary', 'meaning' => 'Booking type for unscheduled same-day arrivals.', 'next_action' => 'Ensure a profile is linked and signed intake is on file.'],
                    ['label' => 'No Intake Form', 'variant' => 'warning', 'meaning' => 'No signed RA 10173 intake/consent form is linked to this '.$clientLower.' yet.', 'next_action' => 'Have the '.$clientLower.' scan your Intake QR or link a recent submission via Link Client.'],
                ],
            ],
            [
                'module' => 'Online Booking',
                'items' => [
                    ['label' => 'Pending', 'variant' => 'warning', 'meaning' => 'Online booking request awaiting front-desk review before it becomes a scheduled appointment.', 'next_action' => 'Click Confirm to add it to Appointments, Reschedule to offer another time, or Decline with a quick reply.'],
                    ['label' => 'Confirmed', 'variant' => 'success', 'meaning' => 'Approved booking (or Instant Confirm) linked to an Appointment on your schedule.', 'next_action' => 'Copy the ready-made confirmation reply or send the client their calendar invite.'],
                    ['label' => 'Rescheduled', 'variant' => 'info', 'meaning' => 'Booking moved to a new date and time with the linked Appointment updated automatically.', 'next_action' => 'Share the updated reply snippet so the '.$clientLower.' confirms the new slot.'],
                    ['label' => 'Expired', 'variant' => 'danger', 'meaning' => 'Unanswered Pending booking request passed its scheduled end time plus grace period and released the slot.', 'next_action' => 'Use Reschedule or copy the follow-up reply to invite the '.$clientLower.' to book a new slot.'],
                    ['label' => 'Needs rescheduling', 'variant' => 'warning', 'meaning' => 'Separate indicator shown beside Expired requests so your team can follow up with a new time option.', 'next_action' => 'Reschedule to a fresh open slot or decline with a polite note.'],
                    ['label' => 'Past due', 'variant' => 'warning', 'meaning' => 'Separate indicator shown beside Confirmed or Rescheduled bookings that have passed their window without closeout.', 'next_action' => 'Mark Completed, Mark No-Show, or Reschedule. Confirmed bookings are never auto-marked No-Show.'],
                    ['label' => 'Overlap', 'variant' => 'danger', 'meaning' => 'Hard schedule conflict where a pending request directly overlaps an existing appointment or another pending request.', 'next_action' => 'Reschedule before confirming unless overlapping bookings are intentionally allowed.'],
                    ['label' => 'Buffer gap', 'variant' => 'warning', 'meaning' => 'Timing proximity warning where a pending request sits inside your configured turnaround buffer minutes.', 'next_action' => 'Leave space for prep/cleanup or reschedule if your team needs the full gap.'],
                    ['label' => 'Declined', 'variant' => 'danger', 'meaning' => 'Request could not be accommodated; any linked scheduled appointment is cancelled and the slot opens back up.', 'next_action' => 'Share the decline reply link so the '.$clientLower.' can pick another open slot.'],
                ],
            ],
            [
                'module' => 'Intake Queue',
                'items' => [
                    ['label' => 'Needs Linking', 'variant' => 'warning', 'meaning' => 'Public intake submission is saved and signed, but not yet attached to a '.$clientLower.' profile.', 'next_action' => 'Click Inspect / Link Existing or Create & Link '.$client.'.'],
                    ['label' => 'Linked', 'variant' => 'success', 'meaning' => 'Submission is permanently attached to a '.$clientLower.' profile.', 'next_action' => 'View or print the signed consent copy anytime from the '.$clientLower.' profile.'],
                ],
            ],
            [
                'module' => "{$client}s & {$record}s",
                'items' => [
                    ['label' => 'Active', 'variant' => 'success', 'meaning' => 'Profile appears in default searches, booking pickers, and directories.', 'next_action' => 'Use normally for bookings, '.$recordLower.'s, and payments.'],
                    ['label' => 'Archived', 'variant' => 'outline', 'meaning' => 'Hidden from active pickers while preserving all historical records and signed forms.', 'next_action' => 'Restore anytime from the '.$clientLower.' profile if they return.'],
                    ['label' => 'Paid', 'variant' => 'success', 'meaning' => 'Confirmed payments cover the full billed amount (Balance Due is ₱0.00).', 'next_action' => 'Send summary or print receipt-style summary if requested.'],
                    ['label' => 'Partial', 'variant' => 'warning', 'meaning' => 'Some confirmed payment received, but a balance remains open.', 'next_action' => 'Record the next installment when paid; balance auto-updates.'],
                    ['label' => 'Unpaid', 'variant' => 'danger', 'meaning' => 'Billed amount is greater than zero with no confirmed payment yet.', 'next_action' => 'Record payment or confirm a pending payment once funds arrive.'],
                    ['label' => 'No Charge', 'variant' => 'outline', 'meaning' => 'Billed amount is blank or ₱0.00 (complimentary / follow-up visit).', 'next_action' => 'No payment needed.'],
                    ['label' => 'Sent', 'variant' => 'secondary', 'meaning' => 'This '.$recordLower.' summary has already been emailed or copied for chat at least once.', 'next_action' => 'You can still resend anytime; Folix shows a non-blocking reminder before resending.'],
                ],
            ],
            [
                'module' => 'Payments'.($acceptsPayers ? " & {$receivables}" : ''),
                'items' => [
                    ['label' => 'Pending', 'variant' => 'warning', 'meaning' => 'Logged payment awaiting confirmation (e.g., pending bank verification'
                        .($acceptsPayers ? ' or open HMO/third-party claim' : '').'). Can still be edited.', 'next_action' => 'Click Edit to fix mistakes or Confirm once funds are verified.'],
                    ['label' => 'Confirmed', 'variant' => 'success', 'meaning' => 'Verified payment counted in paid totals, balances, and financial reports.', 'next_action' => 'Cannot be edited directly. Use Replace (owner) or Void & re-record if a mistake is found.'],
                    ['label' => 'Failed', 'variant' => 'danger', 'meaning' => 'Payment attempt did not go through and never counts toward paid or pending totals.', 'next_action' => 'Record a new payment once funds are actually received.'],
                    ['label' => 'Voided', 'variant' => 'danger', 'meaning' => 'Cancelled payment kept permanently for audit history. Never counts toward paid or pending totals.', 'next_action' => 'Record a corrected payment separately if funds were actually received.'],
                ],
            ],
            [
                'module' => 'Follow-Ups',
                'items' => [
                    ['label' => 'Overdue', 'variant' => 'danger', 'meaning' => 'Follow-up date is earlier than today (workspace timezone) and still incomplete.', 'next_action' => 'Contact the '.$clientLower.', book an appointment, reschedule, or click Mark Done.'],
                    ['label' => 'Due Today', 'variant' => 'warning', 'meaning' => 'Follow-up is scheduled for today.', 'next_action' => 'Reach out to confirm the visit or mark completed once addressed.'],
                    ['label' => 'Upcoming', 'variant' => 'info', 'meaning' => 'Follow-up date is in the future.', 'next_action' => 'No action needed until the date approaches.'],
                    ['label' => 'Done', 'variant' => 'success', 'meaning' => 'Follow-up has been marked completed.', 'next_action' => 'Use Undo or Activity Log Revert if marked done by mistake.'],
                ],
            ],
            [
                'module' => 'Activity Log & Support',
                'items' => [
                    ['label' => 'Revert', 'variant' => 'outline', 'meaning' => 'Available ONLY on safe operational toggles: Service Catalog archive/restore, Follow-Up completion, and non-completed Appointment status changes (when unlinked to a '.$recordLower.').', 'next_action' => 'Click Revert (Owner only) to restore the previous state and log a new audit entry.'],
                    ['label' => 'Reverted', 'variant' => 'secondary', 'meaning' => 'This entry has already been safely reverted once.', 'next_action' => 'No further action needed; check the linked reverted entry for history.'],
                    ['label' => 'via Folix Support', 'variant' => 'secondary', 'meaning' => 'Action was performed by a Folix platform admin during a transparent View As support session.', 'next_action' => 'Hover the badge to see the support admin\'s name.'],
                    ['label' => 'Tour Sample', 'variant' => 'outline', 'meaning' => 'Temporary read-only walkthrough row used inside Guided Workflows (never saved to the database).', 'next_action' => 'Click Next in the walkthrough or close the tour to make sample rows disappear immediately.'],
                ],
            ],
            [
                'module' => 'Workspace Subscription',
                'items' => [
                    ['label' => 'Pending Trial', 'variant' => 'warning', 'meaning' => 'Workspace is newly provisioned and the owner has not clicked Start Free Trial yet.', 'next_action' => 'Owner completes the Setup Wizard and starts the trial.'],
                    ['label' => 'Trialing', 'variant' => 'info', 'meaning' => 'Active free trial with full workspace access. Reminders fire at 7, 3, and 1 day remaining.', 'next_action' => 'Contact your Folix administrator before expiry to continue seamlessly.'],
                    ['label' => 'Active', 'variant' => 'success', 'meaning' => 'Workspace has active paid or pilot access.', 'next_action' => 'No action needed.'],
                    ['label' => 'Expired', 'variant' => 'danger', 'meaning' => 'Trial or subscription window ended. Workspace screens are locked, but all data remains intact.', 'next_action' => 'Contact Folix support to renew and immediately unlock access.'],
                    ['label' => 'Suspended', 'variant' => 'danger', 'meaning' => 'Workspace access is temporarily paused by an administrator.', 'next_action' => 'Contact Folix support to restore access.'],
                ],
            ],
        ];

        if ($retailInventoryActive) {
            $groups[] = [
                'module' => 'Inventory & Stock Ledger',
                'items' => [
                    ['label' => 'Stock In', 'variant' => 'success', 'meaning' => 'Incoming delivery or opening stock added to the append-only ledger.', 'next_action' => 'Review unit cost (Owner only) and verify updated stock-on-hand balance.'],
                    ['label' => 'Sale', 'variant' => 'info', 'meaning' => 'Stock automatically deducted by a completed Counter Checkout slip.', 'next_action' => 'To reverse a sale mistake, void the slip from Counter Checkout → Recent Slips.'],
                    ['label' => 'Void Restock', 'variant' => 'secondary', 'meaning' => 'Stock automatically returned to inventory when a Counter Checkout slip is voided.', 'next_action' => 'No manual adjustment needed; history remains permanently audited.'],
                    ['label' => 'Adjustment', 'variant' => 'warning', 'meaning' => 'Manual stock count reconciliation (positive or negative) recorded with a reason.', 'next_action' => 'Always enter a clear reason note during physical stock counts.'],
                    ['label' => 'Damage / Shrinkage', 'variant' => 'danger', 'meaning' => 'Damaged, expired, or lost items written off from sellable stock.', 'next_action' => 'Record the unit count and brief explanation for owner review.'],
                    ['label' => 'Low Stock', 'variant' => 'warning', 'meaning' => 'Stock on hand is at or below the product\'s reorder threshold.', 'next_action' => 'Reorder soon and log a Stock In entry when supplies arrive.'],
                ],
            ];
        }

        if ($counterCheckoutActive) {
            $groups[] = [
                'module' => 'Counter Checkout & Order Slips',
                'items' => [
                    ['label' => 'Completed', 'variant' => 'success', 'meaning' => 'Finalized slip with stock deducted and any linked service balances settled.', 'next_action' => 'Print or reprint the A5 / 58mm / 80mm supplementary Order Slip anytime.'],
                    ['label' => 'Voided', 'variant' => 'danger', 'meaning' => 'Cancelled slip preserved for audit history. Retail stock is restocked and linked service payments are reversed automatically.', 'next_action' => 'Ring up a fresh slip if the transaction should be re-entered correctly.'],
                    ['label' => 'Slip: SLIP-...', 'variant' => 'secondary', 'meaning' => 'Badge in Payment Ledger linking a payment to its parent Counter Checkout slip.', 'next_action' => 'Void from Counter Checkout → Recent Slips so stock, totals, and linked payments stay balanced.'],
                ],
            ];
        }

        if ($communicationLogActive) {
            $groups[] = [
                'module' => 'Sent Mail & Messages',
                'items' => [
                    ['label' => 'Sent', 'variant' => 'success', 'meaning' => 'Outgoing email was handed off to the mail transport (or SMS/Copy outreach was recorded).', 'next_action' => 'Inspect the Desktop / Mobile preview or plain-text copy anytime.'],
                    ['label' => 'Failed', 'variant' => 'danger', 'meaning' => 'Queued email failed to deliver (for example, a transport timeout or rejected address).', 'next_action' => 'Review the error details and resend or re-trigger from the originating screen once resolved.'],
                    ['label' => 'Redacted', 'variant' => 'warning', 'meaning' => 'Contains a sensitive password or one-time link (such as a team invite); secret values are stripped before storage.', 'next_action' => 'Resend is locked for security. Trigger a fresh invite or reset link from the original workflow if needed.'],
                    ['label' => 'SMS / Copy', 'variant' => 'info', 'meaning' => 'Client outreach launched via your device SMS app or copied for Messenger / Viber.', 'next_action' => 'Logged for history; email Resend is only available for email records.'],
                    ['label' => 'Pruned', 'variant' => 'outline', 'meaning' => 'Message body was cleared after 90 days under retention policy while delivery metadata remains intact.', 'next_action' => 'Audit timestamps and recipients remain available; resending is disabled.'],
                ],
            ];
        }

        return $groups;
    }

    /**
     * @return list<array{name: string, path: string, access: string, summary: string, highlights: list<string>}>
     */
    private function pageGuides(
        string $client,
        string $clients,
        string $clientLower,
        string $clientsLower,
        string $record,
        string $records,
        string $recordLower,
        string $recordsLower,
        string $receivables,
        string $provider,
        string $orgLabel,
        bool $acceptsPayers,
        bool $retailInventoryActive,
        bool $counterCheckoutActive,
        bool $communicationLogActive,
        bool $forOwner,
    ): array {
        $pages = [
            [
                'name' => 'Dashboard',
                'path' => 'Overview → Dashboard',
                'access' => 'Owner & Staff',
                'summary' => 'Daily overview of arrivals, follow-ups, collections, and your dismissible First Client Workflow checklist.',
                'highlights' => [
                    'Quick-action buttons for creating bookings, adding '.$clientsLower.', recording payments, and opening the Intake QR dialog.',
                    'Header Notification Bell shows unread alerts (capped at 9+) with Mark all read.',
                    'Header Search bar (Ctrl K / Cmd K) jumps instantly to '.$clientsLower.', pages, or quick actions.',
                ],
            ],
            [
                'name' => 'Appointments',
                'path' => 'Operations → Appointments',
                'access' => 'Owner & Staff',
                'summary' => 'Daily, weekly, and upcoming schedule with walk-in queue handling and 1-click '.$recordLower.' handoff.',
                'highlights' => [
                    'Switch between Day, Week, and From Today views with Prev / Today / Next and a date picker.',
                    'Filter by status, booking type (Scheduled / Walk-In), assigned '.$provider.', and live debounced search.',
                    'Link unlinked walk-ins to an existing '.$clientLower.', a new profile, or a recent intake submission (last 48 hours).',
                    'A non-blocking amber past-time warning (15-minute grace buffer in your workspace timezone) helps catch accidental AM/PM typos while still allowing legitimate walk-in backfills.',
                    'A live amber overlap warning card alerts staff when a selected time overlaps an active appointment or unlinked pending online booking request, while still allowing intentional overrides.',
                    'Closing Out Forgotten / Past Appointments: open appointments past their end time plus grace window show a separate amber Past due badge and a dismissible Needs Update review strip (with a Past Due filter). When viewing a past date, a calm past-date banner shows how many appointments remain open with Show open only and Back to Today buttons.',
                    'On past dates, Mark Completed (with a quick confirmation if over 30 days old), No-Show, Cancel, and Reschedule are surfaced directly—no need to Check In first. Check In is tucked inside More (⋯) behind a confirmation prompt so past clients are not accidentally checked into today, and retroactive check-ins stay scoped to the original appointment date so today\'s waiting queue is never polluted. Folix never auto-marks missed appointments as No-Show.',
                ],
            ],
            [
                'name' => 'Online Booking',
                'path' => 'Operations → Online Booking',
                'access' => 'Requests & Replies: Owner & Staff · Link, Hours & Settings: Owner only',
                'summary' => 'Your public mobile-first booking storefront for Facebook Page "Book Now" buttons, Instagram bios, Messenger/Viber/SMS links, and printed desk standees.',
                'highlights' => [
                    'Includes an in-app Go-Live Checklist and numbered Settings (1–6): Link & Go Live, Booking Mode, Hours, Breaks & Booking Window, Bookable Services, Slot Rules & Safety, and Missed & Expired Alerts.',
                    'Features a 7-column Sun–Sat month calendar bounded by your Max Advance Days setting in your workspace timezone.',
                    'Choose Request to Book (recommended to start) or Instant Confirm (creates the Appointment immediately). Allow overlapping bookings is OFF by default so double-bookings stay blocked unless your business has multiple chairs, rooms, or staff.',
                    'Review pending requests in a paginated table with distinct Overlap and Buffer gap warnings, 1-click SMS/Messenger/Viber reply templates, Confirm/Reschedule/Decline actions, Expired and Past due recovery actions, and intake form linking.',
                    'Includes calendar file and Google Calendar handoff for '.$clientsLower.', plus a Book Online QR Studio desk card preset.',
                ],
            ],
            [
                'name' => 'Intake Queue',
                'path' => 'Operations → Intake Queue',
                'access' => 'Owner & Staff',
                'summary' => 'Inbox for submitted public intake and RA 10173 consent forms.',
                'highlights' => [
                    'Inspect answers and handwritten signatures before linking to a profile.',
                    'Supports linking directly into an unlinked appointment scheduled for today to prevent duplicate walk-in rows.',
                    'Print crisp light-mode signed consent sheets anytime.',
                ],
            ],
            [
                'name' => 'Follow-Ups',
                'path' => 'Operations → Follow-Ups',
                'access' => 'Owner & Staff',
                'summary' => 'Tracks Overdue, Due Today, Upcoming, and Completed '.$clientLower.' follow-ups.',
                'highlights' => [
                    'Mark follow-ups Done (with Undo), reschedule dates, or jump straight to the '.$clientLower.' profile.',
                    'Printable filtered follow-up call list via the Print menu.',
                ],
            ],
            [
                'name' => $clients,
                'path' => "Operations → {$clients}",
                'access' => 'Owner & Staff',
                'summary' => 'Searchable directory with the Client Quick-View Drawer, balance filters, Active/Archived views, CSV Import, and full profile printing.',
                'highlights' => [
                    'Click any row to open the Client Quick-View Drawer for instant balance status, pinned alerts, recent '.$recordsLower.', and in-place + Log '.$record.' / + Collect Payment modals without leaving the list.',
                    'CSV Import supports up to 1,000 rows (max 2 MB) with live preview and automatic duplicate detection.',
                    'Profile Print Menu provides both Full '.$client.' Profile Print and '.$client.' Payment Statement (All Payments).',
                    'Upload private attachments (JPG, PNG, WebP, or PDF, max 10 MB) on each profile.',
                ],
            ],
            [
                'name' => $records,
                'path' => "Operations → {$records}",
                'access' => 'Owner & Staff',
                'summary' => 'Chronological log of all completed visits with fast in-place creation and quick-view drawers.',
                'highlights' => [
                    'Click + Log '.$record.' to record a visit right on the page (zero redirect), or click a row to inspect details and launch the '.$clientLower.'\'s Quick-View Drawer.',
                    'Quick Send Summary icon opens Email and Messenger / Viber copy options right from the table.',
                    'Filter by search, date, or '.$provider.', and toggle Dense rows, Rows per page (10/25/50/100), or Bulk Print.',
                ],
            ],
            [
                'name' => 'Payment Ledger',
                'path' => 'Finance → Payment Ledger',
                'access' => 'Owner & Staff (Void/Replace: Owner only)',
                'summary' => 'Complete record of confirmed, pending, and voided payments with CSV export and printing.',
                'highlights' => [
                    'Smart Auto-Fill populates remaining balance on blank Amount fields.',
                    'Built-in non-blocking warnings alert you for Already Paid or Pending-aware Overpayment totals.',
                    'Payments collected through Counter Checkout display a Slip: SLIP-... badge; Void Governance locks direct Void/Replace here so you must void the parent slip from Counter Checkout → Recent Slips to keep stock and totals reconciled.',
                ],
            ],
        ];

        if ($acceptsPayers) {
            $pages[] = [
                'name' => $receivables,
                'path' => "Finance → {$receivables}",
                'access' => 'Owner & Staff',
                'summary' => 'Tracks pending third-party / HMO claims grouped by payer with aging indicators.',
                'highlights' => [
                    'Click any payer summary card to filter claims below.',
                    'Update LOA / approval references inline without voiding the payment.',
                    'Select multiple pending claims to Batch Confirm Payout in one step (with Undo support).',
                ],
            ];
        }

        if ($retailInventoryActive) {
            $pages[] = [
                'name' => 'Retail Inventory & Stock Ledger',
                'path' => 'Retail → Inventory',
                'access' => 'View & Stock-In: Owner & Staff · Cost/Margin & Pricing: Owner only',
                'summary' => 'Manage sellable retail products with optional photos, SKU/barcode lookup, low-stock alerts, and an append-only stock ledger.',
                'highlights' => [
                    'Upload optional private product photos (JPG, PNG, or WebP) displayed across Inventory cards, detail drawer, and Counter Checkout.',
                    'Stock quantities are strictly ledger-driven (Stock In, Adjustment, Damage / Shrinkage, Sale, and Void Restock) — stock can never be silently overwritten.',
                    'Plug-and-play USB HID barcode scanners work directly in search and stock lookup fields.',
                    'Click any product row to open the Product History drawer, review every stock movement, and monitor Low Stock thresholds. Cost price and profit margins remain Owner-only everywhere, including server-side masking on the Offline Desktop Terminal.',
                ],
            ];
        }

        if ($counterCheckoutActive) {
            $pages[] = [
                'name' => 'Counter Checkout & Order Slips',
                'path' => 'Retail → Counter Checkout',
                'access' => 'Checkout & Reprint: Owner & Staff · Void Slip: Owner only',
                'summary' => 'Ring up retail products and settle unpaid '.$recordsLower.' in one unified counter cart with split payments and light-mode slips.',
                'highlights' => [
                    'Add products by search, tap, or USB barcode scanner (press Enter to add immediately) alongside an existing unpaid '.$recordLower.' without double-discounting.',
                    'PH Senior Citizen / PWD discounts and 12% VAT exemption apply strictly to eligible retail items; pre-discounted '.$recordsLower.' keep their original net balance untouched.',
                    'Accept split payments across Cash, GCash, Card, Bank Transfer, and HMO / Payer (when enabled), with automatic change calculation.',
                    'Prints crisp light-mode A5, Thermal 80mm, and Thermal 58mm supplementary Order Slips carrying the mandatory BIR EOPT notice: "'.CounterCheckoutService::EOPT_NOTICE.'"',
                    'Void Governance: voiding a slip in Recent Slips automatically restocks retail items and reverses linked service payments in one audited step.',
                ],
            ];
        }

        $pages[] = [
            'name' => 'Service Catalog',
            'path' => 'Finance → Service Catalog',
            'access' => 'View: Owner & Staff · Edit/Import/Archive: Owner only',
            'summary' => 'Standard services, default prices, durations, and optional '.$recordLower.' auto-fill templates.',
            'highlights' => [
                'Pre-fill default Summary, Detailed Notes, Follow-up Days (1–730), and Follow-up Note to save front-desk typing.',
                'Owners can import price lists via CSV (max 2 MB, 1,000 rows).',
            ],
        ];

        if ($forOwner) {
            $pages[] = [
                'name' => 'Reports',
                'path' => 'Finance → Reports',
                'access' => 'Owner only',
                'summary' => 'Financial close-out summaries by date range, payment method, and status with Print/PDF and CSV export.',
                'highlights' => [
                    'Monthly Report alerts deep-link straight to the previous calendar month ready for 1-click Print / Save PDF.',
                    'When retail modules are active (or historical slips exist), Reports automatically break down Service vs. Retail revenue, Completed vs. Voided slips, Top-Selling Retail Products, and Owner-only COGS, Gross Profit, and Margin %.',
                ],
            ];
            $pages[] = [
                'name' => 'Intake Forms',
                'path' => 'Administration → Intake Forms',
                'access' => 'Owner only',
                'summary' => 'Visual builder with collapsible accordion sections, versioning, consent text, and permanent QR codes.',
                'highlights' => [
                    'Publishing a new version keeps your permanent public QR code working and never alters historical signed forms.',
                ],
            ];
            $pages[] = [
                'name' => 'Activity Log',
                'path' => 'Administration → Activity Log',
                'access' => 'Owner only',
                'summary' => 'Tamper-evident RA 10173 audit trail showing who did what, when, and optional safe Revert controls.',
                'highlights' => [
                    'Sensitive intake answers, raw signatures, and invite tokens are never written to the log.',
                    'Filter by Category (including Support / View As) and Actor.',
                ],
            ];
        }

        $pages[] = [
            'name' => 'Notifications Inbox',
            'path' => 'Header Bell → View all notifications',
            'access' => 'Owner & Staff',
            'summary' => 'Full history of workspace alerts with All / Unread tabs, Mark all as read, and Clear read.',
            'highlights' => [
                'Automated schedules (Asia/Manila): Trial reminders & Follow-Up digest daily at 08:00, Aged receivables Mondays at 08:15, Monthly report on the 1st at 08:30.',
            ],
        ];

        $pages[] = [
            'name' => 'Settings (Profile, Security, Appearance, Notifications'
                .($forOwner ? ', Organization, Modules & Add-Ons, Team / Staff' : '').')',
            'path' => 'Administration → Settings',
            'access' => $forOwner ? 'Personal tabs: All · Organization, Modules & Team: Owner only' : 'Owner & Staff (personal settings)',
            'summary' => 'Configure account details, password/2FA, 12-hour shift sessions, Light/Dark/System theme, Content Width (Standard / Wide / Full Width), and alert preferences.',
            'highlights' => [
                'Shift-friendly security: idle sessions last 12 hours to reduce mid-shift sign-outs. Remember Me (30 days) is unchecked by default — use it on personal devices only, never on shared front-desk PCs.',
                'Settings → Notifications includes a Send Test Notification button (rate-limited to 5 per minute) to test bell and email delivery.',
                $forOwner
                    ? "Settings → Organization controls {$orgLabel} Logo (PNG/JPG/WebP up to 2 MB, or SVG up to 512 KB), Slogan visibility toggles, Address, Contact Email, HMO / Third-Party Payers, and the VAT-Registered (12% VAT) toggle for automatic SC/PWD VAT exemption."
                    : 'Contact your workspace owner if business branding, timezone, or team permissions need updating.',
            ],
        ];

        $pages[] = [
            'name' => 'Modules & Add-Ons',
            'path' => 'Settings → Modules & Add-Ons',
            'access' => 'Owner only',
            'summary' => 'Enable optional industry modules included with your workspace and manage entitled Pro Add-Ons.',
            'highlights' => [
                'Optional Modules (Included): toggle Dental FDI Charting & Clinical Fields, HMO & Third-Party Payer Receivables, and Sent Mail & Messages anytime with zero data loss.',
                'Pro Add-Ons: activate entitled modules such as Retail Inventory & Stock Ledger, Counter Checkout & Order Slips, and Offline Desktop Terminal. When active, Retail appears directly below Overview in the sidebar.',
                'Module dependency: Counter Checkout requires Retail Inventory to be active. Turning off Retail Inventory automatically disables Counter Checkout while keeping all past slips and ledger history safe.',
            ],
        ];

        if ($communicationLogActive) {
            $pages[] = [
                'name' => 'Sent Mail & Messages',
                'path' => 'Administration → Sent Mail',
                'access' => 'Owner: All workspace categories · Staff: Client-facing categories only',
                'summary' => 'Searchable 3-pane read-only outbox for inspecting reminders, follow-ups, visit summaries, acknowledgment receipts, and delivery failures.',
                'highlights' => [
                    'Filter by All Sent, Failed (with live count badge), or category, and search by recipient, subject, or excerpt. Staff see Reminders, Follow-Ups, Billing & Receipts, and General only; Team & Onboarding emails remain Owner-only.',
                    'Preview rendered HTML emails in a sandboxed light-mode frame with Desktop (600px) and Mobile (375px) toggles, or switch to Plain Text & Info to inspect full delivery metadata.',
                    'Safely resend eligible non-sensitive emails with confirmation and full lineage tracking. Passwords and one-time links are automatically redacted before storage and blocked from resending.',
                    'Email bodies are automatically pruned after 90 days to protect privacy while retaining timestamps, recipients, and status metadata for auditing.',
                ],
            ];
        }

        $pages[] = [
            'name' => 'Client Messaging (Email, SMS & Messenger)',
            'path' => 'Appointments · Follow-Ups · Payment Ledger · '.$clients,
            'access' => 'Owner & Staff',
            'summary' => 'One shared messaging dialog for sending visit summaries, reminders, rebook notes, and acknowledgment receipts.',
            'highlights' => [
                'Choose Send Email, Send via SMS (opens your device SMS app with pre-filled text), or Copy for Messenger / Viber.',
                'Duplicate-send warnings appear automatically when a message or receipt was recently sent.',
                'For client privacy (RA 10173), bulk SMS uses a 1-by-1 step-through queue instead of exposing group recipient lists.',
            ],
        ];

        $pages[] = [
            'name' => 'Reminders, Rebooking & Retention',
            'path' => 'Operations → Appointments & Follow-Ups',
            'access' => 'Owner & Staff',
            'summary' => 'Keep schedules full with Tomorrow filters, single or bulk reminders, and 1-click rebooking.',
            'highlights' => [
                'Use the Tomorrow filter in Appointments to pull up next-day visits and send single or bulk reminders.',
                'Bulk Follow-Up reminders warn when selected rows mix Overdue, Due Today, and Upcoming buckets, and automatically skip Completed records.',
                'Marking an appointment No-Show or Cancelled prompts a 1-click Rebook message. Saving a '.$recordLower.' with a follow-up date offers a 1-click Book Appointment button pre-filled for that date.',
            ],
        ];

        $pages[] = [
            'name' => 'Discounts & SC / PWD Calculator',
            'path' => 'Operations → '.$clients.' → Log '.$record,
            'access' => 'Owner & Staff',
            'summary' => 'Apply one discount per transaction with exact server-side rounding and historical immutability.',
            'highlights' => [
                'Supports Fixed Amount (₱), Percentage (%), Senior Citizen (20% — RA 9994), and PWD (20% — RA 10754), with optional OSCA/PWD ID # or promo note.',
                'When VAT-Registered is enabled in Organization Settings, Folix removes 12% VAT first before applying the 20% SC/PWD discount. Non-VAT workspaces apply a straight 20% discount.',
                'Net Payable drives balances, payment auto-fill, overpayment checks, statements, and revenue totals. Changing VAT status later never alters past saved records.',
            ],
        ];

        $pages[] = [
            'name' => 'Payment Acknowledgment Receipts',
            'path' => 'Finance → Payment Ledger · '.$client.' Profile',
            'access' => 'Owner & Staff (Confirmed payments only)',
            'summary' => 'Send or print clean Acknowledgment Receipts for confirmed payments in A5 or thermal POS formats.',
            'highlights' => [
                'Available exclusively for Confirmed payments (Pending, Failed, and Voided entries cannot generate receipts).',
                'Supports light-mode A5 / Standard, Thermal 80mm, and Thermal 58mm print layouts, including SC/PWD discount breakdown and remaining balance.',
                'Includes the BIR EOPT notice: supplementary proof of payment only — not an Official BIR Sales/Service Invoice and not valid for claiming input tax.',
            ],
        ];

        $pages[] = [
            'name' => 'Pinned Client Alerts',
            'path' => 'Operations → '.$clients.' · Appointments · '.$record.' Form',
            'access' => 'Owner & Staff',
            'summary' => 'Pin allergies, medical precautions, handling notes, or skin sensitivities so staff never miss critical flags.',
            'highlights' => [
                'Add, edit, or clear alerts directly on the '.$client.' Profile (max 1,000 characters; blank values clear the banner automatically).',
                'Surfaces as a clear amber banner on the '.$client.' Profile, Appointments rows & edit modal, New '.$record.' form, and Full '.$client.' Profile Print.',
            ],
        ];

        $pages[] = [
            'name' => 'Private Visit Photos & PDF Attachments',
            'path' => 'Operations → '.$clients.' → '.$record.' Cards',
            'access' => 'Owner & Staff',
            'summary' => 'Attach before/after photos, X-rays, or lab PDFs securely under authenticated private storage (RA 10173).',
            'highlights' => [
                'Supports up to 5 files per '.$recordLower.' (JPG, PNG, WebP, or PDF; max 10 MB per file).',
                'Includes a direct Take Photo button on phones and tablets, a responsive lightbox with Previous/Next navigation, Download, and confirmed Delete.',
                'Files are stored strictly on private disk and streamed only to authorized members of your workspace — never exposed via public URLs.',
            ],
        ];

        $pages[] = [
            'name' => 'QR Studio',
            'path' => 'Operations → QR Studio',
            'access' => 'View & Print: Owner & Staff · Create/Edit/Delete: Owner only',
            'summary' => 'Design and print branded A6, A5, or A4 desk standees for your permanent Intake Form, Book Online link, Payment / QRPh, Website / Review Link, Guest Wi-Fi, and Custom QR codes.',
            'highlights' => [
                'Permanent auto-synced Intake Form QR card is always ready and cannot be deleted.',
                'Upload-to-Regenerate QR reads an existing GCash, Maya, BPI, QRPh, or any QR screenshot directly in your browser (the screenshot is never uploaded) and generates a crisp printable standee without altering payment details.',
                'Customize optional title, badge label, toggleable badge/accent bar/business details, logo placement (Top Center, Top Left, Center Inside QR, Header + Center QR, Hidden), optional per-card custom logo (PNG/JPG/WebP up to 2 MB, or SVG up to 512 KB), PNG download, and light-mode print sizes (A6 Desk Standee, A5 Counter Card, A4 Wall Poster).',
            ],
        ];

        $tourCount = 8 + ($retailInventoryActive ? 1 : 0) + ($counterCheckoutActive ? 1 : 0);
        $tourNames = [
            'Receive a '.$client,
            'Set Up & Run Online Booking',
            'Record & Manage Payments',
            'Create & Print Desk QR Cards',
            'Set Up Service Catalog & Auto-Fill',
            'Daily & Monthly Close-Out',
            'Workspace Setup, Forms & Team',
            'Reminders & Retention',
        ];
        if ($retailInventoryActive) {
            $tourNames[] = 'Manage Retail Inventory & Stock';
        }
        if ($counterCheckoutActive) {
            $tourNames[] = 'Run Counter Checkout & Order Slips';
        }

        $pages[] = [
            'name' => 'Guided Workflows',
            'path' => 'Resources → Workflows',
            'access' => 'Owner & Staff',
            'summary' => "Role-filtered interactive step-by-step walkthroughs ({$tourCount} tours) across real workspace screens so owners and new staff learn quickly.",
            'highlights' => [
                "Covers all {$tourCount} role-filtered tours: ".implode(', ', $tourNames).'.',
                'Uses temporary read-only Tour Sample rows (Maria Santos) and a read-only Sample '.$client.' Preview—never modifies real records and disappears immediately when closed.',
            ],
        ];

        $pages[] = [
            'name' => 'Table Controls & Quick Search',
            'path' => 'Header & Every Table',
            'access' => 'Owner & Staff',
            'summary' => 'Consistent speed controls available across every paginated directory and ledger.',
            'highlights' => [
                'Debounced search (300ms) updates tables automatically with active filter chips and Clear all.',
                'Multi-field forms, CSV imports, and messaging composers open in responsive slide-over drawers so editing stays comfortable on both desktop and mobile phones.',
                'Footer controls: Dense row switch (saved in your browser) and Rows per page (10, 25, 50, or 100).',
                'Print menu: Print current page, selected rows (floating selection bar), or all filtered rows.',
                'Press Ctrl + K (Windows/Linux) or Cmd + K (macOS) from any screen to search '.$clientsLower.', jump pages, or trigger quick actions.',
            ],
        ];

        return $pages;
    }

    /**
     * @return list<array{capability: string, owner: string, staff: string}>
     */
    private function permissionsMatrix(
        string $clients,
        string $records,
        string $receivables,
        bool $acceptsPayers,
        bool $retailInventoryActive,
        bool $counterCheckoutActive,
        bool $communicationLogActive,
    ): array {
        $rows = [
            ['capability' => 'Dashboard, Quick Search (Ctrl/Cmd+K), Notification Bell & Inbox', 'owner' => 'Full Access', 'staff' => 'Full Access'],
            ['capability' => 'Appointments (view, create, edit, check in/out, link client)', 'owner' => 'Full Access', 'staff' => 'Full Access'],
            ['capability' => 'Online Booking (review requests, confirm, reschedule, decline, copy replies)', 'owner' => 'Full Access', 'staff' => 'Full Access'],
            ['capability' => 'Online Booking (toggle live link, slug, hours, overlap rules & bookable services)', 'owner' => 'Allowed', 'staff' => 'Owner Only'],
            ['capability' => 'Intake Queue (review, link/create '.$clients.', print consent)', 'owner' => 'Full Access', 'staff' => 'Full Access'],
            ['capability' => 'QR Studio (view & print desk QR cards)', 'owner' => 'Allowed', 'staff' => 'Allowed'],
            ['capability' => 'QR Studio (create, edit, upload custom logo, delete cards)', 'owner' => 'Allowed', 'staff' => 'Owner Only'],
            ['capability' => 'Guided Workflows (interactive walkthroughs & sample preview)', 'owner' => 'Allowed', 'staff' => 'Allowed (Staff Workflows)'],
            ['capability' => $clients.' (view, create, edit, archive/restore, CSV import, print)', 'owner' => 'Full Access', 'staff' => 'Full Access'],
            ['capability' => 'Private Attachments (upload & view)', 'owner' => 'Full Access', 'staff' => 'Full Access'],
            ['capability' => 'Private Attachments (delete)', 'owner' => 'Allowed', 'staff' => 'Owner Only'],
            ['capability' => $records.' (log, revise, send summary, print, follow-ups)', 'owner' => 'Full Access', 'staff' => 'Full Access'],
            ['capability' => 'Payments (create, edit pending, confirm)', 'owner' => 'Allowed', 'staff' => 'Allowed'],
            ['capability' => 'Payments (void or replace confirmed payments)', 'owner' => 'Allowed', 'staff' => 'Owner Only'],
        ];

        if ($acceptsPayers) {
            $rows[] = ['capability' => $receivables.' (view, update LOA ref, batch confirm/undo)', 'owner' => 'Allowed', 'staff' => 'Allowed'];
        }

        if ($retailInventoryActive) {
            $rows[] = ['capability' => 'Inventory (view catalog, record Stock In / Adjustment / Damage)', 'owner' => 'Full Access', 'staff' => 'Allowed'];
            $rows[] = ['capability' => 'Inventory (cost price, margins, create/edit/archive products)', 'owner' => 'Allowed', 'staff' => 'Owner Only'];
        }

        if ($counterCheckoutActive) {
            $rows[] = ['capability' => 'Counter Checkout (ring up cart, split payments, print Order Slips)', 'owner' => 'Full Access', 'staff' => 'Allowed'];
            $rows[] = ['capability' => 'Counter Checkout (void completed Order Slips & restock)', 'owner' => 'Allowed', 'staff' => 'Owner Only'];
        }

        if ($communicationLogActive) {
            $rows[] = ['capability' => 'Sent Mail & Messages (reminders, follow-ups, billing & safe resend)', 'owner' => 'Full Access', 'staff' => 'Allowed'];
            $rows[] = ['capability' => 'Sent Mail & Messages (team invites, onboarding & system emails)', 'owner' => 'Allowed', 'staff' => 'Owner Only'];
        }

        $rows[] = ['capability' => 'Service Catalog (view active items)', 'owner' => 'Allowed', 'staff' => 'Allowed (Read-only)'];
        $rows[] = ['capability' => 'Service Catalog (create, edit, CSV import, archive/restore)', 'owner' => 'Allowed', 'staff' => 'Owner Only'];
        $rows[] = ['capability' => 'Financial Reports (view, print/PDF, CSV export)', 'owner' => 'Allowed', 'staff' => 'Owner Only'];
        $rows[] = ['capability' => 'Intake Form Builder (edit, publish new version, close/reopen)', 'owner' => 'Allowed', 'staff' => 'Owner Only'];
        $rows[] = ['capability' => 'Activity Log (view, print, revert allowlisted actions)', 'owner' => 'Allowed', 'staff' => 'Owner Only'];
        $rows[] = ['capability' => 'Settings: Profile, Security, Appearance, Daily Bell Alerts', 'owner' => 'Allowed', 'staff' => 'Allowed'];
        $rows[] = ['capability' => 'Settings: Owner Email Alert Preferences', 'owner' => 'Allowed', 'staff' => 'Hidden / Preserved'];
        $rows[] = ['capability' => 'Settings: Organization & Branding', 'owner' => 'Allowed', 'staff' => 'Owner Only'];
        $rows[] = ['capability' => 'Settings: Modules & Add-Ons (toggle included & entitled modules)', 'owner' => 'Allowed', 'staff' => 'Owner Only'];
        $rows[] = ['capability' => 'Settings: Team / Staff Invites & Roles', 'owner' => 'Allowed', 'staff' => 'Owner Only'];
        $rows[] = ['capability' => 'Help & Docs + Staff Guidelines PDF', 'owner' => 'Allowed', 'staff' => 'Allowed'];
        $rows[] = ['capability' => 'Owner Guidelines PDF', 'owner' => 'Allowed', 'staff' => 'Owner Only'];

        return $rows;
    }

    /**
     * @return list<array{question: string, answer: string, audience: string}>
     */
    private function faqs(
        string $clientLower,
        string $clientsLower,
        string $record,
        string $recordLower,
        string $receivables,
        bool $acceptsPayers,
        bool $retailInventoryActive,
        bool $counterCheckoutActive,
        bool $communicationLogActive,
        bool $forOwner,
    ): array {
        $faqs = [
            [
                'question' => 'How do I fix a mistake on a Confirmed payment vs. a Pending payment?',
                'answer' => 'Pending payments can be edited directly via the Edit button (amount, method, payer, reference, or notes). Confirmed payments are locked to protect financial integrity—if a mistake occurred, ask an Owner to use Replace (which voids the old entry and records the corrected one in one audited step) or Void the payment with a reason and record a new one.',
                'audience' => 'both',
            ],
            [
                'question' => 'Why did I get an Overpayment or Already Paid warning — can I still record it?',
                'answer' => 'Folix warns you whenever a payment would exceed the remaining balance (including any pending payments already linked to the '.$recordLower.') or when the service is already fully paid. Both warnings are non-blocking: if you genuinely need to proceed (for example, an advance deposit or adjustment), tick the confirmation checkbox and submit.',
                'audience' => 'both',
            ],
            [
                'question' => 'A walk-in sat down without scanning our Intake QR — what should we do?',
                'answer' => 'You can add them to Appointments as a Walk-In right away so your queue stays accurate. They will display an amber No Intake Form badge while checked in or in progress. Hand them your desk QR code or tablet; once submitted, use Link Client → Match Recent Check-In (last 48 hours) to attach the signed consent form in one click.',
                'audience' => 'both',
            ],
            [
                'question' => 'If I edit and publish a new version of our Intake Form, do we need to reprint our desk QR code? Will old signed forms change?',
                'answer' => 'No. Your public Intake Form link and desk QR code are permanent and automatically serve the latest published version. Every historical signed submission permanently retains an immutable snapshot of the exact questions and consent text signed on that day.',
                'audience' => 'owner',
            ],
            [
                'question' => 'Why are Detailed Notes turned off by default when sending a '.$record.' summary?',
                'answer' => 'To protect privacy and prevent accidental sharing of internal observations, Include Detailed Notes is always OFF by default in the Send Summary dialog. Toggle it on only when you intentionally want those detailed notes included in the email or copied chat message.',
                'audience' => 'both',
            ],
            [
                'question' => 'What if a '.$clientLower.' does not have an email address — how do we send their visit summary?',
                'answer' => 'Open Send Summary on the '.$recordLower.' and switch to the Messenger / Viber tab. Click Copy Message to copy a clean formatted plain-text summary ready to paste into Messenger, Viber, or SMS. Folix also logs that the summary was shared and shows a Sent badge.',
                'audience' => 'both',
            ],
            [
                'question' => 'How do we import our existing '.$clientsLower.' or price list from Excel / Google Sheets?',
                'answer' => 'Export your spreadsheet as a CSV file (max 2 MB, up to 1,000 rows per upload). Open '.$clientsLower.' or Service Catalog, click Import CSV, download the sample template if needed, and upload your file. Folix previews valid rows, errors, and likely duplicates before you confirm.',
                'audience' => 'both',
            ],
            [
                'question' => 'Why can some Activity Log items be reverted while payments and signed forms cannot?',
                'answer' => 'For legal and financial compliance (including RA 10173), Revert is strictly allowlisted to safe operational toggles: Service Catalog archive/restore, Follow-Up completion, and non-completed Appointment status changes (only when not yet linked to a '.$recordLower.'). Payments and signed consent snapshots can never be erased or reverted.',
                'audience' => 'owner',
            ],
            [
                'question' => 'What does "via Folix Support" in the Activity Log mean?',
                'answer' => 'It indicates that action was performed by a Folix platform administrator while assisting your workspace in a temporary View As session. Hover the badge to see the support administrator\'s name. Support admins are blocked from changing passwords, 2FA, or deleting accounts during View As.',
                'audience' => 'owner',
            ],
            [
                'question' => 'How do we get our end-of-month financial report as a PDF?',
                'answer' => 'Owners receive an automated Monthly Report notification on the 1st of each month (08:30 Asia/Manila) that links straight to last month\'s date range in Reports. Click Print / Save PDF in the top corner (strictly light-mode) and choose Save as PDF in your browser print dialog.',
                'audience' => 'owner',
            ],
            [
                'question' => 'What happens to our data if our free trial expires?',
                'answer' => 'Your '.$clientsLower.', '.$recordLower.' history, payments, and signed intake forms remain completely safe and intact. Workspace screens temporarily show a Trial Expired notice until your Folix administrator extends or activates your plan.',
                'audience' => 'both',
            ],
            [
                'question' => 'How do I turn our blurry GCash, Maya, or QRPh screenshot into a clean counter standee?',
                'answer' => 'Open Operations → QR Studio, create or edit a Payment / QRPh card, and use Upload Existing QR. Folix reads the exact payment code locally inside your browser without uploading the screenshot and generates a razor-sharp printable standee. Always test-scan the printed card with your banking or e-wallet app before placing it on your counter.',
                'audience' => 'owner',
            ],
            [
                'question' => 'Why can Staff print QR cards but not edit or delete them?',
                'answer' => 'Front-desk staff can easily reprint worn standees or open Wi-Fi and Intake QRs anytime, while editing, uploading custom logos, and deleting cards remain locked to Owners so payment QR codes stay protected.',
                'audience' => 'both',
            ],
            [
                'question' => 'Do Guided Workflows create fake clients or change our real records?',
                'answer' => 'No. Sample rows for Maria Santos and the Sample '.$clientLower.' Preview are strictly temporary, read-only training data. They never save to your database and vanish the moment you close or finish the walkthrough.',
                'audience' => 'both',
            ],
            [
                'question' => 'How does Online Booking prevent double-bookings, and what is Request to Book vs. Instant Confirm?',
                'answer' => 'In Request to Book mode (recommended), incoming bookings land in Operations → Online Booking as Pending until staff confirm, reschedule, or decline them. Instant Confirm places open slots directly onto Appointments. Allow overlapping bookings is OFF by default across availability, confirmations, and reschedules — owners can turn it on in Settings → Slot & Capacity Rules only if your business accepts concurrent visits.',
                'audience' => 'both',
            ],
            [
                'question' => 'Why did I see an amber warning when saving an appointment?',
                'answer' => 'Whenever an appointment start time is more than 15 minutes in the past (in your workspace timezone), Folix shows a non-blocking amber warning to help catch accidental AM/PM typos. You can still save immediately if you are logging a legitimate earlier walk-in or past visit.',
                'audience' => 'both',
            ],
            [
                'question' => 'How do I close out forgotten or past appointments, and why is Check In inside More on past dates?',
                'answer' => 'Past-due Scheduled appointments display a separate amber Past due badge and appear under the Needs Update review strip and Past Due filter. On past dates, Folix puts Mark Completed, No-Show, Cancel, and Reschedule upfront so you can close out visits in one click without checking in first (appointments older than 30 days ask for a quick confirmation). Check In stays inside More (⋯) with a confirmation prompt to avoid accidental check-ins—and even if you do check in a past-date visit retroactively, it stays scoped to its original date so today\'s live waiting queue is never affected. Missed appointments are never auto-marked No-Show.',
                'audience' => 'both',
            ],
            [
                'question' => 'Are Folix payment receipts and Counter Checkout Order Slips official BIR Sales Invoices?',
                'answer' => 'No. Under the BIR EOPT framework, Folix generates supplementary Order / Acknowledgment Slips only — they carry the notice "'.CounterCheckoutService::EOPT_NOTICE.'" and are not a replacement for BIR-accredited Sales or Service Invoices. Continue issuing your official BIR invoices alongside Folix slips.',
                'audience' => 'both',
            ],
            [
                'question' => 'How long do login sessions stay active, and should staff tick Remember Me?',
                'answer' => 'Idle sessions stay signed in for 12 hours to avoid interruptions during a normal shift. The optional Remember Me checkbox (30 days) is unchecked by default and should only be used on personal devices — never on shared front-desk computers.',
                'audience' => 'both',
            ],
            [
                'question' => 'What is the Client Quick-View Drawer?',
                'answer' => 'Clicking a '.$clientLower.' row across key tables opens a slide-over drawer showing balance status, pinned alerts, recent '.$recordLower.' history, and in-place + Log '.$record.' and + Collect Payment buttons so staff can finish routine work without losing their place.',
                'audience' => 'both',
            ],
        ];

        if ($retailInventoryActive) {
            $faqs[] = [
                'question' => 'Why can I not edit a product\'s stock number directly?',
                'answer' => 'Stock quantities are powered by an append-only Stock Ledger so every change has a clear audit trail. Record a Stock In, Adjustment, or Damage / Shrinkage movement with a brief reason to update stock on hand safely.',
                'audience' => 'both',
            ];
        }

        if ($counterCheckoutActive) {
            $faqs[] = [
                'question' => 'Why is Void or Replace disabled on some payments in the Payment Ledger?',
                'answer' => 'Payments collected through Counter Checkout carry a Slip: SLIP-... badge and follow Void Governance. Owners must void the parent slip from Counter Checkout → Recent Slips so linked service payments, retail revenue, and inventory stock are reversed together cleanly.',
                'audience' => 'both',
            ];
        }

        if ($communicationLogActive) {
            $faqs[] = [
                'question' => 'Why is Resend disabled on some emails in Sent Mail?',
                'answer' => 'Resend is intentionally disabled for three cases: sensitive emails containing passwords or one-time links (which are redacted before storage), non-email SMS or Messenger copy records, and messages whose bodies were pruned after 90 days. Trigger a fresh email from the originating workflow if needed.',
                'audience' => 'both',
            ];
        }

        if ($acceptsPayers) {
            $faqs[] = [
                'question' => 'How do we turn '.$receivables.' / third-party payers on or off?',
                'answer' => 'Owners can toggle Accept Third-Party Payers / HMO anytime in Settings → Organization. Turning it off hides '.$receivables.' from the sidebar, search palette, and aged-receivables email preferences without deleting any past payment history.',
                'audience' => 'owner',
            ];
        } else {
            $faqs[] = [
                'question' => 'We do not see '.$receivables.' in the sidebar — can we enable it?',
                'answer' => 'Yes. Owners can turn on Accept Third-Party Payers / HMO anytime in Settings → Organization to enable payer rollups, LOA reference tracking, and batch payout confirmation.',
                'audience' => 'owner',
            ];
        }

        if (! $forOwner) {
            return array_values(array_filter(
                $faqs,
                static fn (array $faq): bool => $faq['audience'] === 'both',
            ));
        }

        return $faqs;
    }

    /**
     * @return array{owner: list<string>, staff: list<string>}
     */
    private function checklists(
        string $clientLower,
        string $clientsLower,
        string $record,
        string $recordLower,
        string $receivables,
        bool $acceptsPayers,
        bool $retailInventoryActive,
        bool $counterCheckoutActive,
        bool $communicationLogActive,
    ): array {
        $tourCount = 8 + ($retailInventoryActive ? 1 : 0) + ($counterCheckoutActive ? 1 : 0);

        $owner = [
            'Complete the Setup Wizard: choose your business type, timezone, logo (PNG/JPG/WebP up to 2 MB, or SVG up to 512 KB), slogan visibility toggles, business address, and contact email.',
            'Review Settings → Modules & Add-Ons to turn optional included modules (Dental FDI Charting, HMO & Third-Party Payers, Sent Mail & Messages) or entitled Pro Add-Ons on or off as your business evolves.',
            'Configure Service Catalog items with realistic fees, durations, and optional default Summary / Detailed Notes / Follow-Up Days to speed up daily logging.',
            'Import existing '.$clientsLower.' and price lists via CSV (preview duplicates before committing).',
            'Review and publish your public Intake Form, enable Operations → Online Booking (set hours, breaks, Max Advance Days & bookable services), then print counter standees in QR Studio (Intake, Book Online, Payment / QRPh, and Guest Wi-Fi).',
            "Use Resources → Workflows to train new front-desk staff in minutes with {$tourCount} role-filtered walkthroughs and safe read-only sample rows.",
            'Invite staff accounts in Settings → Team / Staff and verify your notification preferences in Settings → Notifications (try Send Test Notification).',
            'Monthly close-out: open the Monthly Report alert on the 1st, clear any lingering Past due appointments, confirm no stray pending payments remain'
                .($acceptsPayers ? " in {$receivables}" : '')
                .($retailInventoryActive ? ', review Low Stock alerts and inventory margins' : '')
                .($communicationLogActive ? ', check Sent Mail for any Failed deliveries' : '')
                .', print/save PDF, and spot-check the Activity Log.',
        ];

        $staff = [
            'Morning opening: check today\'s Appointments, pending Online Booking requests, the Intake Queue badge, and overdue Follow-Ups.',
            'Greet arriving '.$clientLower.'s: verify they completed the Intake QR form, then click Check In on their appointment.',
            'For walk-ins: add them in Appointments or tick Add to Today\'s Queue when linking their form in the Intake Queue.',
            'Watch for the amber No Intake Form badge before starting a session and collect consent before checkout.',
            'After the visit: open the '.$clientLower.'\'s Quick-View Drawer and click + Log '.$record.' (in place), double-check auto-filled fields and follow-up date, and record payment.',
            $counterCheckoutActive
                ? 'For retail items + unpaid '.$recordLower.' balances, use Retail → Counter Checkout, issue your supplementary Order Slip ("'.CounterCheckoutService::EOPT_NOTICE.'"), and remind the '.$clientLower.' to keep your official BIR invoice.'
                : 'Share the visit summary via Email or Copy Message (Messenger / Viber) with Detailed Notes kept OFF unless instructed.',
            'Before closing: resolve due-today Follow-Ups (Mark Done or reschedule), clear any Past due appointments (Mark Completed, No-Show, or Cancel), verify all cash/GCash payments are confirmed, and sign out on shared front-desk PCs (leave Remember Me unchecked).',
        ];

        return [
            'owner' => $owner,
            'staff' => $staff,
        ];
    }

    /**
     * Dedicated structured guide for Online Booking setup, daily review, and missed/expired recovery.
     *
     * @return list<array{key: string, title: string, audience: string, summary: string, steps: list<string>}>
     */
    private function onlineBookingWorkflow(string $clientLower, string $clientsLower): array
    {
        return [
            [
                'key' => 'setup',
                'title' => 'A. One-Time Settings Setup (Steps 1–6)',
                'audience' => 'Owner Only',
                'summary' => 'Follow the numbered Settings cards in order—your Go-Live Checklist tracks progress automatically and collapses once all 5 required steps are ready.',
                'steps' => [
                    '1. Link & Go Live: confirm your booking slug, set a notification email for team alerts, and leave the switch Paused until steps 2–4 are ready.',
                    '2. Booking Mode: pick Request to Book (recommended to start so your front desk reviews slots first) or Instant Confirm (adds open slots directly to Appointments).',
                    '3. Hours, Breaks & Booking Window: enable open days, add midday breaks and blocked dates, and set Max Advance Days for your public calendar.',
                    '4. Bookable Services: toggle which active services appear online and optionally override booking durations (use the Services link to manage your catalog).',
                    '5. Slot Rules & Safety: keep Allow overlapping bookings OFF unless you have multiple chairs, rooms, or staff handling the same slot; set Buffer minutes and Lead Time / Min Notice.',
                    '6. Missed & Expired Alerts: choose the grace period and team alert toggle—only your team is emailed, never '.$clientsLower.', and confirmed bookings are never auto-marked No-Show. Then toggle Live in Step 1, open Share & Embed, and print your Book Online QR card in QR Studio.',
                ],
            ],
            [
                'key' => 'daily',
                'title' => 'B. Daily Booking Handling',
                'audience' => 'Owner & Staff',
                'summary' => 'Review incoming requests from the paginated Requests table without leaving your workflow.',
                'steps' => [
                    'Filter by Pending to review new submissions alongside source tags (Facebook, Instagram, SMS, Viber, QR Card, or Direct).',
                    'Check the Schedule column for separate conflict badges: Overlap means a direct time collision with an existing appointment or pending request; Buffer gap means the slot falls inside your turnaround gap.',
                    'Click Confirm to create the linked Appointment, Reschedule to pick a new open slot, or Decline with a brief note to release the slot.',
                    'Use 1-click Send SMS or Copy Reply for Messenger / Viber so the '.$clientLower.' receives instant confirmation with their details.',
                ],
            ],
            [
                'key' => 'recovery',
                'title' => 'C. Expired & Past-Due Recovery',
                'audience' => 'Owner & Staff',
                'summary' => 'Separate badges clearly distinguish unanswered expired requests from confirmed visits awaiting closeout.',
                'steps' => [
                    'Expired + Needs rescheduling (separate badges): an unanswered Pending request passed its scheduled end time plus grace period and freed the slot automatically. Use Reschedule or copy the follow-up reply to invite the '.$clientLower.' to rebook.',
                    'Confirmed / Rescheduled + Past due (separate badges): a confirmed booking passed its scheduled window and still needs closing out. It is never auto-marked No-Show.',
                    'Open the row menu to Mark Completed, Mark No-Show, or Reschedule—updates stay linked to the Appointment and keep your schedule accurate.',
                ],
            ],
        ];
    }
}
