<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Payment;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Support\IntakeQrCode;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    /**
     * @var list<string>
     */
    private const RANGES = ['7d', '30d', 'month'];

    public function __invoke(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->model();

        if ($organization === null) {
            return Inertia::render('dashboard', [
                'hasOrganization' => false,
                'summary' => null,
            ]);
        }

        $validated = $request->validate([
            'range' => ['nullable', Rule::in(self::RANGES)],
        ]);

        $range = is_string($validated['range'] ?? null) ? $validated['range'] : '30d';
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';
        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);

        $nowLocal = CarbonImmutable::now($timezone);
        $todayLocal = $nowLocal->startOfDay();
        $todayDateLocal = $todayLocal->format('Y-m-d');
        $periodEndLocal = $nowLocal->endOfDay();

        [$periodStartLocal, $prevStartLocal, $prevEndLocal, $rangeLabel, $comparisonLabel] = match ($range) {
            '7d' => [
                $todayLocal->subDays(6),
                $todayLocal->subDays(13),
                $todayLocal->subDays(7)->endOfDay(),
                'Last 7 Days',
                'vs. prior 7 days',
            ],
            'month' => [
                $todayLocal->startOfMonth(),
                $todayLocal->subMonthNoOverflow()->startOfMonth(),
                $todayLocal->subMonthNoOverflow()->startOfMonth()
                    ->addDays($todayLocal->day - 1)
                    ->min($todayLocal->subMonthNoOverflow()->endOfMonth())
                    ->endOfDay(),
                'This Month',
                'vs. prior month',
            ],
            default => [
                $todayLocal->subDays(29),
                $todayLocal->subDays(59),
                $todayLocal->subDays(30)->endOfDay(),
                'Last 30 Days',
                'vs. prior 30 days',
            ],
        };

        $startUtc = $periodStartLocal->utc();
        $endUtc = $periodEndLocal->utc();
        $prevStartUtc = $prevStartLocal->utc();
        $prevEndUtc = $prevEndLocal->utc();

        // 1. Confirmed payments in selected period (excludes pending and voided).
        $confirmedPayments = Payment::query()
            ->where('status', Payment::STATUS_CONFIRMED)
            ->where('currency', $currency)
            ->whereBetween('paid_at', [$startUtc, $endUtc])
            ->get(['paid_at', 'amount_minor', 'method']);

        $confirmedTotalMinor = 0;
        $dailyRevenueMinor = [];
        $totalsByMethod = [];

        foreach ($confirmedPayments as $payment) {
            $confirmedTotalMinor += $payment->amount_minor;
            $method = $payment->method;

            if (! isset($totalsByMethod[$method])) {
                $totalsByMethod[$method] = ['totalMinor' => 0, 'count' => 0];
            }

            $totalsByMethod[$method]['totalMinor'] += $payment->amount_minor;
            $totalsByMethod[$method]['count'] += 1;

            if ($payment->paid_at !== null) {
                $dayKey = $payment->paid_at->setTimezone($timezone)->format('Y-m-d');
                $dailyRevenueMinor[$dayKey] = ($dailyRevenueMinor[$dayKey] ?? 0) + $payment->amount_minor;
            }
        }

        $confirmedCount = $confirmedPayments->count();

        // 2. Previous period confirmed revenue for delta comparison.
        $previousConfirmedRow = Payment::query()
            ->where('status', Payment::STATUS_CONFIRMED)
            ->where('currency', $currency)
            ->whereBetween('paid_at', [$prevStartUtc, $prevEndUtc])
            ->selectRaw('count(*) as row_count, coalesce(sum(amount_minor), 0) as total_minor')
            ->first();

        $previousConfirmedTotalMinor = (int) ($previousConfirmedRow?->getAttribute('total_minor') ?? 0);
        $revenueDeltaPercent = $previousConfirmedTotalMinor > 0
            ? round((($confirmedTotalMinor - $previousConfirmedTotalMinor) / $previousConfirmedTotalMinor) * 100, 1)
            : null;

        // 3. Current pending receivables (org-wide).
        $pendingSummary = Payment::query()
            ->where('status', Payment::STATUS_PENDING)
            ->where('currency', $currency)
            ->selectRaw('count(*) as total_count, coalesce(sum(amount_minor), 0) as total_minor')
            ->first();

        $pendingCount = (int) ($pendingSummary?->getAttribute('total_count') ?? 0);
        $pendingTotalMinor = (int) ($pendingSummary?->getAttribute('total_minor') ?? 0);

        // 4. Service records (current + daily buckets + previous period).
        $periodRecords = ServiceRecord::query()
            ->whereBetween('occurred_at', [$startUtc, $endUtc])
            ->get(['occurred_at']);

        $serviceRecordsCount = $periodRecords->count();
        $dailyVisitsCount = [];

        foreach ($periodRecords as $record) {
            $dayKey = $record->occurred_at->setTimezone($timezone)->format('Y-m-d');
            $dailyVisitsCount[$dayKey] = ($dailyVisitsCount[$dayKey] ?? 0) + 1;
        }

        $previousServiceRecordsCount = ServiceRecord::query()
            ->whereBetween('occurred_at', [$prevStartUtc, $prevEndUtc])
            ->count();

        // 5. Check-ins (current + previous period + org-wide unlinked).
        $submissionsCount = IntakeSubmission::query()
            ->whereBetween('submitted_at', [$startUtc, $endUtc])
            ->count();

        $previousSubmissionsCount = IntakeSubmission::query()
            ->whereBetween('submitted_at', [$prevStartUtc, $prevEndUtc])
            ->count();

        $unlinkedIntakeCount = IntakeSubmission::query()
            ->whereNull('client_id')
            ->count();

        // 6. Zero-filled daily trend array.
        $trend = [];
        $cursor = $periodStartLocal;

        while ($cursor->lte($todayLocal)) {
            $dateKey = $cursor->format('Y-m-d');
            $revMinor = $dailyRevenueMinor[$dateKey] ?? 0;

            $trend[] = [
                'date' => $dateKey,
                'label' => $cursor->format('M j'),
                'revenueMinor' => $revMinor,
                'revenueMajor' => round($revMinor / 100, 2),
                'visitsCount' => $dailyVisitsCount[$dateKey] ?? 0,
            ];

            $cursor = $cursor->addDay();
        }

        // 7. Payment method mix sorted by revenue descending.
        $byMethod = [];
        $orderIndex = 0;

        foreach ($methodLabels as $key => $label) {
            $totalMinor = $totalsByMethod[$key]['totalMinor'] ?? 0;
            $count = $totalsByMethod[$key]['count'] ?? 0;
            $byMethod[] = [
                'key' => $key,
                'label' => $label,
                'totalMinor' => $totalMinor,
                'count' => $count,
                'sharePercent' => $confirmedTotalMinor > 0
                    ? round(($totalMinor / $confirmedTotalMinor) * 100, 1)
                    : 0.0,
                '_order' => $orderIndex++,
            ];
            unset($totalsByMethod[$key]);
        }

        foreach ($totalsByMethod as $key => $stats) {
            $byMethod[] = [
                'key' => $key,
                'label' => ucfirst(str_replace('_', ' ', $key)),
                'totalMinor' => $stats['totalMinor'],
                'count' => $stats['count'],
                'sharePercent' => $confirmedTotalMinor > 0
                    ? round(($stats['totalMinor'] / $confirmedTotalMinor) * 100, 1)
                    : 0.0,
                '_order' => $orderIndex++,
            ];
        }

        usort($byMethod, static fn (array $a, array $b): int => ($b['totalMinor'] <=> $a['totalMinor']) ?: ($a['_order'] <=> $b['_order']));

        $byMethod = array_map(static function (array $item): array {
            unset($item['_order']);

            return $item;
        }, $byMethod);

        // 8. Needs Attention compact strips (top 3 each).
        $unlinkedItems = IntakeSubmission::query()
            ->with(['formVersion:id,name', 'intakeForm:id,name'])
            ->whereNull('client_id')
            ->orderByDesc('submitted_at')
            ->orderByDesc('id')
            ->limit(3)
            ->get(['id', 'intake_form_id', 'form_version_id', 'signer_name', 'answers', 'submitted_at'])
            ->map(static function (IntakeSubmission $submission): array {
                $answers = $submission->answers;
                $name = $submission->signer_name;
                $phone = null;

                foreach (['full_name', 'name', 'client_name'] as $nameKey) {
                    if (is_string($answers[$nameKey] ?? null) && trim($answers[$nameKey]) !== '') {
                        $name = trim($answers[$nameKey]);
                        break;
                    }
                }

                foreach (['mobile_number', 'phone', 'contact_number'] as $phoneKey) {
                    if (is_string($answers[$phoneKey] ?? null) && trim($answers[$phoneKey]) !== '') {
                        $phone = trim($answers[$phoneKey]);
                        break;
                    }
                }

                $formName = $submission->formVersion !== null
                    ? $submission->formVersion->name
                    : ($submission->intakeForm !== null ? $submission->intakeForm->name : 'Intake Form');

                return [
                    'id' => $submission->id,
                    'displayName' => $name !== null && trim($name) !== '' ? trim($name) : 'Unnamed Respondent',
                    'phone' => $phone,
                    'formName' => $formName,
                    'submittedAt' => $submission->submitted_at->toIso8601String(),
                ];
            })
            ->values()
            ->all();

        $dueFollowUpsBase = ServiceRecord::query()
            ->whereNull('follow_up_completed_at')
            ->whereNotNull('next_follow_up_at')
            ->whereDate('next_follow_up_at', '<=', $todayDateLocal);

        $overdueCount = (clone $dueFollowUpsBase)
            ->whereDate('next_follow_up_at', '<', $todayDateLocal)
            ->count();

        $dueTodayCount = (clone $dueFollowUpsBase)
            ->whereDate('next_follow_up_at', '=', $todayDateLocal)
            ->count();

        $dueFollowUpItems = (clone $dueFollowUpsBase)
            ->with(['client:id,display_name,phone'])
            ->orderBy('next_follow_up_at')
            ->orderBy('id')
            ->limit(3)
            ->get(['id', 'client_id', 'title', 'next_follow_up_at', 'follow_up_note'])
            ->map(static function (ServiceRecord $record) use ($todayDateLocal): array {
                $followUpDate = $record->next_follow_up_at?->format('Y-m-d') ?? '';

                return [
                    'id' => $record->id,
                    'clientId' => $record->client_id,
                    'clientName' => $record->client->display_name,
                    'clientPhone' => $record->client->phone,
                    'title' => $record->title,
                    'nextFollowUpAt' => $followUpDate,
                    'followUpNote' => $record->follow_up_note,
                    'bucket' => $followUpDate < $todayDateLocal ? 'overdue' : 'due_today',
                ];
            })
            ->values()
            ->all();

        $pendingPaymentItems = Payment::query()
            ->with(['client:id,display_name', 'serviceRecord:id,title'])
            ->where('status', Payment::STATUS_PENDING)
            ->where('currency', $currency)
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(3)
            ->get(['id', 'client_id', 'service_record_id', 'amount_minor', 'currency', 'method', 'payer_name', 'created_at'])
            ->map(static fn (Payment $payment): array => [
                'id' => $payment->id,
                'clientId' => $payment->client_id,
                'clientName' => $payment->client->display_name,
                'serviceRecordTitle' => $payment->serviceRecord?->title,
                'amountMinor' => $payment->amount_minor,
                'currency' => $payment->currency,
                'methodLabel' => $methodLabels[$payment->method] ?? ucfirst(str_replace('_', ' ', $payment->method)),
                'payerName' => $payment->payer_name,
                'createdAt' => $payment->created_at?->toIso8601String(),
            ])
            ->values()
            ->all();

        // 9. Quick actions support.
        $allClientsForPayment = array_values(
            Client::query()
                ->whereNull('archived_at')
                ->with(['serviceRecords' => static function ($query): void {
                    $query->select(['id', 'client_id', 'service_catalog_item_id', 'title', 'occurred_at'])
                        ->with('catalogItem:id,default_price_minor')
                        ->orderByDesc('occurred_at')
                        ->limit(25);
                }])
                ->orderBy('display_name')
                ->orderBy('id')
                ->limit(250)
                ->get(['id', 'display_name', 'phone', 'archived_at'])
                ->map(static fn (Client $client): array => [
                    'id' => $client->id,
                    'displayName' => $client->display_name,
                    'phone' => $client->phone,
                    'isArchived' => $client->isArchived(),
                    'serviceRecords' => array_values(
                        $client->serviceRecords
                            ->map(static fn (ServiceRecord $record): array => [
                                'id' => $record->id,
                                'title' => $record->title,
                                'occurredAt' => $record->occurred_at->toIso8601String(),
                                'defaultPriceFormatted' => $record->catalogItem !== null
                                    ? number_format($record->catalogItem->default_price_minor / 100, 2, '.', '')
                                    : null,
                            ])
                            ->all(),
                    ),
                ])
                ->all(),
        );

        $publishedForm = IntakeForm::query()
            ->where('status', IntakeForm::STATUS_PUBLISHED)
            ->orderByDesc('published_at')
            ->first();

        $publicIntakeUrl = $publishedForm !== null && $publishedForm->isAcceptingSubmissions()
            ? route('intake.show', $publishedForm)
            : null;

        $clientsTotal = Client::query()->count();
        $serviceRecordsTotal = ServiceRecord::query()->count();
        $showOnboarding = $clientsTotal === 0 && $serviceRecordsTotal === 0;

        return Inertia::render('dashboard', [
            'hasOrganization' => true,
            'summary' => [
                'range' => $range,
                'rangeLabel' => $rangeLabel,
                'comparisonLabel' => $comparisonLabel,
                'todayLabel' => $nowLocal->format('M j, Y'),
                'todayDateLocal' => $todayDateLocal,
                'timezone' => $timezone,
                'currency' => $currency,
                'defaultPaidAtLocal' => $nowLocal->format('Y-m-d\TH:i'),
                'confirmedTotalMinor' => $confirmedTotalMinor,
                'confirmedCount' => $confirmedCount,
                'previousConfirmedTotalMinor' => $previousConfirmedTotalMinor,
                'revenueDeltaPercent' => $revenueDeltaPercent,
                'pendingTotalMinor' => $pendingTotalMinor,
                'pendingCount' => $pendingCount,
                'serviceRecordsCount' => $serviceRecordsCount,
                'previousServiceRecordsCount' => $previousServiceRecordsCount,
                'submissionsCount' => $submissionsCount,
                'previousSubmissionsCount' => $previousSubmissionsCount,
                'unlinkedIntakeCount' => $unlinkedIntakeCount,
                'trend' => $trend,
                'byMethod' => $byMethod,
                'needsAttention' => [
                    'unlinkedCheckIns' => [
                        'count' => $unlinkedIntakeCount,
                        'items' => $unlinkedItems,
                    ],
                    'dueFollowUps' => [
                        'count' => $overdueCount + $dueTodayCount,
                        'overdueCount' => $overdueCount,
                        'dueTodayCount' => $dueTodayCount,
                        'items' => $dueFollowUpItems,
                    ],
                    'pendingPayments' => [
                        'count' => $pendingCount,
                        'totalMinor' => $pendingTotalMinor,
                        'items' => $pendingPaymentItems,
                    ],
                ],
                'publicIntakeUrl' => $publicIntakeUrl,
                'publicIntakeQrSvg' => $publicIntakeUrl !== null ? IntakeQrCode::svg($publicIntakeUrl) : null,
                'publicIntakeFormName' => $publicIntakeUrl !== null ? $publishedForm->name : null,
                'allClientsForPayment' => $allClientsForPayment,
                'showOnboarding' => $showOnboarding,
                'onboarding' => $showOnboarding ? [
                    'hasCatalogItems' => ServiceCatalogItem::query()->exists(),
                    'hasPublishedForm' => $publishedForm !== null,
                    'hasAppointmentOrClient' => Appointment::query()->exists(),
                ] : null,
            ],
        ]);
    }
}
