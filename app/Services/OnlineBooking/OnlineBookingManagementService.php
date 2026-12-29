<?php

namespace App\Services\OnlineBooking;

use App\Mail\OnlineBookingClientMail;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\OnlineBookingRequest;
use App\Models\OnlineBookingSetting;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class OnlineBookingManagementService
{
    public function __construct(
        private readonly AvailabilityService $availability,
        private readonly IcsGenerator $icsGenerator,
        private readonly OrganizationContext $organizationContext,
    ) {}

    public function confirm(
        Organization $organization,
        OnlineBookingRequest $booking,
        User $actor,
        ?string $clientId = null,
        ?string $staffNote = null,
    ): OnlineBookingRequest {
        $updated = DB::transaction(function () use ($organization, $booking, $actor, $clientId, $staffNote): OnlineBookingRequest {
            $setting = OnlineBookingSetting::query()
                ->where('organization_id', $organization->id)
                ->lockForUpdate()
                ->first();

            $locked = OnlineBookingRequest::query()
                ->where('organization_id', $organization->id)
                ->lockForUpdate()
                ->findOrFail($booking->id);

            if ($locked->status === OnlineBookingRequest::STATUS_CONFIRMED && $locked->appointment_id !== null) {
                throw ValidationException::withMessages([
                    'booking' => 'This booking request has already been confirmed.',
                ]);
            }

            if ($locked->status === OnlineBookingRequest::STATUS_EXPIRED) {
                throw ValidationException::withMessages([
                    'booking' => 'This booking request has expired. Please reschedule it to a new open slot instead.',
                ]);
            }

            if ($locked->status === OnlineBookingRequest::STATUS_DECLINED || $locked->status === OnlineBookingRequest::STATUS_CANCELLED) {
                throw ValidationException::withMessages([
                    'booking' => 'Cannot confirm a declined or cancelled booking request.',
                ]);
            }

            $maxConcurrent = $setting !== null ? $setting->effectiveMaxConcurrentBookings() : 1;
            $bufferMinutes = $setting !== null ? max(0, $setting->buffer_minutes) : 0;
            $effectiveStartUtc = $locked->requested_start_at->utc()->subMinutes($bufferMinutes);
            $effectiveEndUtc = $locked->requested_end_at->utc()->addMinutes($bufferMinutes);

            $hasConflict = $this->availability->hasOverlapConflict(
                $organization->id,
                $effectiveStartUtc,
                $effectiveEndUtc,
                $maxConcurrent,
                ignoreBookingRequestId: $locked->id,
                ignoreAppointmentId: $locked->appointment_id,
            );

            if ($hasConflict) {
                throw ValidationException::withMessages([
                    'booking' => 'This time slot overlaps an existing booking. Please reschedule this request to an open slot, or enable overlapping bookings in Settings.',
                ]);
            }

            $appointmentId = $locked->appointment_id;
            if ($appointmentId === null) {
                $appointment = $this->organizationContext->run($organization->id, function () use ($locked, $clientId): Appointment {
                    $resolvedClientId = null;
                    if ($clientId !== null && trim($clientId) !== '') {
                        $resolvedClientId = Client::query()->whereKey($clientId)->value('id');
                    }

                    $noteParts = ["Booked online (Ref: {$locked->reference_code})"];
                    if ($locked->client_notes !== null && trim($locked->client_notes) !== '') {
                        $noteParts[] = trim($locked->client_notes);
                    }

                    return Appointment::query()->create([
                        'client_id' => is_string($resolvedClientId) ? $resolvedClientId : null,
                        'service_catalog_item_id' => $locked->service_id,
                        'client_name' => $locked->client_name,
                        'client_phone' => $locked->client_phone,
                        'title' => $locked->service_name_snapshot,
                        'scheduled_start_at' => $locked->requested_start_at,
                        'scheduled_end_at' => $locked->requested_end_at,
                        'booking_type' => Appointment::BOOKING_SCHEDULED,
                        'source' => Appointment::SOURCE_ONLINE_BOOKING,
                        'status' => Appointment::STATUS_SCHEDULED,
                        'notes' => implode("\n", $noteParts),
                    ]);
                });

                $appointmentId = $appointment->id;
            }

            $cleanedNote = $staffNote !== null && trim($staffNote) !== ''
                ? Str::limit(trim($staffNote), 500, '')
                : $locked->staff_note;

            $locked->forceFill([
                'appointment_id' => $appointmentId,
                'status' => OnlineBookingRequest::STATUS_CONFIRMED,
                'staff_note' => $cleanedNote,
                'handled_by' => $actor->id,
                'handled_at' => CarbonImmutable::now(),
            ])->save();

            return $locked;
        });

        $this->sendClientStatusEmail($organization, $updated, 'confirmed');

        return $updated;
    }

    public function reschedule(
        Organization $organization,
        OnlineBookingRequest $booking,
        User $actor,
        string $date,
        string $time,
        ?string $staffNote = null,
    ): OnlineBookingRequest {
        $updated = DB::transaction(function () use ($organization, $booking, $actor, $date, $time, $staffNote): OnlineBookingRequest {
            $setting = OnlineBookingSetting::query()
                ->where('organization_id', $organization->id)
                ->lockForUpdate()
                ->firstOrFail();

            $locked = OnlineBookingRequest::query()
                ->where('organization_id', $organization->id)
                ->lockForUpdate()
                ->findOrFail($booking->id);

            $service = $locked->service_id !== null
                ? ServiceCatalogItem::withoutGlobalScopes()
                    ->where('organization_id', $organization->id)
                    ->find($locked->service_id)
                : null;

            $timezone = $organization->timezone ?: 'Asia/Manila';
            $dateLocal = CarbonImmutable::createFromFormat('Y-m-d', $date, $timezone);
            if (! $dateLocal instanceof CarbonImmutable) {
                throw ValidationException::withMessages([
                    'date' => 'Please pick a valid date.',
                ]);
            }
            $dateLocal = $dateLocal->startOfDay();

            $timeHm = trim($time);
            $isAvailable = $this->availability->isSlotAvailable(
                $organization,
                $setting,
                $service,
                $dateLocal,
                $timeHm,
                ignoreBookingRequestId: $locked->id,
                ignoreAppointmentId: $locked->appointment_id,
                bypassEnabledCheck: true,
                durationMinutesOverride: $locked->duration_minutes > 0 ? $locked->duration_minutes : null,
            );

            if (! $isAvailable) {
                throw ValidationException::withMessages([
                    'slot' => 'Selected time slot is not available.',
                ]);
            }

            [$hour, $minute] = array_map('intval', explode(':', $timeHm));
            $duration = $locked->duration_minutes > 0 ? $locked->duration_minutes : $setting->default_duration_minutes;
            $newStartUtc = $dateLocal->setTime($hour, $minute, 0)->utc();
            $newEndUtc = $newStartUtc->addMinutes($duration);

            $appointmentId = $locked->appointment_id;
            $this->organizationContext->run($organization->id, function () use ($locked, &$appointmentId, $newStartUtc, $newEndUtc): void {
                if ($appointmentId !== null) {
                    $appointment = Appointment::query()->find($appointmentId);
                    if ($appointment !== null) {
                        $appointment->forceFill([
                            'scheduled_start_at' => $newStartUtc,
                            'scheduled_end_at' => $newEndUtc,
                            'status' => $appointment->status === Appointment::STATUS_CANCELLED
                                ? Appointment::STATUS_SCHEDULED
                                : $appointment->status,
                        ])->save();
                    }

                    return;
                }

                $noteParts = ["Booked online & rescheduled (Ref: {$locked->reference_code})"];
                if ($locked->client_notes !== null && trim($locked->client_notes) !== '') {
                    $noteParts[] = trim($locked->client_notes);
                }

                $appointment = Appointment::query()->create([
                    'service_catalog_item_id' => $locked->service_id,
                    'client_name' => $locked->client_name,
                    'client_phone' => $locked->client_phone,
                    'title' => $locked->service_name_snapshot,
                    'scheduled_start_at' => $newStartUtc,
                    'scheduled_end_at' => $newEndUtc,
                    'booking_type' => Appointment::BOOKING_SCHEDULED,
                    'source' => Appointment::SOURCE_ONLINE_BOOKING,
                    'status' => Appointment::STATUS_SCHEDULED,
                    'notes' => implode("\n", $noteParts),
                ]);

                $appointmentId = $appointment->id;
            });

            $cleanedNote = $staffNote !== null && trim($staffNote) !== ''
                ? Str::limit(trim($staffNote), 500, '')
                : $locked->staff_note;

            $locked->forceFill([
                'appointment_id' => $appointmentId,
                'requested_start_at' => $newStartUtc,
                'requested_end_at' => $newEndUtc,
                'status' => OnlineBookingRequest::STATUS_RESCHEDULED,
                'staff_note' => $cleanedNote,
                'handled_by' => $actor->id,
                'handled_at' => CarbonImmutable::now(),
            ])->save();

            return $locked;
        });

        $this->sendClientStatusEmail($organization, $updated, 'rescheduled');

        return $updated;
    }

    public function decline(
        Organization $organization,
        OnlineBookingRequest $booking,
        User $actor,
        ?string $staffNote = null,
    ): OnlineBookingRequest {
        $updated = DB::transaction(function () use ($organization, $booking, $actor, $staffNote): OnlineBookingRequest {
            $locked = OnlineBookingRequest::query()
                ->where('organization_id', $organization->id)
                ->lockForUpdate()
                ->findOrFail($booking->id);

            if ($locked->appointment_id !== null) {
                $this->organizationContext->run($organization->id, static function () use ($locked): void {
                    $appointment = Appointment::query()->find($locked->appointment_id);
                    if ($appointment !== null && $appointment->status === Appointment::STATUS_SCHEDULED) {
                        $appointment->forceFill(['status' => Appointment::STATUS_CANCELLED])->save();
                    }
                });
            }

            $cleanedNote = $staffNote !== null && trim($staffNote) !== ''
                ? Str::limit(trim($staffNote), 500, '')
                : null;

            $locked->forceFill([
                'status' => OnlineBookingRequest::STATUS_DECLINED,
                'staff_note' => $cleanedNote,
                'handled_by' => $actor->id,
                'handled_at' => CarbonImmutable::now(),
            ])->save();

            return $locked;
        });

        $this->sendClientStatusEmail($organization, $updated, 'declined');

        return $updated;
    }

    public function markNoShow(
        Organization $organization,
        OnlineBookingRequest $booking,
        User $actor,
        ?string $staffNote = null,
    ): OnlineBookingRequest {
        return DB::transaction(function () use ($organization, $booking, $actor, $staffNote): OnlineBookingRequest {
            $locked = OnlineBookingRequest::query()
                ->where('organization_id', $organization->id)
                ->lockForUpdate()
                ->findOrFail($booking->id);

            $nowUtc = CarbonImmutable::now('UTC');

            if ($locked->appointment_id !== null) {
                $this->organizationContext->run($organization->id, static function () use ($locked, $actor): void {
                    $appointment = Appointment::query()->find($locked->appointment_id);
                    if ($appointment !== null && ! in_array($appointment->status, [Appointment::STATUS_NO_SHOW, Appointment::STATUS_COMPLETED, Appointment::STATUS_CANCELLED], true)) {
                        $previousStatus = $appointment->status;
                        $appointment->forceFill(['status' => Appointment::STATUS_NO_SHOW])->save();

                        AuditLog::record(
                            'services',
                            'appointment_status_changed',
                            "Marked online booking {$locked->reference_code} ({$appointment->client_name}) as no-show.",
                            $appointment,
                            [
                                'from_status' => $previousStatus,
                                'to_status' => Appointment::STATUS_NO_SHOW,
                                'online_booking_request_id' => $locked->id,
                            ],
                            causer: $actor,
                        );
                    }
                });
            }

            $cleanedNote = $staffNote !== null && trim($staffNote) !== ''
                ? Str::limit(trim($staffNote), 500, '')
                : $locked->staff_note;

            $locked->forceFill([
                'staff_note' => $cleanedNote,
                'missed_notified_at' => $locked->missed_notified_at ?? $nowUtc,
                'handled_by' => $actor->id,
                'handled_at' => $nowUtc,
            ])->save();

            return $locked;
        });
    }

    public function markCompleted(
        Organization $organization,
        OnlineBookingRequest $booking,
        User $actor,
    ): OnlineBookingRequest {
        return DB::transaction(function () use ($organization, $booking, $actor): OnlineBookingRequest {
            $locked = OnlineBookingRequest::query()
                ->where('organization_id', $organization->id)
                ->lockForUpdate()
                ->findOrFail($booking->id);

            $nowUtc = CarbonImmutable::now('UTC');

            if ($locked->appointment_id !== null) {
                $this->organizationContext->run($organization->id, static function () use ($locked, $actor): void {
                    $appointment = Appointment::query()->find($locked->appointment_id);
                    if ($appointment !== null && ! in_array($appointment->status, [Appointment::STATUS_COMPLETED, Appointment::STATUS_CANCELLED], true)) {
                        $previousStatus = $appointment->status;
                        $appointment->forceFill(['status' => Appointment::STATUS_COMPLETED])->save();

                        AuditLog::record(
                            'services',
                            'appointment_status_changed',
                            "Marked online booking {$locked->reference_code} ({$appointment->client_name}) as completed.",
                            $appointment,
                            [
                                'from_status' => $previousStatus,
                                'to_status' => Appointment::STATUS_COMPLETED,
                                'online_booking_request_id' => $locked->id,
                            ],
                            causer: $actor,
                        );
                    }
                });
            }

            $locked->forceFill([
                'missed_notified_at' => $locked->missed_notified_at ?? $nowUtc,
                'handled_by' => $actor->id,
                'handled_at' => $nowUtc,
            ])->save();

            return $locked;
        });
    }

    /**
     * @return array{confirm_text: string, reschedule_text: string, decline_text: string, rebook_text: string, active_text: string}
     */
    public function buildReplySnippets(
        Organization $organization,
        OnlineBookingSetting $setting,
        OnlineBookingRequest $booking,
    ): array {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $whenLocal = $booking->requested_start_at->setTimezone($timezone);
        $dateText = $whenLocal->format('D, M j, Y');
        $timeText = $whenLocal->format('g:i A');
        $bookingUrl = route('public.booking.show', ['slug' => $setting->slug]);
        $note = $booking->staff_note !== null && trim($booking->staff_note) !== ''
            ? ' '.trim($booking->staff_note)
            : '';

        $confirmText = "Hi {$booking->client_name}! Your {$booking->service_name_snapshot} appointment at {$organization->name} is confirmed for {$dateText} at {$timeText}. Ref: {$booking->reference_code}. See you!";
        $rescheduleText = "Hi {$booking->client_name}, your {$booking->service_name_snapshot} visit at {$organization->name} has been moved to {$dateText} at {$timeText}. Ref: {$booking->reference_code}.{$note} Let us know if that works for you!";
        $declineText = "Hi {$booking->client_name}, we're sorry we can't accommodate your {$booking->service_name_snapshot} request for {$dateText} at {$timeText}.{$note} You can pick another open slot anytime here: {$bookingUrl}";
        $rebookText = "Hi {$booking->client_name}! We missed your {$booking->service_name_snapshot} booking request for {$dateText} at {$timeText} at {$organization->name}. You can pick a fresh open time anytime here: {$bookingUrl}";

        $activeText = match ($booking->status) {
            OnlineBookingRequest::STATUS_RESCHEDULED => $rescheduleText,
            OnlineBookingRequest::STATUS_EXPIRED => $rebookText,
            OnlineBookingRequest::STATUS_DECLINED, OnlineBookingRequest::STATUS_CANCELLED => $declineText,
            default => $confirmText,
        };

        return [
            'confirm_text' => $confirmText,
            'reschedule_text' => $rescheduleText,
            'decline_text' => $declineText,
            'rebook_text' => $rebookText,
            'active_text' => $activeText,
        ];
    }

    /**
     * @param  'confirmed'|'rescheduled'|'declined'  $eventType
     */
    private function sendClientStatusEmail(
        Organization $organization,
        OnlineBookingRequest $booking,
        string $eventType,
    ): void {
        if ($booking->client_email === null || trim($booking->client_email) === '') {
            return;
        }

        $setting = OnlineBookingSetting::query()
            ->where('organization_id', $organization->id)
            ->first();

        if ($setting === null) {
            return;
        }

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $whenLocal = $booking->requested_start_at->setTimezone($timezone);
        $whenFormatted = $whenLocal->format('D, M j, Y \a\t g:i A');

        [$statusLabel, $headline, $message] = match ($eventType) {
            'confirmed' => [
                'Confirmed',
                'Your appointment is confirmed',
                "Your {$booking->service_name_snapshot} visit at {$organization->name} is confirmed. We look forward to seeing you!",
            ],
            'rescheduled' => [
                'Rescheduled',
                'Your appointment has been rescheduled',
                "Your {$booking->service_name_snapshot} visit at {$organization->name} has been moved to a new date and time.",
            ],
            'declined' => [
                'Unable to accommodate',
                'Update on your booking request',
                "Sorry, we're unable to accommodate your {$booking->service_name_snapshot} request for {$whenFormatted}. Please feel free to choose another available time online.",
            ],
        };

        $note = $booking->staff_note !== null && trim($booking->staff_note) !== ''
            ? trim($booking->staff_note)
            : ($eventType === 'declined' ? null : $setting->confirmation_note);

        $icsContent = in_array($eventType, ['confirmed', 'rescheduled'], true)
            ? $this->icsGenerator->generate($booking, $organization, $setting)
            : null;

        Mail::to($booking->client_email)->send(new OnlineBookingClientMail(
            eventType: $eventType,
            details: [
                'organization_id' => $organization->id,
                'organization_name' => $organization->name,
                'organization_address' => $organization->resolvedAddress(),
                'organization_phone' => $organization->resolvedPhone(),
                'reply_to_email' => $setting->notification_email ?: $organization->contact_email,
                'reference_code' => $booking->reference_code,
                'client_name' => $booking->client_name,
                'service_name' => $booking->service_name_snapshot,
                'duration_minutes' => $booking->duration_minutes,
                'when_formatted' => $whenFormatted,
                'status_label' => $statusLabel,
                'headline' => $headline,
                'message' => $message,
                'note' => $note,
                'booking_url' => route('public.booking.show', ['slug' => $setting->slug]),
                'ics_url' => $booking->signedIcsUrl($setting->slug),
            ],
            icsContent: $icsContent,
        ));
    }
}
