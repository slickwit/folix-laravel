<?php

namespace App\Services\Appointments;

use App\Models\Appointment;
use App\Models\OnlineBookingRequest;
use App\Models\Organization;
use Carbon\CarbonImmutable;

final class AppointmentOverlapService
{
    /**
     * @return array{
     *     hasOverlap: bool,
     *     totalCount: int,
     *     conflicts: list<array{
     *         id: string,
     *         kind: 'appointment'|'online_request',
     *         clientName: string,
     *         serviceName: string,
     *         startLabel: string,
     *         endLabel: string,
     *         status: string,
     *         referenceCode: string|null
     *     }>
     * }
     */
    public function check(
        Organization $organization,
        CarbonImmutable $startUtc,
        CarbonImmutable $endUtc,
        ?string $excludeAppointmentId = null,
        int $limit = 5,
    ): array {
        if ($endUtc->lte($startUtc)) {
            return [
                'hasOverlap' => false,
                'totalCount' => 0,
                'conflicts' => [],
            ];
        }

        $timezone = $organization->timezone ?: 'Asia/Manila';

        $appointmentQuery = Appointment::withoutGlobalScopes()
            ->where('organization_id', $organization->id)
            ->whereNotIn('status', [Appointment::STATUS_CANCELLED, Appointment::STATUS_NO_SHOW])
            ->where('scheduled_start_at', '<', $endUtc)
            ->where('scheduled_end_at', '>', $startUtc);

        if ($excludeAppointmentId !== null && $excludeAppointmentId !== '') {
            $appointmentQuery->where('id', '!=', $excludeAppointmentId);
        }

        $appointments = $appointmentQuery->get([
            'id',
            'client_name',
            'title',
            'scheduled_start_at',
            'scheduled_end_at',
            'status',
        ]);

        $pendingRequests = OnlineBookingRequest::query()
            ->where('organization_id', $organization->id)
            ->where('status', OnlineBookingRequest::STATUS_PENDING)
            ->whereNull('appointment_id')
            ->where('requested_start_at', '<', $endUtc)
            ->where('requested_end_at', '>', $startUtc)
            ->get([
                'id',
                'client_name',
                'service_name_snapshot',
                'requested_start_at',
                'requested_end_at',
                'status',
                'reference_code',
            ]);

        /** @var list<array{
         *     sortTs: int,
         *     sortId: string,
         *     data: array{
         *         id: string,
         *         kind: 'appointment'|'online_request',
         *         clientName: string,
         *         serviceName: string,
         *         startLabel: string,
         *         endLabel: string,
         *         status: string,
         *         referenceCode: string|null
         *     }
         * }> $merged */
        $merged = [];

        foreach ($appointments as $appointment) {
            $startLocal = CarbonImmutable::instance($appointment->scheduled_start_at)->setTimezone($timezone);
            $endLocal = CarbonImmutable::instance($appointment->scheduled_end_at)->setTimezone($timezone);

            $merged[] = [
                'sortTs' => $startLocal->getTimestamp(),
                'sortId' => $appointment->id,
                'data' => [
                    'id' => $appointment->id,
                    'kind' => 'appointment',
                    'clientName' => $appointment->client_name,
                    'serviceName' => $appointment->title,
                    'startLabel' => $startLocal->format('g:i A'),
                    'endLabel' => $endLocal->format('g:i A'),
                    'status' => $appointment->status,
                    'referenceCode' => null,
                ],
            ];
        }

        foreach ($pendingRequests as $pending) {
            $startLocal = $pending->requested_start_at->setTimezone($timezone);
            $endLocal = $pending->requested_end_at->setTimezone($timezone);

            $merged[] = [
                'sortTs' => $startLocal->getTimestamp(),
                'sortId' => $pending->id,
                'data' => [
                    'id' => $pending->id,
                    'kind' => 'online_request',
                    'clientName' => $pending->client_name,
                    'serviceName' => $pending->service_name_snapshot,
                    'startLabel' => $startLocal->format('g:i A'),
                    'endLabel' => $endLocal->format('g:i A'),
                    'status' => $pending->status,
                    'referenceCode' => $pending->reference_code,
                ],
            ];
        }

        usort($merged, static function (array $a, array $b): int {
            if ($a['sortTs'] !== $b['sortTs']) {
                return $a['sortTs'] <=> $b['sortTs'];
            }

            return strcmp($a['sortId'], $b['sortId']);
        });

        $totalCount = count($merged);
        $sliced = array_slice($merged, 0, max(1, $limit));
        $conflicts = array_map(static fn (array $entry): array => $entry['data'], $sliced);

        return [
            'hasOverlap' => $totalCount > 0,
            'totalCount' => $totalCount,
            'conflicts' => $conflicts,
        ];
    }
}
