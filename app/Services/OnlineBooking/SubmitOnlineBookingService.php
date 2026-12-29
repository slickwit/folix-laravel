<?php

namespace App\Services\OnlineBooking;

use App\Enums\OrganizationRole;
use App\Enums\WorkspacePermission;
use App\Mail\NewOnlineBookingAlertMail;
use App\Mail\OnlineBookingClientMail;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\OnlineBookingRequest;
use App\Models\OnlineBookingSetting;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Notifications\NewOnlineBookingNotification;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class SubmitOnlineBookingService
{
    private const REF_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

    public function __construct(
        private readonly AvailabilityService $availability,
        private readonly IcsGenerator $icsGenerator,
        private readonly OrganizationContext $organizationContext,
    ) {}

    /**
     * @param  array{
     *     service_id: string,
     *     date: string,
     *     time: string,
     *     client_name: string,
     *     client_phone: string,
     *     client_email?: string|null,
     *     client_notes?: string|null,
     *     source_channel?: string|null,
     *     idempotency_key?: string|null
     * }  $payload
     */
    public function submit(Organization $organization, array $payload): OnlineBookingRequest
    {
        $idempotencyKey = isset($payload['idempotency_key']) && trim($payload['idempotency_key']) !== ''
            ? Str::limit(trim($payload['idempotency_key']), 100, '')
            : null;

        $isDuplicate = false;

        /** @var OnlineBookingRequest $booking */
        $booking = DB::transaction(function () use ($organization, $payload, $idempotencyKey, &$isDuplicate): OnlineBookingRequest {
            if ($idempotencyKey !== null) {
                $existing = OnlineBookingRequest::query()
                    ->where('organization_id', $organization->id)
                    ->where('idempotency_key', $idempotencyKey)
                    ->first();

                if ($existing instanceof OnlineBookingRequest) {
                    $isDuplicate = true;

                    return $existing;
                }
            }

            // Lock the org's setting row to serialize concurrent slot checks on both PostgreSQL and SQLite.
            $setting = OnlineBookingSetting::query()
                ->where('organization_id', $organization->id)
                ->lockForUpdate()
                ->first();

            if ($setting === null || ! $setting->is_enabled || ! $organization->hasActiveAccess()) {
                throw ValidationException::withMessages([
                    'slot' => 'Online booking is currently paused for this business.',
                ]);
            }

            $service = ServiceCatalogItem::withoutGlobalScopes()
                ->where('organization_id', $organization->id)
                ->where('is_active', true)
                ->where('is_bookable_online', true)
                ->find($payload['service_id']);

            if ($service === null) {
                throw ValidationException::withMessages([
                    'service_id' => 'The selected service is no longer available for online booking.',
                ]);
            }

            $timezone = $organization->timezone ?: 'Asia/Manila';
            $dateLocal = CarbonImmutable::createFromFormat('Y-m-d', $payload['date'], $timezone);
            if (! $dateLocal instanceof CarbonImmutable) {
                throw ValidationException::withMessages([
                    'date' => 'Please choose a valid date.',
                ]);
            }
            $dateLocal = $dateLocal->startOfDay();

            $timeHm = trim($payload['time']);
            if (! $this->availability->isSlotAvailable($organization, $setting, $service, $dateLocal, $timeHm)) {
                throw ValidationException::withMessages([
                    'slot' => 'That time slot is no longer available. Please pick another time.',
                ]);
            }

            [$hour, $minute] = array_map('intval', explode(':', $timeHm));
            $duration = $service->effectiveBookingDurationMinutes($setting->default_duration_minutes);
            $startLocal = $dateLocal->setTime($hour, $minute, 0);
            $endLocal = $startLocal->addMinutes($duration);

            $clientName = Str::limit(trim($payload['client_name']), 160, '');
            $clientPhone = $this->normalizePhoneForDisplay($payload['client_phone']);
            $clientEmail = isset($payload['client_email']) && trim($payload['client_email']) !== ''
                ? Str::lower(trim($payload['client_email']))
                : null;
            $clientNotes = isset($payload['client_notes']) && trim($payload['client_notes']) !== ''
                ? Str::limit(trim($payload['client_notes']), 500, '')
                : null;

            if ($setting->require_email && $clientEmail === null) {
                throw ValidationException::withMessages([
                    'client_email' => 'An email address is required for this booking.',
                ]);
            }

            $rawSource = isset($payload['source_channel']) ? strtolower(trim($payload['source_channel'])) : '';
            $sourceChannel = in_array($rawSource, OnlineBookingRequest::SOURCE_CHANNELS, true)
                ? $rawSource
                : null;

            $isInstant = $setting->booking_mode === OnlineBookingSetting::MODE_INSTANT;
            $referenceCode = $this->generateUniqueReferenceCode($timezone);

            $appointmentId = null;
            if ($isInstant) {
                $appointment = $this->organizationContext->run($organization->id, function () use (
                    $service,
                    $clientName,
                    $clientPhone,
                    $clientEmail,
                    $clientNotes,
                    $startLocal,
                    $endLocal,
                    $referenceCode,
                ): Appointment {
                    $matchedClientId = $this->findUnambiguousClientId($clientPhone, $clientEmail);
                    $noteParts = ["Booked online (Ref: {$referenceCode})"];
                    if ($clientNotes !== null) {
                        $noteParts[] = $clientNotes;
                    }

                    return Appointment::query()->create([
                        'client_id' => $matchedClientId,
                        'service_catalog_item_id' => $service->id,
                        'client_name' => $clientName,
                        'client_phone' => $clientPhone,
                        'title' => $service->name,
                        'scheduled_start_at' => $startLocal->utc(),
                        'scheduled_end_at' => $endLocal->utc(),
                        'booking_type' => Appointment::BOOKING_SCHEDULED,
                        'source' => Appointment::SOURCE_ONLINE_BOOKING,
                        'status' => Appointment::STATUS_SCHEDULED,
                        'notes' => implode("\n", $noteParts),
                    ]);
                });

                $appointmentId = $appointment->id;
            }

            return OnlineBookingRequest::query()->create([
                'organization_id' => $organization->id,
                'reference_code' => $referenceCode,
                'idempotency_key' => $idempotencyKey,
                'service_id' => $service->id,
                'service_name_snapshot' => $service->name,
                'service_price_minor' => (int) $service->default_price_minor,
                'duration_minutes' => $duration,
                'appointment_id' => $appointmentId,
                'client_name' => $clientName,
                'client_phone' => $clientPhone,
                'client_email' => $clientEmail,
                'client_notes' => $clientNotes,
                'requested_start_at' => $startLocal->utc(),
                'requested_end_at' => $endLocal->utc(),
                'status' => $isInstant
                    ? OnlineBookingRequest::STATUS_CONFIRMED
                    : OnlineBookingRequest::STATUS_PENDING,
                'source_channel' => $sourceChannel,
                'handled_at' => $isInstant ? now() : null,
            ]);
        });

        if (! $isDuplicate) {
            DB::afterCommit(function () use ($organization, $booking): void {
                $setting = OnlineBookingSetting::query()
                    ->where('organization_id', $organization->id)
                    ->first();

                if ($setting !== null) {
                    $this->dispatchNotifications($organization, $setting, $booking);
                }
            });
        }

        return $booking;
    }

    public function normalizePhoneForDisplay(string $raw): string
    {
        $trimmed = trim($raw);
        $digits = preg_replace('/\D+/', '', $trimmed) ?? '';

        if (strlen($digits) === 11 && str_starts_with($digits, '09')) {
            return '+63 '.substr($digits, 1, 3).' '.substr($digits, 4, 3).' '.substr($digits, 7, 4);
        }

        if (strlen($digits) === 12 && str_starts_with($digits, '639')) {
            return '+63 '.substr($digits, 2, 3).' '.substr($digits, 5, 3).' '.substr($digits, 8, 4);
        }

        if (strlen($digits) === 10 && str_starts_with($digits, '9')) {
            return '+63 '.substr($digits, 0, 3).' '.substr($digits, 3, 3).' '.substr($digits, 6, 4);
        }

        return Str::limit($trimmed, 40, '');
    }

    public static function canonicalPhoneDigits(string $raw): string
    {
        $digits = preg_replace('/\D+/', '', $raw) ?? '';

        if (strlen($digits) === 11 && str_starts_with($digits, '09')) {
            return '63'.substr($digits, 1);
        }

        if (strlen($digits) === 10 && str_starts_with($digits, '9')) {
            return '63'.$digits;
        }

        return $digits;
    }

    private function findUnambiguousClientId(string $phone, ?string $email): ?string
    {
        $canonicalPhone = self::canonicalPhoneDigits($phone);
        $candidates = Client::query()
            ->whereNull('archived_at')
            ->get(['id', 'phone', 'email']);

        $matches = [];
        foreach ($candidates as $client) {
            $phoneMatches = $canonicalPhone !== ''
                && is_string($client->phone)
                && self::canonicalPhoneDigits($client->phone) === $canonicalPhone;
            $emailMatches = $email !== null
                && is_string($client->email)
                && Str::lower(trim($client->email)) === $email;

            if ($phoneMatches || $emailMatches) {
                $matches[] = $client->id;
            }
        }

        return count($matches) === 1 ? $matches[0] : null;
    }

    private function generateUniqueReferenceCode(string $timezone): string
    {
        $prefix = 'FLX-'.CarbonImmutable::now($timezone)->format('ym').'-';
        $alphabetLength = strlen(self::REF_ALPHABET);

        for ($attempt = 0; $attempt < 20; $attempt++) {
            $suffix = '';
            for ($i = 0; $i < 4; $i++) {
                $suffix .= self::REF_ALPHABET[random_int(0, $alphabetLength - 1)];
            }
            $code = $prefix.$suffix;

            if (! OnlineBookingRequest::query()->where('reference_code', $code)->exists()) {
                return $code;
            }
        }

        return $prefix.strtoupper(Str::random(4));
    }

    private function dispatchNotifications(
        Organization $organization,
        OnlineBookingSetting $setting,
        OnlineBookingRequest $booking,
    ): void {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $whenLocal = $booking->requested_start_at->setTimezone($timezone);
        $whenFormatted = $whenLocal->format('D, M j, Y \a\t g:i A');
        $isConfirmed = $booking->status === OnlineBookingRequest::STATUS_CONFIRMED;

        $members = $organization->users()->get();
        $ownerEmail = null;

        foreach ($members as $member) {
            if ($ownerEmail === null && $member->hasWorkspaceRole(OrganizationRole::Owner, $organization)) {
                $ownerEmail = $member->email;
            }

            if ($member->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization)) {
                $member->notify(new NewOnlineBookingNotification(
                    organizationId: $organization->id,
                    bookingRequestId: $booking->id,
                    clientName: $booking->client_name,
                    serviceName: $booking->service_name_snapshot,
                    whenFormatted: $whenFormatted,
                    isInstantConfirmed: $isConfirmed,
                    referenceCode: $booking->reference_code,
                ));
            }
        }

        $clinicEmail = trim((string) ($setting->notification_email ?? ''));
        if ($clinicEmail === '') {
            $clinicEmail = trim((string) ($organization->contact_email ?? ''));
        }
        if ($clinicEmail === '' && $ownerEmail !== null) {
            $clinicEmail = trim($ownerEmail);
        }

        if ($clinicEmail !== '') {
            Mail::to($clinicEmail)->send(new NewOnlineBookingAlertMail([
                'organization_id' => $organization->id,
                'organization_name' => $organization->name,
                'reference_code' => $booking->reference_code,
                'client_name' => $booking->client_name,
                'client_phone' => $booking->client_phone,
                'client_email' => $booking->client_email,
                'client_notes' => $booking->client_notes,
                'service_name' => $booking->service_name_snapshot,
                'duration_minutes' => $booking->duration_minutes,
                'when_formatted' => $whenFormatted,
                'status_label' => $isConfirmed ? 'Confirmed Booking' : 'Pending Request',
                'source_channel' => $booking->source_channel,
                'dashboard_url' => route('workspace.online-booking.index', [
                    'status' => 'all',
                    'search' => $booking->reference_code,
                ]),
            ]));
        }

        if ($booking->client_email !== null && $booking->client_email !== '') {
            $eventType = $isConfirmed ? 'confirmed' : 'received';
            $icsContent = $isConfirmed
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
                    'status_label' => $isConfirmed ? 'Confirmed' : 'Pending confirmation',
                    'headline' => $isConfirmed ? 'Your appointment is confirmed' : 'We received your booking request',
                    'message' => $isConfirmed
                        ? "Your visit at {$organization->name} is confirmed. We look forward to seeing you!"
                        : "Thanks for booking with {$organization->name}. Our front desk will review your preferred slot and confirm shortly.",
                    'note' => $setting->confirmation_note,
                    'booking_url' => route('public.booking.show', ['slug' => $setting->slug]),
                    'ics_url' => $booking->signedIcsUrl($setting->slug),
                ],
                icsContent: $icsContent,
            ));
        }
    }
}
