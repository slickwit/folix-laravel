<?php

namespace App\Services\OnlineBooking;

use App\Models\Appointment;
use App\Models\OnlineBookingRequest;
use App\Models\OnlineBookingSetting;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use Carbon\CarbonImmutable;

final class AvailabilityService
{
    /**
     * @return list<array{
     *     start: string,
     *     end: string,
     *     label: string,
     *     period: 'morning'|'afternoon'|'evening',
     *     start_iso: string,
     *     remaining: int,
     *     available: bool
     * }>
     */
    public function getSlotsForDate(
        Organization $organization,
        OnlineBookingSetting $setting,
        ?ServiceCatalogItem $service,
        CarbonImmutable $dateLocal,
        ?string $ignoreBookingRequestId = null,
        ?string $ignoreAppointmentId = null,
        bool $bypassEnabledCheck = false,
        ?int $durationMinutesOverride = null,
    ): array {
        if (! $organization->hasActiveAccess()) {
            return [];
        }

        if (! $bypassEnabledCheck && ! $setting->is_enabled) {
            return [];
        }

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $dayLocal = $dateLocal->setTimezone($timezone)->startOfDay();
        $nowLocal = CarbonImmutable::now($timezone);
        $todayLocal = $nowLocal->startOfDay();

        if ($dayLocal->lt($todayLocal) || $dayLocal->gt($todayLocal->addDays(max(1, $setting->max_advance_days)))) {
            return [];
        }

        $dateStr = $dayLocal->format('Y-m-d');
        if (in_array($dateStr, $setting->resolvedBlockedDates(), true)) {
            return [];
        }

        $weekdayKey = strtolower($dayLocal->format('D'));
        $weeklyHours = $setting->resolvedWeeklyHours();
        $rule = $weeklyHours[$weekdayKey] ?? null;

        if ($rule === null || ! $rule['enabled']) {
            return [];
        }

        $openAt = $this->parseLocalTime($dayLocal, $rule['start']);
        $closeAt = $this->parseLocalTime($dayLocal, $rule['end']);

        if ($openAt === null || $closeAt === null || $openAt->gte($closeAt)) {
            return [];
        }

        $breakStart = $rule['break_start'] !== null ? $this->parseLocalTime($dayLocal, $rule['break_start']) : null;
        $breakEnd = $rule['break_end'] !== null ? $this->parseLocalTime($dayLocal, $rule['break_end']) : null;
        $hasBreak = $breakStart !== null && $breakEnd !== null && $breakStart->lt($breakEnd);

        $duration = $durationMinutesOverride !== null && $durationMinutesOverride > 0
            ? $durationMinutesOverride
            : ($service !== null
                ? $service->effectiveBookingDurationMinutes($setting->default_duration_minutes)
                : max(5, $setting->default_duration_minutes));
        $interval = max(5, $setting->slot_interval_minutes);
        $buffer = max(0, $setting->buffer_minutes);
        $maxConcurrent = $setting->effectiveMaxConcurrentBookings();
        $earliestAllowed = $bypassEnabledCheck
            ? $nowLocal
            : $nowLocal->addMinutes(max(0, $setting->min_lead_time_minutes));

        $occupied = $this->loadOccupiedIntervals(
            $organization->id,
            $dayLocal->subMinutes($buffer)->utc(),
            $dayLocal->endOfDay()->addMinutes($buffer)->utc(),
            $ignoreBookingRequestId,
            $ignoreAppointmentId,
        );

        $slots = [];
        $cursor = $openAt;

        while ($cursor->addMinutes($duration)->lte($closeAt)) {
            $slotStart = $cursor;
            $slotEnd = $cursor->addMinutes($duration);
            $effectiveEnd = $slotEnd->addMinutes($buffer);

            $overlapsBreak = $hasBreak
                && $slotStart->lt($breakEnd)
                && $slotEnd->gt($breakStart);

            if (! $overlapsBreak && $slotStart->gte($earliestAllowed)) {
                $effectiveStartUtc = $slotStart->subMinutes($buffer)->utc();
                $effectiveEndUtc = $effectiveEnd->utc();

                $overlapCount = 0;
                foreach ($occupied as [$occStartUtc, $occEndUtc]) {
                    if ($occStartUtc->lt($effectiveEndUtc) && $occEndUtc->gt($effectiveStartUtc)) {
                        $overlapCount++;
                    }
                }

                $remaining = max(0, $maxConcurrent - $overlapCount);
                $hour = (int) $slotStart->format('G');
                $period = $hour < 12 ? 'morning' : ($hour < 17 ? 'afternoon' : 'evening');

                $slots[] = [
                    'start' => $slotStart->format('H:i'),
                    'end' => $slotEnd->format('H:i'),
                    'label' => $slotStart->format('g:i A'),
                    'period' => $period,
                    'start_iso' => $slotStart->toIso8601String(),
                    'remaining' => $remaining,
                    'available' => $remaining > 0,
                ];
            }

            $cursor = $cursor->addMinutes($interval);
        }

        return $slots;
    }

    public function isSlotAvailable(
        Organization $organization,
        OnlineBookingSetting $setting,
        ?ServiceCatalogItem $service,
        CarbonImmutable $dateLocal,
        string $timeHm,
        ?string $ignoreBookingRequestId = null,
        ?string $ignoreAppointmentId = null,
        bool $bypassEnabledCheck = false,
        ?int $durationMinutesOverride = null,
    ): bool {
        $slots = $this->getSlotsForDate(
            $organization,
            $setting,
            $service,
            $dateLocal,
            $ignoreBookingRequestId,
            $ignoreAppointmentId,
            $bypassEnabledCheck,
            $durationMinutesOverride,
        );

        foreach ($slots as $slot) {
            if ($slot['start'] === $timeHm) {
                return $slot['available'];
            }
        }

        return false;
    }

    /**
     * @return list<array{date: string, status: 'open'|'full'|'closed', available_slots: int}>
     */
    public function getAvailableDates(
        Organization $organization,
        OnlineBookingSetting $setting,
        ?ServiceCatalogItem $service,
        ?int $days = null,
        bool $bypassEnabledCheck = false,
    ): array {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $todayLocal = CarbonImmutable::now($timezone)->startOfDay();
        $totalDays = max(1, min(180, $days ?? $setting->max_advance_days));
        $blockedLookup = array_fill_keys($setting->resolvedBlockedDates(), true);
        $weeklyHours = $setting->resolvedWeeklyHours();

        $results = [];

        for ($offset = 0; $offset <= $totalDays; $offset++) {
            $dayLocal = $todayLocal->addDays($offset);
            $dateStr = $dayLocal->format('Y-m-d');
            $weekdayKey = strtolower($dayLocal->format('D'));
            $rule = $weeklyHours[$weekdayKey] ?? null;

            if (isset($blockedLookup[$dateStr]) || $rule === null || ! $rule['enabled']) {
                $results[] = [
                    'date' => $dateStr,
                    'status' => 'closed',
                    'available_slots' => 0,
                ];

                continue;
            }

            $slots = $this->getSlotsForDate(
                $organization,
                $setting,
                $service,
                $dayLocal,
                bypassEnabledCheck: $bypassEnabledCheck,
            );

            $openCount = 0;
            foreach ($slots as $slot) {
                if ($slot['available']) {
                    $openCount++;
                }
            }

            $results[] = [
                'date' => $dateStr,
                'status' => $openCount > 0 ? 'open' : ($slots !== [] ? 'full' : 'closed'),
                'available_slots' => $openCount,
            ];
        }

        return $results;
    }

    /**
     * @return array{date: string, time: string, label: string, date_label: string}|null
     */
    public function findNextAvailableSlot(
        Organization $organization,
        OnlineBookingSetting $setting,
        ?ServiceCatalogItem $service,
        ?CarbonImmutable $afterDateLocal = null,
    ): ?array {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $todayLocal = CarbonImmutable::now($timezone)->startOfDay();
        $startLocal = $afterDateLocal !== null && $afterDateLocal->gt($todayLocal)
            ? $afterDateLocal->startOfDay()
            : $todayLocal;
        $maxDateLocal = $todayLocal->addDays(max(1, $setting->max_advance_days));

        $cursor = $startLocal;
        while ($cursor->lte($maxDateLocal)) {
            $slots = $this->getSlotsForDate($organization, $setting, $service, $cursor);
            foreach ($slots as $slot) {
                if ($slot['available']) {
                    return [
                        'date' => $cursor->format('Y-m-d'),
                        'time' => $slot['start'],
                        'label' => $slot['label'],
                        'date_label' => $cursor->isSameDay($todayLocal)
                            ? 'Today'
                            : ($cursor->isSameDay($todayLocal->addDay())
                                ? 'Tomorrow'
                                : $cursor->format('D, M j')),
                    ];
                }
            }
            $cursor = $cursor->addDay();
        }

        return null;
    }

    public function hasOverlapConflict(
        string $organizationId,
        CarbonImmutable $startUtc,
        CarbonImmutable $endUtc,
        int $maxConcurrentBookings,
        ?string $ignoreBookingRequestId = null,
        ?string $ignoreAppointmentId = null,
    ): bool {
        $occupied = $this->loadOccupiedIntervals(
            $organizationId,
            $startUtc,
            $endUtc,
            $ignoreBookingRequestId,
            $ignoreAppointmentId,
        );

        $count = 0;
        foreach ($occupied as [$occStartUtc, $occEndUtc]) {
            if ($occStartUtc->lt($endUtc) && $occEndUtc->gt($startUtc)) {
                $count++;
            }
        }

        return $count >= max(1, $maxConcurrentBookings);
    }

    /**
     * Evaluate conflicts for a booking window using strict half-open [start, end)
     * math and applying buffer_minutes exactly 1x to distinguish hard overlaps
     * from turnaround buffer-gap proximities.
     *
     * @return array{
     *     has_conflict: bool,
     *     conflict_type: 'none'|'overlap'|'buffer',
     *     conflict_message: string|null,
     *     conflict_gap_minutes: int|null
     * }
     */
    public function describeConflict(
        Organization $organization,
        OnlineBookingSetting $setting,
        CarbonImmutable $startUtc,
        CarbonImmutable $endUtc,
        ?string $ignoreBookingRequestId = null,
        ?string $ignoreAppointmentId = null,
    ): array {
        $none = [
            'has_conflict' => false,
            'conflict_type' => 'none',
            'conflict_message' => null,
            'conflict_gap_minutes' => null,
        ];

        $buffer = max(0, (int) $setting->buffer_minutes);
        $maxConcurrent = $setting->effectiveMaxConcurrentBookings();
        $timezone = $organization->timezone ?: 'Asia/Manila';

        $windowStartUtc = $startUtc->subMinutes($buffer);
        $windowEndUtc = $endUtc->addMinutes($buffer);

        $entries = $this->loadOccupiedEntries(
            $organization->id,
            $windowStartUtc,
            $windowEndUtc,
            $ignoreBookingRequestId,
            $ignoreAppointmentId,
        );

        if ($entries === []) {
            return $none;
        }

        $candidateStartLocal = $startUtc->setTimezone($timezone);

        /** @var list<array{gap: int, message: string}> $hardOverlaps */
        $hardOverlaps = [];
        /** @var list<array{gap: int, message: string}> $bufferConflicts */
        $bufferConflicts = [];

        foreach ($entries as $entry) {
            $occStartUtc = $entry['start'];
            $occEndUtc = $entry['end'];
            $kindLabel = $entry['kind'] === 'appointment' ? 'appointment' : 'pending request';

            $occStartLocal = $occStartUtc->setTimezone($timezone);
            $occEndLocal = $occEndUtc->setTimezone($timezone);

            $startFmt = $occStartLocal->isSameDay($candidateStartLocal)
                ? $occStartLocal->format('g:i A')
                : $occStartLocal->format('M j, g:i A');
            $endFmt = $occEndLocal->isSameDay($occStartLocal)
                ? $occEndLocal->format('g:i A')
                : $occEndLocal->format('M j, g:i A');
            $range = "{$startFmt}–{$endFmt}";

            if ($occStartUtc->lt($endUtc) && $occEndUtc->gt($startUtc)) {
                $overlapSeconds = min($endUtc->getTimestamp(), $occEndUtc->getTimestamp())
                    - max($startUtc->getTimestamp(), $occStartUtc->getTimestamp());
                $overlapMinutes = max(1, (int) round($overlapSeconds / 60));

                $hardOverlaps[] = [
                    'gap' => -$overlapMinutes,
                    'message' => "Overlaps with {$range} {$kindLabel}",
                ];

                continue;
            }

            if ($buffer > 0 && $occStartUtc->lt($windowEndUtc) && $occEndUtc->gt($windowStartUtc)) {
                $gapSeconds = max(
                    $occStartUtc->getTimestamp() - $endUtc->getTimestamp(),
                    $startUtc->getTimestamp() - $occEndUtc->getTimestamp(),
                );
                $gapMinutes = max(0, (int) round($gapSeconds / 60));

                $message = $gapMinutes === 0
                    ? "Back-to-back with {$range} {$kindLabel} (inside {$buffer}-min buffer)"
                    : "{$gapMinutes} min from {$range} {$kindLabel} (inside {$buffer}-min buffer)";

                $bufferConflicts[] = [
                    'gap' => $gapMinutes,
                    'message' => $message,
                ];
            }
        }

        if (count($hardOverlaps) >= $maxConcurrent) {
            usort($hardOverlaps, static fn (array $a, array $b): int => $a['gap'] <=> $b['gap']);

            return [
                'has_conflict' => true,
                'conflict_type' => 'overlap',
                'conflict_message' => $hardOverlaps[0]['message'],
                'conflict_gap_minutes' => $hardOverlaps[0]['gap'],
            ];
        }

        if ($buffer > 0 && (count($hardOverlaps) + count($bufferConflicts)) >= $maxConcurrent) {
            usort($bufferConflicts, static fn (array $a, array $b): int => $a['gap'] <=> $b['gap']);

            return [
                'has_conflict' => true,
                'conflict_type' => 'buffer',
                'conflict_message' => $bufferConflicts[0]['message'],
                'conflict_gap_minutes' => $bufferConflicts[0]['gap'],
            ];
        }

        return $none;
    }

    /**
     * @return list<array{0: CarbonImmutable, 1: CarbonImmutable}>
     */
    private function loadOccupiedIntervals(
        string $organizationId,
        CarbonImmutable $rangeStartUtc,
        CarbonImmutable $rangeEndUtc,
        ?string $ignoreBookingRequestId = null,
        ?string $ignoreAppointmentId = null,
    ): array {
        return array_map(
            static fn (array $entry): array => [$entry['start'], $entry['end']],
            $this->loadOccupiedEntries(
                $organizationId,
                $rangeStartUtc,
                $rangeEndUtc,
                $ignoreBookingRequestId,
                $ignoreAppointmentId,
            ),
        );
    }

    /**
     * @return list<array{kind: 'appointment'|'pending_request', start: CarbonImmutable, end: CarbonImmutable}>
     */
    private function loadOccupiedEntries(
        string $organizationId,
        CarbonImmutable $rangeStartUtc,
        CarbonImmutable $rangeEndUtc,
        ?string $ignoreBookingRequestId = null,
        ?string $ignoreAppointmentId = null,
    ): array {
        $entries = [];

        $appointmentQuery = Appointment::withoutGlobalScopes()
            ->where('organization_id', $organizationId)
            ->whereNotIn('status', [Appointment::STATUS_CANCELLED, Appointment::STATUS_NO_SHOW])
            ->where('scheduled_start_at', '<', $rangeEndUtc)
            ->where('scheduled_end_at', '>', $rangeStartUtc);

        if ($ignoreAppointmentId !== null) {
            $appointmentQuery->where('id', '!=', $ignoreAppointmentId);
        }

        $appointments = $appointmentQuery->get(['scheduled_start_at', 'scheduled_end_at']);
        foreach ($appointments as $appointment) {
            $entries[] = [
                'kind' => 'appointment',
                'start' => CarbonImmutable::instance($appointment->scheduled_start_at)->utc(),
                'end' => CarbonImmutable::instance($appointment->scheduled_end_at)->utc(),
            ];
        }

        $pendingQuery = OnlineBookingRequest::query()
            ->where('organization_id', $organizationId)
            ->where('status', OnlineBookingRequest::STATUS_PENDING)
            ->whereNull('appointment_id')
            ->where('requested_start_at', '<', $rangeEndUtc)
            ->where('requested_end_at', '>', $rangeStartUtc);

        if ($ignoreBookingRequestId !== null) {
            $pendingQuery->where('id', '!=', $ignoreBookingRequestId);
        }

        $pendingRequests = $pendingQuery->get(['requested_start_at', 'requested_end_at']);
        foreach ($pendingRequests as $pending) {
            $entries[] = [
                'kind' => 'pending_request',
                'start' => $pending->requested_start_at->utc(),
                'end' => $pending->requested_end_at->utc(),
            ];
        }

        return $entries;
    }

    private function parseLocalTime(CarbonImmutable $dayLocal, string $timeHm): ?CarbonImmutable
    {
        if (preg_match('/^(\d{2}):(\d{2})$/', $timeHm, $matches) !== 1) {
            return null;
        }

        $hour = (int) $matches[1];
        $minute = (int) $matches[2];

        if ($hour < 0 || $hour > 23 || $minute < 0 || $minute > 59) {
            return null;
        }

        return $dayLocal->setTime($hour, $minute, 0);
    }
}
