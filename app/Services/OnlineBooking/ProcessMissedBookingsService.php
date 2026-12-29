<?php

namespace App\Services\OnlineBooking;

use App\Enums\OrganizationRole;
use App\Enums\WorkspacePermission;
use App\Mail\MissedOnlineBookingAlertMail;
use App\Models\Appointment;
use App\Models\OnlineBookingRequest;
use App\Models\OnlineBookingSetting;
use App\Models\Organization;
use App\Notifications\MissedOnlineBookingNotification;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;

final class ProcessMissedBookingsService
{
    /**
     * Process unanswered pending requests (expire them) and past-due confirmed/rescheduled
     * bookings (notify the org once without auto-marking no_show). Never emails customers.
     *
     * @return array{expired_count: int, past_due_notified_count: int, emails_queued: int, notifications_sent: int}
     */
    public function process(?string $organizationId = null, bool $dryRun = false): array
    {
        $summary = [
            'expired_count' => 0,
            'past_due_notified_count' => 0,
            'emails_queued' => 0,
            'notifications_sent' => 0,
        ];

        $settingsQuery = OnlineBookingSetting::query()->with('organization');
        if ($organizationId !== null && trim($organizationId) !== '') {
            $settingsQuery->where('organization_id', trim($organizationId));
        }

        $settings = $settingsQuery->get();

        foreach ($settings as $setting) {
            $organization = $setting->organization;
            if (! $organization->hasActiveAccess()) {
                continue;
            }

            $timezone = $organization->timezone ?: 'Asia/Manila';
            $graceMinutes = max(0, (int) $setting->missed_grace_minutes);
            $cutoffUtc = CarbonImmutable::now($timezone)->subMinutes($graceMinutes)->utc();
            $nowUtc = CarbonImmutable::now('UTC');

            $this->processExpiredPending($organization, $setting, $cutoffUtc, $nowUtc, $dryRun, $summary);
            $this->processPastDueConfirmed($organization, $setting, $cutoffUtc, $nowUtc, $dryRun, $summary);
        }

        return $summary;
    }

    /**
     * @param  array{expired_count: int, past_due_notified_count: int, emails_queued: int, notifications_sent: int}  $summary
     */
    private function processExpiredPending(
        Organization $organization,
        OnlineBookingSetting $setting,
        CarbonImmutable $cutoffUtc,
        CarbonImmutable $nowUtc,
        bool $dryRun,
        array &$summary,
    ): void {
        $candidates = OnlineBookingRequest::query()
            ->where('organization_id', $organization->id)
            ->where('status', OnlineBookingRequest::STATUS_PENDING)
            ->whereNull('appointment_id')
            ->whereNull('missed_notified_at')
            ->where('requested_end_at', '<=', $cutoffUtc)
            ->orderBy('requested_end_at')
            ->get();

        foreach ($candidates as $booking) {
            if ($dryRun) {
                $summary['expired_count']++;

                continue;
            }

            $updated = DB::transaction(static fn (): int => OnlineBookingRequest::query()
                ->where('id', $booking->id)
                ->where('organization_id', $organization->id)
                ->where('status', OnlineBookingRequest::STATUS_PENDING)
                ->whereNull('appointment_id')
                ->whereNull('missed_notified_at')
                ->update([
                    'status' => OnlineBookingRequest::STATUS_EXPIRED,
                    'expired_at' => $nowUtc,
                    'missed_notified_at' => $nowUtc,
                    'updated_at' => $nowUtc,
                ]));

            if ($updated !== 1) {
                continue;
            }

            $summary['expired_count']++;

            if ($setting->notify_missed_bookings) {
                DB::afterCommit(function () use ($organization, $setting, $booking, &$summary): void {
                    $dispatched = $this->dispatchOrgAlerts($organization, $setting, $booking, 'expired');
                    $summary['notifications_sent'] += $dispatched['notifications'];
                    $summary['emails_queued'] += $dispatched['emails'];
                });
            }
        }
    }

    /**
     * @param  array{expired_count: int, past_due_notified_count: int, emails_queued: int, notifications_sent: int}  $summary
     */
    private function processPastDueConfirmed(
        Organization $organization,
        OnlineBookingSetting $setting,
        CarbonImmutable $cutoffUtc,
        CarbonImmutable $nowUtc,
        bool $dryRun,
        array &$summary,
    ): void {
        $candidates = OnlineBookingRequest::query()
            ->with('appointment:id,status')
            ->where('organization_id', $organization->id)
            ->whereIn('status', [
                OnlineBookingRequest::STATUS_CONFIRMED,
                OnlineBookingRequest::STATUS_RESCHEDULED,
            ])
            ->whereNull('missed_notified_at')
            ->where('requested_end_at', '<=', $cutoffUtc)
            ->orderBy('requested_end_at')
            ->get();

        foreach ($candidates as $booking) {
            $linkedAppointment = $booking->appointment;
            if (
                $linkedAppointment instanceof Appointment
                && in_array($linkedAppointment->status, [
                    Appointment::STATUS_COMPLETED,
                    Appointment::STATUS_CANCELLED,
                    Appointment::STATUS_NO_SHOW,
                ], true)
            ) {
                continue;
            }

            if ($dryRun) {
                $summary['past_due_notified_count']++;

                continue;
            }

            $updated = DB::transaction(static fn (): int => OnlineBookingRequest::query()
                ->where('id', $booking->id)
                ->where('organization_id', $organization->id)
                ->whereIn('status', [
                    OnlineBookingRequest::STATUS_CONFIRMED,
                    OnlineBookingRequest::STATUS_RESCHEDULED,
                ])
                ->whereNull('missed_notified_at')
                ->update([
                    'missed_notified_at' => $nowUtc,
                    'updated_at' => $nowUtc,
                ]));

            if ($updated !== 1) {
                continue;
            }

            $summary['past_due_notified_count']++;

            if ($setting->notify_missed_bookings) {
                DB::afterCommit(function () use ($organization, $setting, $booking, &$summary): void {
                    $dispatched = $this->dispatchOrgAlerts($organization, $setting, $booking, 'past_due');
                    $summary['notifications_sent'] += $dispatched['notifications'];
                    $summary['emails_queued'] += $dispatched['emails'];
                });
            }
        }
    }

    /**
     * @param  'expired'|'past_due'  $kind
     * @return array{notifications: int, emails: int}
     */
    private function dispatchOrgAlerts(
        Organization $organization,
        OnlineBookingSetting $setting,
        OnlineBookingRequest $booking,
        string $kind,
    ): array {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $whenFormatted = $booking->requested_start_at
            ->setTimezone($timezone)
            ->format('D, M j, Y \a\t g:i A');

        $notificationsSent = 0;
        $emailsQueued = 0;
        $ownerEmail = null;

        $members = $organization->users()->get();
        foreach ($members as $member) {
            if ($ownerEmail === null && $member->hasWorkspaceRole(OrganizationRole::Owner, $organization)) {
                $ownerEmail = $member->email;
            }

            if ($member->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization)) {
                $member->notify(new MissedOnlineBookingNotification(
                    organizationId: $organization->id,
                    bookingRequestId: $booking->id,
                    clientName: $booking->client_name,
                    serviceName: $booking->service_name_snapshot,
                    whenFormatted: $whenFormatted,
                    kind: $kind,
                    referenceCode: $booking->reference_code,
                ));
                $notificationsSent++;
            }
        }

        $recipientEmail = trim((string) ($setting->notification_email ?? ''));
        if ($recipientEmail === '') {
            $recipientEmail = trim((string) ($organization->contact_email ?? ''));
        }
        if ($recipientEmail === '' && $ownerEmail !== null) {
            $recipientEmail = trim($ownerEmail);
        }

        if ($recipientEmail !== '') {
            Mail::to($recipientEmail)->send(new MissedOnlineBookingAlertMail(
                kind: $kind,
                details: [
                    'organization_id' => $organization->id,
                    'organization_name' => $organization->name,
                    'reference_code' => $booking->reference_code,
                    'client_name' => $booking->client_name,
                    'client_phone' => $booking->client_phone,
                    'service_name' => $booking->service_name_snapshot,
                    'duration_minutes' => $booking->duration_minutes,
                    'when_formatted' => $whenFormatted,
                    'dashboard_url' => route('workspace.online-booking.index', [
                        'status' => 'all',
                        'search' => $booking->reference_code,
                    ]),
                ],
            ));
            $emailsQueued++;
        }

        return [
            'notifications' => $notificationsSent,
            'emails' => $emailsQueued,
        ];
    }
}
