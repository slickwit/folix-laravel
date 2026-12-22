<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Support\IntakeQrCode;
use App\Support\IntakeSubmissionPresenter;
use App\Support\PaymentPresenter;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function __invoke(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->model();

        if ($organization === null) {
            return Inertia::render('dashboard', [
                'hasOrganization' => false,
                'summary' => null,
            ]);
        }

        $timezone = $organization->timezone;
        $currency = $organization->default_currency ?? 'PHP';
        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);
        $nowLocal = CarbonImmutable::now($timezone);
        $todayStartUtc = $nowLocal->startOfDay()->utc();
        $todayEndUtc = $nowLocal->endOfDay()->utc();

        $todaySubmissionsCount = IntakeSubmission::query()
            ->whereBetween('submitted_at', [$todayStartUtc, $todayEndUtc])
            ->count();

        $unlinkedIntakeCount = IntakeSubmission::query()
            ->whereNull('client_id')
            ->count();

        $todayServiceRecordsCount = ServiceRecord::query()
            ->whereBetween('occurred_at', [$todayStartUtc, $todayEndUtc])
            ->count();

        $confirmedTodayPayments = Payment::query()
            ->where('status', Payment::STATUS_CONFIRMED)
            ->where('currency', $currency)
            ->whereBetween('paid_at', [$todayStartUtc, $todayEndUtc])
            ->get(['method', 'amount_minor']);

        $confirmedTotalMinor = 0;
        $totalsByMethod = [];

        foreach ($confirmedTodayPayments as $payment) {
            $confirmedTotalMinor += $payment->amount_minor;
            $method = $payment->method;

            if (! isset($totalsByMethod[$method])) {
                $totalsByMethod[$method] = ['totalMinor' => 0, 'count' => 0];
            }

            $totalsByMethod[$method]['totalMinor'] += $payment->amount_minor;
            $totalsByMethod[$method]['count'] += 1;
        }

        $byMethod = [];

        foreach ($methodLabels as $key => $label) {
            $byMethod[] = [
                'key' => $key,
                'label' => $label,
                'totalMinor' => $totalsByMethod[$key]['totalMinor'] ?? 0,
                'count' => $totalsByMethod[$key]['count'] ?? 0,
            ];
            unset($totalsByMethod[$key]);
        }

        foreach ($totalsByMethod as $key => $stats) {
            $byMethod[] = [
                'key' => $key,
                'label' => ucfirst(str_replace('_', ' ', $key)),
                'totalMinor' => $stats['totalMinor'],
                'count' => $stats['count'],
            ];
        }

        $pendingSummary = Payment::query()
            ->where('status', Payment::STATUS_PENDING)
            ->where('currency', $currency)
            ->selectRaw('count(*) as total_count, coalesce(sum(amount_minor), 0) as total_minor')
            ->first();

        $pendingCount = (int) ($pendingSummary?->getAttribute('total_count') ?? 0);
        $pendingTotalMinor = (int) ($pendingSummary?->getAttribute('total_minor') ?? 0);

        $todayPayments = Payment::query()
            ->with(['client:id,display_name', 'serviceRecord:id,title'])
            ->where(function ($query) use ($todayStartUtc, $todayEndUtc): void {
                $query->where(function ($confirmed) use ($todayStartUtc, $todayEndUtc): void {
                    $confirmed->where('status', Payment::STATUS_CONFIRMED)
                        ->whereBetween('paid_at', [$todayStartUtc, $todayEndUtc]);
                })
                    ->orWhereBetween('created_at', [$todayStartUtc, $todayEndUtc])
                    ->orWhereBetween('voided_at', [$todayStartUtc, $todayEndUtc])
                    ->orWhere('status', Payment::STATUS_PENDING);
            })
            ->orderByRaw('coalesce(paid_at, created_at) desc')
            ->orderByDesc('id')
            ->limit(25)
            ->get()
            ->map(static fn (Payment $payment): array => PaymentPresenter::toArray($payment, $timezone, $methodLabels))
            ->values()
            ->all();

        $recentSubmissions = IntakeSubmission::query()
            ->with([
                'formVersion',
                'intakeForm:id,name',
                'client:id,display_name,archived_at',
                'linkChanges.previousClient:id,display_name',
                'linkChanges.client:id,display_name',
                'media',
            ])
            ->orderByDesc('submitted_at')
            ->orderByDesc('id')
            ->limit(8)
            ->get()
            ->map(static fn (IntakeSubmission $submission): array => IntakeSubmissionPresenter::toArray($submission))
            ->values()
            ->all();

        $linkableClients = array_values(
            Client::query()
                ->whereNull('archived_at')
                ->orderBy('display_name')
                ->orderBy('id')
                ->limit(250)
                ->get(['id', 'display_name', 'phone'])
                ->map(static fn (Client $client): array => [
                    'id' => $client->id,
                    'displayName' => $client->display_name,
                    'phone' => $client->phone,
                ])
                ->all(),
        );

        $allClientsForPayment = array_values(
            Client::query()
                ->with(['serviceRecords' => static function ($query): void {
                    $query->select(['id', 'client_id', 'title', 'occurred_at'])
                        ->orderByDesc('occurred_at')
                        ->orderByDesc('id')
                        ->limit(20);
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

        $todayDateLocal = $nowLocal->format('Y-m-d');
        $upcomingEndDate = $nowLocal->addDays(14)->format('Y-m-d');

        $followUps = ServiceRecord::query()
            ->with(['client:id,display_name,phone'])
            ->whereNull('follow_up_completed_at')
            ->whereNotNull('next_follow_up_at')
            ->whereDate('next_follow_up_at', '<=', $upcomingEndDate)
            ->orderBy('next_follow_up_at')
            ->orderBy('id')
            ->limit(30)
            ->get(['id', 'client_id', 'title', 'occurred_at', 'next_follow_up_at', 'follow_up_note'])
            ->map(static function (ServiceRecord $record) use ($todayDateLocal, $timezone): array {
                $followUpDate = $record->next_follow_up_at?->format('Y-m-d') ?? '';
                $bucket = match (true) {
                    $followUpDate < $todayDateLocal => 'overdue',
                    $followUpDate === $todayDateLocal => 'due_today',
                    default => 'upcoming',
                };

                return [
                    'id' => $record->id,
                    'clientId' => $record->client_id,
                    'clientName' => $record->client->display_name,
                    'clientPhone' => $record->client->phone,
                    'title' => $record->title,
                    'occurredAtLocal' => $record->occurred_at->setTimezone($timezone)->format('M j, Y'),
                    'nextFollowUpAt' => $followUpDate,
                    'followUpNote' => $record->follow_up_note,
                    'bucket' => $bucket,
                ];
            })
            ->values()
            ->all();

        $publicIntakeUrl = $publishedForm !== null && $publishedForm->isAcceptingSubmissions()
            ? route('intake.show', $publishedForm)
            : null;

        $inspectedSubmission = null;
        $inspectId = $request->query('inspect');
        if (is_string($inspectId) && $inspectId !== '') {
            $inspectedModel = IntakeSubmission::query()
                ->with([
                    'formVersion',
                    'intakeForm:id,name',
                    'client:id,display_name,archived_at',
                    'linkChanges.previousClient:id,display_name',
                    'linkChanges.client:id,display_name',
                    'media',
                ])
                ->find($inspectId);

            if ($inspectedModel !== null) {
                $inspectedSubmission = IntakeSubmissionPresenter::toArray($inspectedModel);
            }
        }

        return Inertia::render('dashboard', [
            'hasOrganization' => true,
            'summary' => [
                'todayLabel' => $nowLocal->format('M j, Y'),
                'todayDateLocal' => $todayDateLocal,
                'currency' => $currency,
                'defaultPaidAtLocal' => $nowLocal->format('Y-m-d\TH:i'),
                'todaySubmissionsCount' => $todaySubmissionsCount,
                'unlinkedIntakeCount' => $unlinkedIntakeCount,
                'todayServiceRecordsCount' => $todayServiceRecordsCount,
                'confirmedTotalMinor' => $confirmedTotalMinor,
                'confirmedCount' => $confirmedTodayPayments->count(),
                'byMethod' => $byMethod,
                'pendingTotalMinor' => $pendingTotalMinor,
                'pendingCount' => $pendingCount,
                'publicIntakeUrl' => $publicIntakeUrl,
                'publicIntakeQrSvg' => $publicIntakeUrl !== null ? IntakeQrCode::svg($publicIntakeUrl) : null,
                'publicIntakeFormName' => $publicIntakeUrl !== null ? $publishedForm->name : null,
                'recentSubmissions' => $recentSubmissions,
                'inspectedSubmission' => $inspectedSubmission,
                'todayPayments' => $todayPayments,
                'followUps' => $followUps,
                'linkableClients' => $linkableClients,
                'allClientsForPayment' => $allClientsForPayment,
            ],
        ]);
    }
}
