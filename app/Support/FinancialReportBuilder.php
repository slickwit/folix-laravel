<?php

namespace App\Support;

use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use Carbon\CarbonImmutable;

/**
 * Build org-timezone-accurate financial and end-of-day reconciliation reports.
 */
final class FinancialReportBuilder
{
    /**
     * @var list<string>
     */
    public const PRESETS = ['today', 'this_week', 'this_month', 'last_month', 'custom'];

    /**
     * @param  array{preset?: ?string, date_from?: ?string, date_to?: ?string}  $params
     * @return array{
     *     filters: array{preset: string, date_from: string, date_to: string},
     *     periodLabel: string,
     *     currency: string,
     *     timezone: string,
     *     generatedAtFormatted: string,
     *     summary: array{
     *         confirmedTotalMinor: int,
     *         confirmedCount: int,
     *         pendingTotalMinor: int,
     *         pendingCount: int,
     *         voidedTotalMinor: int,
     *         voidedCount: int,
     *         serviceRecordsCount: int,
     *         submissionsCount: int
     *     },
     *     methodBreakdown: list<array{
     *         key: string,
     *         label: string,
     *         confirmedCount: int,
     *         confirmedTotalMinor: int,
     *         pendingCount: int,
     *         pendingTotalMinor: int,
     *         sharePercent: float
     *     }>,
     *     payerBreakdown: list<array{
     *         payerName: string,
     *         confirmedCount: int,
     *         confirmedTotalMinor: int,
     *         pendingCount: int,
     *         pendingTotalMinor: int,
     *         totalMinor: int
     *     }>,
     *     dailyBreakdown: list<array{
     *         date: string,
     *         label: string,
     *         visitsCount: int,
     *         confirmedCount: int,
     *         confirmedTotalMinor: int,
     *         pendingTotalMinor: int,
     *         voidedCount: int
     *     }>
     * }
     */
    public static function build(Organization $organization, array $params = []): array
    {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';
        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);

        $nowLocal = CarbonImmutable::now($timezone);
        $todayLocal = $nowLocal->startOfDay();
        $todayStr = $todayLocal->format('Y-m-d');

        $rawFrom = is_string($params['date_from'] ?? null) ? $params['date_from'] : '';
        $rawTo = is_string($params['date_to'] ?? null) ? $params['date_to'] : '';

        $preset = is_string($params['preset'] ?? null) && in_array($params['preset'], self::PRESETS, true)
            ? $params['preset']
            : (($rawFrom !== '' || $rawTo !== '') ? 'custom' : 'today');

        [$dateFromStr, $dateToStr, $periodLabel] = match ($preset) {
            'this_week' => [
                $todayLocal->startOfWeek()->format('Y-m-d'),
                $todayStr,
                'This Week',
            ],
            'this_month' => [
                $todayLocal->startOfMonth()->format('Y-m-d'),
                $todayStr,
                'This Month',
            ],
            'last_month' => [
                $todayLocal->subMonthNoOverflow()->startOfMonth()->format('Y-m-d'),
                $todayLocal->subMonthNoOverflow()->endOfMonth()->format('Y-m-d'),
                $todayLocal->subMonthNoOverflow()->format('F Y'),
            ],
            'custom' => [
                $rawFrom !== '' ? $rawFrom : $todayStr,
                $rawTo !== '' ? $rawTo : $todayStr,
                '',
            ],
            default => [
                $todayStr,
                $todayStr,
                'Today (End-of-Day)',
            ],
        };

        if ($dateFromStr > $dateToStr) {
            [$dateFromStr, $dateToStr] = [$dateToStr, $dateFromStr];
        }

        if ($periodLabel === '') {
            $periodLabel = $dateFromStr === $dateToStr ? $dateFromStr : "{$dateFromStr} to {$dateToStr}";
        }

        $startLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateFromStr, $timezone)?->startOfDay() ?? $todayLocal;
        $endLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateToStr, $timezone)?->endOfDay() ?? $nowLocal->endOfDay();

        $startUtc = $startLocal->utc();
        $endUtc = $endLocal->utc();

        $confirmedPayments = Payment::query()
            ->where('status', Payment::STATUS_CONFIRMED)
            ->where('currency', $currency)
            ->whereBetween('paid_at', [$startUtc, $endUtc])
            ->get(['paid_at', 'amount_minor', 'method', 'payer_name']);

        $pendingPayments = Payment::query()
            ->where('status', Payment::STATUS_PENDING)
            ->where('currency', $currency)
            ->whereBetween('created_at', [$startUtc, $endUtc])
            ->get(['created_at', 'amount_minor', 'method', 'payer_name']);

        $voidedPayments = Payment::query()
            ->where('status', Payment::STATUS_VOIDED)
            ->where('currency', $currency)
            ->whereRaw('COALESCE(voided_at, paid_at, created_at) BETWEEN ? AND ?', [$startUtc, $endUtc])
            ->get(['voided_at', 'paid_at', 'created_at', 'amount_minor']);

        $serviceRecords = ServiceRecord::query()
            ->whereBetween('occurred_at', [$startUtc, $endUtc])
            ->get(['occurred_at']);

        $submissionsCount = IntakeSubmission::query()
            ->whereBetween('submitted_at', [$startUtc, $endUtc])
            ->count();

        $confirmedTotalMinor = 0;
        $confirmedCount = $confirmedPayments->count();
        $pendingTotalMinor = 0;
        $pendingCount = $pendingPayments->count();
        $voidedTotalMinor = 0;
        $voidedCount = $voidedPayments->count();

        /** @var array<string, array{confirmedCount: int, confirmedTotalMinor: int, pendingCount: int, pendingTotalMinor: int}> */
        $byMethodStats = [];
        /** @var array<string, array{confirmedCount: int, confirmedTotalMinor: int, pendingCount: int, pendingTotalMinor: int}> */
        $byPayerStats = [];
        /** @var array<string, array{visitsCount: int, confirmedCount: int, confirmedTotalMinor: int, pendingTotalMinor: int, voidedCount: int}> */
        $byDayStats = [];

        foreach ($confirmedPayments as $payment) {
            $confirmedTotalMinor += $payment->amount_minor;
            $method = $payment->method;

            if (! isset($byMethodStats[$method])) {
                $byMethodStats[$method] = ['confirmedCount' => 0, 'confirmedTotalMinor' => 0, 'pendingCount' => 0, 'pendingTotalMinor' => 0];
            }
            $byMethodStats[$method]['confirmedCount']++;
            $byMethodStats[$method]['confirmedTotalMinor'] += $payment->amount_minor;

            $payer = is_string($payment->payer_name) ? trim($payment->payer_name) : '';
            if ($payer !== '') {
                if (! isset($byPayerStats[$payer])) {
                    $byPayerStats[$payer] = ['confirmedCount' => 0, 'confirmedTotalMinor' => 0, 'pendingCount' => 0, 'pendingTotalMinor' => 0];
                }
                $byPayerStats[$payer]['confirmedCount']++;
                $byPayerStats[$payer]['confirmedTotalMinor'] += $payment->amount_minor;
            }

            if ($payment->paid_at !== null) {
                $dayKey = $payment->paid_at->setTimezone($timezone)->format('Y-m-d');
                if (! isset($byDayStats[$dayKey])) {
                    $byDayStats[$dayKey] = ['visitsCount' => 0, 'confirmedCount' => 0, 'confirmedTotalMinor' => 0, 'pendingTotalMinor' => 0, 'voidedCount' => 0];
                }
                $byDayStats[$dayKey]['confirmedCount']++;
                $byDayStats[$dayKey]['confirmedTotalMinor'] += $payment->amount_minor;
            }
        }

        foreach ($pendingPayments as $payment) {
            $pendingTotalMinor += $payment->amount_minor;
            $method = $payment->method;

            if (! isset($byMethodStats[$method])) {
                $byMethodStats[$method] = ['confirmedCount' => 0, 'confirmedTotalMinor' => 0, 'pendingCount' => 0, 'pendingTotalMinor' => 0];
            }
            $byMethodStats[$method]['pendingCount']++;
            $byMethodStats[$method]['pendingTotalMinor'] += $payment->amount_minor;

            $payer = is_string($payment->payer_name) ? trim($payment->payer_name) : '';
            if ($payer !== '') {
                if (! isset($byPayerStats[$payer])) {
                    $byPayerStats[$payer] = ['confirmedCount' => 0, 'confirmedTotalMinor' => 0, 'pendingCount' => 0, 'pendingTotalMinor' => 0];
                }
                $byPayerStats[$payer]['pendingCount']++;
                $byPayerStats[$payer]['pendingTotalMinor'] += $payment->amount_minor;
            }

            if ($payment->created_at !== null) {
                $dayKey = $payment->created_at->setTimezone($timezone)->format('Y-m-d');
                if (! isset($byDayStats[$dayKey])) {
                    $byDayStats[$dayKey] = ['visitsCount' => 0, 'confirmedCount' => 0, 'confirmedTotalMinor' => 0, 'pendingTotalMinor' => 0, 'voidedCount' => 0];
                }
                $byDayStats[$dayKey]['pendingTotalMinor'] += $payment->amount_minor;
            }
        }

        foreach ($voidedPayments as $payment) {
            $voidedTotalMinor += $payment->amount_minor;
            $ts = $payment->voided_at ?? $payment->paid_at ?? $payment->created_at;
            if ($ts !== null) {
                $dayKey = $ts->setTimezone($timezone)->format('Y-m-d');
                if (! isset($byDayStats[$dayKey])) {
                    $byDayStats[$dayKey] = ['visitsCount' => 0, 'confirmedCount' => 0, 'confirmedTotalMinor' => 0, 'pendingTotalMinor' => 0, 'voidedCount' => 0];
                }
                $byDayStats[$dayKey]['voidedCount']++;
            }
        }

        foreach ($serviceRecords as $record) {
            $dayKey = $record->occurred_at->setTimezone($timezone)->format('Y-m-d');
            if (! isset($byDayStats[$dayKey])) {
                $byDayStats[$dayKey] = ['visitsCount' => 0, 'confirmedCount' => 0, 'confirmedTotalMinor' => 0, 'pendingTotalMinor' => 0, 'voidedCount' => 0];
            }
            $byDayStats[$dayKey]['visitsCount']++;
        }

        // Method breakdown preserving configured methods + any extra recorded methods.
        $methodBreakdown = [];
        foreach ($methodLabels as $key => $label) {
            $stats = $byMethodStats[$key] ?? ['confirmedCount' => 0, 'confirmedTotalMinor' => 0, 'pendingCount' => 0, 'pendingTotalMinor' => 0];
            $methodBreakdown[] = [
                'key' => $key,
                'label' => $label,
                'confirmedCount' => $stats['confirmedCount'],
                'confirmedTotalMinor' => $stats['confirmedTotalMinor'],
                'pendingCount' => $stats['pendingCount'],
                'pendingTotalMinor' => $stats['pendingTotalMinor'],
                'sharePercent' => $confirmedTotalMinor > 0
                    ? round(($stats['confirmedTotalMinor'] / $confirmedTotalMinor) * 100, 1)
                    : 0.0,
            ];
            unset($byMethodStats[$key]);
        }

        foreach ($byMethodStats as $key => $stats) {
            $methodBreakdown[] = [
                'key' => $key,
                'label' => ucfirst(str_replace('_', ' ', $key)),
                'confirmedCount' => $stats['confirmedCount'],
                'confirmedTotalMinor' => $stats['confirmedTotalMinor'],
                'pendingCount' => $stats['pendingCount'],
                'pendingTotalMinor' => $stats['pendingTotalMinor'],
                'sharePercent' => $confirmedTotalMinor > 0
                    ? round(($stats['confirmedTotalMinor'] / $confirmedTotalMinor) * 100, 1)
                    : 0.0,
            ];
        }

        // Third-party payer breakdown sorted by total descending.
        $payerBreakdown = [];
        foreach ($byPayerStats as $payerName => $stats) {
            $payerBreakdown[] = [
                'payerName' => $payerName,
                'confirmedCount' => $stats['confirmedCount'],
                'confirmedTotalMinor' => $stats['confirmedTotalMinor'],
                'pendingCount' => $stats['pendingCount'],
                'pendingTotalMinor' => $stats['pendingTotalMinor'],
                'totalMinor' => $stats['confirmedTotalMinor'] + $stats['pendingTotalMinor'],
            ];
        }
        usort($payerBreakdown, static fn (array $a, array $b): int => ($b['totalMinor'] <=> $a['totalMinor']) ?: strcmp($a['payerName'], $b['payerName']));

        // Daily breakdown across every day in range.
        $dailyBreakdown = [];
        $cursor = $startLocal;
        $endDay = $endLocal->startOfDay();

        while ($cursor->lte($endDay)) {
            $dateKey = $cursor->format('Y-m-d');
            $dayStats = $byDayStats[$dateKey] ?? ['visitsCount' => 0, 'confirmedCount' => 0, 'confirmedTotalMinor' => 0, 'pendingTotalMinor' => 0, 'voidedCount' => 0];

            $dailyBreakdown[] = [
                'date' => $dateKey,
                'label' => $cursor->format('M j, Y'),
                'visitsCount' => $dayStats['visitsCount'],
                'confirmedCount' => $dayStats['confirmedCount'],
                'confirmedTotalMinor' => $dayStats['confirmedTotalMinor'],
                'pendingTotalMinor' => $dayStats['pendingTotalMinor'],
                'voidedCount' => $dayStats['voidedCount'],
            ];

            $cursor = $cursor->addDay();
        }

        return [
            'filters' => [
                'preset' => $preset,
                'date_from' => $dateFromStr,
                'date_to' => $dateToStr,
            ],
            'periodLabel' => $periodLabel,
            'currency' => $currency,
            'timezone' => $timezone,
            'generatedAtFormatted' => $nowLocal->format('M j, Y, g:i A'),
            'summary' => [
                'confirmedTotalMinor' => $confirmedTotalMinor,
                'confirmedCount' => $confirmedCount,
                'pendingTotalMinor' => $pendingTotalMinor,
                'pendingCount' => $pendingCount,
                'voidedTotalMinor' => $voidedTotalMinor,
                'voidedCount' => $voidedCount,
                'serviceRecordsCount' => $serviceRecords->count(),
                'submissionsCount' => $submissionsCount,
            ],
            'methodBreakdown' => $methodBreakdown,
            'payerBreakdown' => $payerBreakdown,
            'dailyBreakdown' => $dailyBreakdown,
        ];
    }
}
