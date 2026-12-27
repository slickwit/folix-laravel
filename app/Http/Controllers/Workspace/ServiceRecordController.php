<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Services\ServiceRecordQueryService;
use App\Support\TablePagination;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class ServiceRecordController extends Controller
{
    public function index(
        Request $request,
        WorkspaceOrganization $workspace,
        ServiceRecordQueryService $queryService,
    ): Response {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [ServiceRecord::class, $organization]);

        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'follow_up' => ['nullable', Rule::in(ServiceRecordQueryService::FOLLOW_UP_FILTERS)],
            'billing_status' => ['nullable', Rule::in(ServiceRecordQueryService::BILLING_STATUS_FILTERS)],
            'provider' => ['nullable', 'string', 'max:36'],
        ]);

        $filters = [
            'search' => trim((string) ($validated['search'] ?? '')),
            'date_from' => is_string($validated['date_from'] ?? null) ? $validated['date_from'] : '',
            'date_to' => is_string($validated['date_to'] ?? null) ? $validated['date_to'] : '',
            'follow_up' => is_string($validated['follow_up'] ?? null) ? $validated['follow_up'] : 'all',
            'billing_status' => is_string($validated['billing_status'] ?? null) ? $validated['billing_status'] : 'all',
            'provider' => is_string($validated['provider'] ?? null) && $validated['provider'] !== '' ? $validated['provider'] : 'all',
        ];

        return Inertia::render(
            'workspace/service-records/index',
            $queryService->buildIndexPayload($organization, $filters, $request),
        );
    }

    public function print(
        Request $request,
        WorkspaceOrganization $workspace,
        ServiceRecordQueryService $queryService,
    ): Response {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [ServiceRecord::class, $organization]);

        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'follow_up' => ['nullable', Rule::in(ServiceRecordQueryService::FOLLOW_UP_FILTERS)],
            'billing_status' => ['nullable', Rule::in(ServiceRecordQueryService::BILLING_STATUS_FILTERS)],
            'provider' => ['nullable', 'string', 'max:36'],
        ]);

        $search = trim((string) ($validated['search'] ?? ''));
        $dateFrom = is_string($validated['date_from'] ?? null) ? $validated['date_from'] : '';
        $dateTo = is_string($validated['date_to'] ?? null) ? $validated['date_to'] : '';
        $followUp = is_string($validated['follow_up'] ?? null) ? $validated['follow_up'] : 'all';
        $billingStatus = is_string($validated['billing_status'] ?? null) ? $validated['billing_status'] : 'all';
        $provider = is_string($validated['provider'] ?? null) && $validated['provider'] !== '' ? $validated['provider'] : 'all';
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';
        $ids = TablePagination::parseSelectedIds($request);
        $labels = WorkspaceOrganization::labelsFor($organization);

        if ($dateFrom !== '' && $dateTo !== '' && $dateFrom > $dateTo) {
            [$dateFrom, $dateTo] = [$dateTo, $dateFrom];
        }

        $query = ServiceRecord::query()
            ->with([
                'client:id,display_name,phone,email',
                'recordedBy:id,name',
                'assignedUser:id,name',
                'payments:id,service_record_id,amount_minor,currency,status',
            ]);

        if ($ids !== []) {
            $query->whereIn('id', $ids);
        } else {
            match ($followUp) {
                'open' => $query->whereNotNull('next_follow_up_at')->whereNull('follow_up_completed_at'),
                'completed' => $query->whereNotNull('next_follow_up_at')->whereNotNull('follow_up_completed_at'),
                'none' => $query->whereNull('next_follow_up_at'),
                default => null,
            };

            $queryService->applyBillingStatusFilter($query, $billingStatus);

            if ($provider === 'unassigned') {
                $query->whereNull('assigned_user_id');
            } elseif ($provider !== 'all' && ctype_digit($provider)) {
                $query->where('assigned_user_id', (int) $provider);
            }

            if ($dateFrom !== '') {
                $startLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateFrom, $timezone);
                if ($startLocal !== null) {
                    $query->where('occurred_at', '>=', $startLocal->startOfDay()->utc());
                }
            }

            if ($dateTo !== '') {
                $endLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateTo, $timezone);
                if ($endLocal !== null) {
                    $query->where('occurred_at', '<=', $endLocal->endOfDay()->utc());
                }
            }

            if ($search !== '') {
                $queryService->applySearch($query, $search);
            }
        }

        $items = $query
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->limit(TablePagination::PRINT_CAP + 1)
            ->get();

        $truncated = $items->count() > TablePagination::PRINT_CAP;
        $rows = $items->take(TablePagination::PRINT_CAP)->map(static function (ServiceRecord $record) use ($timezone, $currency): array {
            $confirmedMinor = (int) $record->payments->where('status', Payment::STATUS_CONFIRMED)->sum('amount_minor');

            return [
                'date' => $record->occurred_at->setTimezone($timezone)->format('M j, Y g:i A'),
                'client' => $record->client->display_name,
                'title' => $record->title,
                'billed' => $record->billed_amount_minor !== null ? $currency.' '.number_format($record->billed_amount_minor / 100, 2) : '—',
                'paid' => $confirmedMinor > 0 ? $currency.' '.number_format($confirmedMinor / 100, 2) : '—',
                'provider' => $record->relationLoaded('assignedUser') && $record->assignedUser !== null ? $record->assignedUser->name : 'Unassigned',
                'recordedBy' => $record->relationLoaded('recordedBy') && $record->recordedBy !== null ? $record->recordedBy->name : '—',
            ];
        })->values()->all();

        $activeFilters = [];
        if ($ids !== []) {
            $activeFilters[] = ['label' => 'Selection', 'value' => count($ids).' selected'];
        } else {
            if ($billingStatus !== 'all') {
                $activeFilters[] = ['label' => 'Billing', 'value' => ucfirst($billingStatus)];
            }
            if ($followUp !== 'all') {
                $activeFilters[] = ['label' => 'Follow-Up', 'value' => ucfirst($followUp)];
            }
            if ($dateFrom !== '' || $dateTo !== '') {
                $activeFilters[] = ['label' => 'Dates', 'value' => ($dateFrom ?: '…').' to '.($dateTo ?: '…')];
            }
            if ($search !== '') {
                $activeFilters[] = ['label' => 'Search', 'value' => $search];
            }
        }

        return Inertia::render('workspace/print/table-report', TablePagination::buildPrintProps(
            organization: $organization,
            title: $labels['serviceRecords'],
            columns: [
                ['key' => 'date', 'label' => 'Date'],
                ['key' => 'client', 'label' => $labels['client']],
                ['key' => 'title', 'label' => $labels['serviceRecord']],
                ['key' => 'billed', 'label' => 'Billed', 'align' => 'right'],
                ['key' => 'paid', 'label' => 'Paid', 'align' => 'right'],
                ['key' => 'provider', 'label' => $labels['provider']],
                ['key' => 'recordedBy', 'label' => 'Recorded By'],
            ],
            rows: $rows,
            activeFilters: $activeFilters,
            backUrl: route('workspace.service-records.index'),
            truncated: $truncated,
        ));
    }
}
