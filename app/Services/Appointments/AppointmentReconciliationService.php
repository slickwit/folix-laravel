<?php

namespace App\Services\Appointments;

use App\Models\Appointment;
use App\Models\OnlineBookingSetting;
use App\Models\Organization;
use Carbon\CarbonImmutable;

final class AppointmentReconciliationService
{
    public const DEFAULT_GRACE_MINUTES = 30;

    public const OLDER_RECORD_DAYS = 30;

    public function graceMinutesFor(Organization $organization): int
    {
        $value = OnlineBookingSetting::query()
            ->where('organization_id', $organization->id)
            ->value('missed_grace_minutes');

        if ($value === null) {
            return self::DEFAULT_GRACE_MINUTES;
        }

        return max(0, (int) $value);
    }

    /**
     * Compute reconciliation flags strictly in the organization's local timezone.
     *
     * @return array{isPastDue: bool, isPastDate: bool, isOlderRecord: bool}
     */
    public function flagsFor(
        Appointment $appointment,
        CarbonImmutable $nowLocal,
        int $graceMinutes,
        string $timezone,
    ): array {
        $startLocal = $appointment->scheduled_start_at->setTimezone($timezone);
        $startDateLocal = $startLocal->format('Y-m-d');
        $todayDateLocal = $nowLocal->format('Y-m-d');
        $olderCutoffDate = $nowLocal->startOfDay()->subDays(self::OLDER_RECORD_DAYS)->format('Y-m-d');
        $pastDueCutoffUtc = $nowLocal->subMinutes(max(0, $graceMinutes))->utc();

        $isOpenPreCompletion = $appointment->status === Appointment::STATUS_SCHEDULED;

        return [
            'isPastDue' => $isOpenPreCompletion && $appointment->scheduled_end_at->utc()->lte($pastDueCutoffUtc),
            'isPastDate' => $startDateLocal < $todayDateLocal,
            'isOlderRecord' => $startDateLocal < $olderCutoffDate,
        ];
    }

    public function pastDueCount(CarbonImmutable $nowLocal, int $graceMinutes): int
    {
        $cutoffUtc = $nowLocal->subMinutes(max(0, $graceMinutes))->utc();

        return Appointment::query()
            ->where('status', Appointment::STATUS_SCHEDULED)
            ->where('scheduled_end_at', '<=', $cutoffUtc)
            ->count();
    }

    /**
     * @return array{open: int, total: int}
     */
    public function periodOpenAndTotalCounts(
        CarbonImmutable $periodStartLocal,
        CarbonImmutable $periodEndLocal,
    ): array {
        $startUtc = $periodStartLocal->utc();
        $endUtc = $periodEndLocal->utc();

        $total = Appointment::query()
            ->whereBetween('scheduled_start_at', [$startUtc, $endUtc])
            ->count();

        $open = Appointment::query()
            ->whereBetween('scheduled_start_at', [$startUtc, $endUtc])
            ->where('status', Appointment::STATUS_SCHEDULED)
            ->count();

        return [
            'open' => $open,
            'total' => $total,
        ];
    }
}
