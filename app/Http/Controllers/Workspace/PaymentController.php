<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\ConfirmPaymentRequest;
use App\Http\Requests\Workspace\ReplacePaymentRequest;
use App\Http\Requests\Workspace\StorePaymentRequest;
use App\Http\Requests\Workspace\UpdatePaymentRequest;
use App\Http\Requests\Workspace\VoidPaymentRequest;
use App\Models\Payment;
use App\Models\User;
use App\Services\PaymentVoidGuardService;
use App\Support\AuditLog;
use App\Support\PaymentPresenter;
use App\Support\TablePagination;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class PaymentController extends Controller
{
    /**
     * @var list<string>
     */
    private const PRESETS = ['today', 'last_7_days', 'this_month', 'all_time', 'custom'];

    /**
     * @var list<string>
     */
    private const STATUSES = ['all', Payment::STATUS_CONFIRMED, Payment::STATUS_PENDING, Payment::STATUS_VOIDED];

    public function index(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [Payment::class, $organization]);

        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);
        $allowedMethods = ['all', ...array_keys($methodLabels)];

        $validated = $request->validate([
            'preset' => ['nullable', Rule::in(self::PRESETS)],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['nullable', Rule::in(self::STATUSES)],
            'method' => ['nullable', Rule::in($allowedMethods)],
            'search' => ['nullable', 'string', 'max:120'],
        ]);

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';
        $nowLocal = CarbonImmutable::now($timezone);
        $todayLocal = $nowLocal->format('Y-m-d');

        $rawDateFrom = is_string($validated['date_from'] ?? null) ? $validated['date_from'] : '';
        $rawDateTo = is_string($validated['date_to'] ?? null) ? $validated['date_to'] : '';

        $preset = is_string($validated['preset'] ?? null)
            ? $validated['preset']
            : (($rawDateFrom !== '' || $rawDateTo !== '') ? 'custom' : 'all_time');

        [$dateFrom, $dateTo] = match ($preset) {
            'today' => [$todayLocal, $todayLocal],
            'last_7_days' => [$nowLocal->subDays(6)->format('Y-m-d'), $todayLocal],
            'this_month' => [$nowLocal->startOfMonth()->format('Y-m-d'), $todayLocal],
            'all_time' => ['', ''],
            default => [$rawDateFrom, $rawDateTo],
        };

        if ($dateFrom !== '' && $dateTo !== '' && $dateFrom > $dateTo) {
            [$dateFrom, $dateTo] = [$dateTo, $dateFrom];
        }

        $status = is_string($validated['status'] ?? null) ? $validated['status'] : 'all';
        $method = is_string($validated['method'] ?? null) ? $validated['method'] : 'all';
        $search = trim((string) ($validated['search'] ?? ''));
        $perPage = TablePagination::resolvePerPage($request, 10);

        $filteredQuery = Payment::query();

        if ($dateFrom !== '') {
            $startLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateFrom, $timezone);
            if ($startLocal !== null) {
                $filteredQuery->whereRaw('COALESCE(paid_at, created_at) >= ?', [$startLocal->startOfDay()->utc()]);
            }
        }

        if ($dateTo !== '') {
            $endLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateTo, $timezone);
            if ($endLocal !== null) {
                $filteredQuery->whereRaw('COALESCE(paid_at, created_at) <= ?', [$endLocal->endOfDay()->utc()]);
            }
        }

        if ($status !== 'all') {
            $filteredQuery->where('status', $status);
        }

        if ($method !== 'all') {
            $filteredQuery->where('method', $method);
        }

        if ($search !== '') {
            $this->applySearch($filteredQuery, $search);
        }

        $confirmedSummary = (clone $filteredQuery)
            ->where('status', Payment::STATUS_CONFIRMED)
            ->selectRaw('count(*) as row_count, coalesce(sum(amount_minor), 0) as total_minor')
            ->first();

        $pendingSummary = (clone $filteredQuery)
            ->where('status', Payment::STATUS_PENDING)
            ->selectRaw('count(*) as row_count, coalesce(sum(amount_minor), 0) as total_minor')
            ->first();

        $voidedSummary = (clone $filteredQuery)
            ->where('status', Payment::STATUS_VOIDED)
            ->selectRaw('count(*) as row_count, coalesce(sum(amount_minor), 0) as total_minor')
            ->first();

        $paginator = (clone $filteredQuery)
            ->with([
                'client:id,display_name,phone,email',
                'counterSale:id,slip_number',
                'serviceRecord' => static fn ($q) => $q
                    ->select([
                        'id',
                        'title',
                        'billed_amount_minor',
                        'gross_amount_minor',
                        'discount_type',
                        'discount_value',
                        'vat_exempt_amount_minor',
                        'discount_amount_minor',
                        'is_vat_exempt_applied',
                        'discount_id_number',
                    ])
                    ->withSum(['payments as confirmed_paid_minor' => static fn ($p) => $p->where('status', Payment::STATUS_CONFIRMED)], 'amount_minor'),
            ])
            ->orderByRaw('COALESCE(paid_at, created_at) desc')
            ->orderByDesc('id')
            ->paginate($perPage)
            ->withQueryString();

        $methodOptions = [];
        foreach ($methodLabels as $key => $label) {
            $methodOptions[] = [
                'value' => $key,
                'label' => $label,
            ];
        }

        return Inertia::render('workspace/payments/index', [
            'filters' => [
                'preset' => $preset,
                'date_from' => $dateFrom,
                'date_to' => $dateTo,
                'status' => $status,
                'method' => $method,
                'search' => $search,
                'perPage' => $perPage,
            ],
            'summary' => [
                'confirmedTotalMinor' => (int) ($confirmedSummary?->getAttribute('total_minor') ?? 0),
                'confirmedCount' => (int) ($confirmedSummary?->getAttribute('row_count') ?? 0),
                'pendingTotalMinor' => (int) ($pendingSummary?->getAttribute('total_minor') ?? 0),
                'pendingCount' => (int) ($pendingSummary?->getAttribute('row_count') ?? 0),
                'voidedTotalMinor' => (int) ($voidedSummary?->getAttribute('total_minor') ?? 0),
                'voidedCount' => (int) ($voidedSummary?->getAttribute('row_count') ?? 0),
            ],
            'currency' => $currency,
            'timezone' => $timezone,
            'todayDateLocal' => $todayLocal,
            'defaultPaidAtLocal' => $nowLocal->format('Y-m-d\TH:i'),
            'methodOptions' => $methodOptions,
            'payments' => [
                'data' => $paginator->getCollection()
                    ->map(static fn (Payment $payment): array => PaymentPresenter::toArray($payment, $timezone, $methodLabels))
                    ->values()
                    ->all(),
                'currentPage' => $paginator->currentPage(),
                'lastPage' => $paginator->lastPage(),
                'perPage' => $paginator->perPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem(),
                'to' => $paginator->lastItem(),
                'prevPageUrl' => $paginator->previousPageUrl(),
                'nextPageUrl' => $paginator->nextPageUrl(),
            ],
        ]);
    }

    public function store(StorePaymentRequest $request, WorkspaceOrganization $workspace): RedirectResponse|JsonResponse
    {
        $organization = $workspace->requireModel();

        $payment = Payment::query()->create($request->paymentAttributes($organization));

        AuditLog::record(
            'payments',
            'created',
            "Recorded {$payment->method} payment.",
            $payment,
            [
                'amount_minor' => $payment->amount_minor,
                'currency' => $payment->currency,
                'method' => $payment->method,
                'status' => $payment->status,
            ],
        );

        if ($request->expectsJson()) {
            return response()->json([
                'payment' => [
                    'id' => $payment->id,
                    'client_id' => $payment->client_id,
                    'service_record_id' => $payment->service_record_id,
                    'amount_minor' => $payment->amount_minor,
                    'status' => $payment->status,
                    'method' => $payment->method,
                ],
                'message' => 'Payment recorded.',
            ], 201);
        }

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Payment recorded.',
        ]);

        return back();
    }

    public function update(
        UpdatePaymentRequest $request,
        WorkspaceOrganization $workspace,
        Payment $payment,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $attributes = $request->updatedAttributes($organization, $payment);

        $before = [
            'amount_minor' => $payment->amount_minor,
            'method' => $payment->method,
            'payer_type' => $payment->payer_type,
            'payer_name' => $payment->payer_name,
            'provider_reference' => $payment->provider_reference,
            'paid_at' => $payment->paid_at?->toIso8601String(),
        ];

        $payment->forceFill($attributes)->save();

        $after = [
            'amount_minor' => $payment->amount_minor,
            'method' => $payment->method,
            'payer_type' => $payment->payer_type,
            'payer_name' => $payment->payer_name,
            'provider_reference' => $payment->provider_reference,
            'paid_at' => $payment->paid_at?->toIso8601String(),
        ];

        $changes = [];
        foreach ($after as $key => $newValue) {
            if ($before[$key] !== $newValue) {
                $changes[$key] = [
                    'old' => $before[$key],
                    'new' => $newValue,
                ];
            }
        }

        AuditLog::record(
            'payments',
            'updated',
            "Updated pending {$payment->method} payment.",
            $payment,
            [
                'changes' => $changes,
            ],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Pending payment updated.',
        ]);

        return back();
    }

    public function confirm(
        ConfirmPaymentRequest $request,
        WorkspaceOrganization $workspace,
        Payment $payment,
    ): RedirectResponse {
        $organization = $workspace->requireModel();

        $payment->confirm($request->receivedAt($organization));

        AuditLog::record(
            'payments',
            'confirmed',
            "Confirmed {$payment->method} payment.",
            $payment,
            [
                'amount_minor' => $payment->amount_minor,
                'currency' => $payment->currency,
                'method' => $payment->method,
                'status' => $payment->status,
            ],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Payment confirmed.',
        ]);

        return back();
    }

    public function void(VoidPaymentRequest $request, Payment $payment): RedirectResponse
    {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        app(PaymentVoidGuardService::class)->ensureNotLinkedToCounterSale($payment);

        $payment->voidEntry($actor, $request->reason());

        AuditLog::record(
            'payments',
            'voided',
            "Voided {$payment->method} payment.",
            $payment,
            [
                'amount_minor' => $payment->amount_minor,
                'currency' => $payment->currency,
                'reason' => $request->reason(),
            ],
            causer: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'info',
            'message' => 'Payment voided.',
        ]);

        return back();
    }

    public function replace(
        ReplacePaymentRequest $request,
        WorkspaceOrganization $workspace,
        Payment $payment,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        app(PaymentVoidGuardService::class)->ensureNotLinkedToCounterSale($payment);

        $replacement = $payment->correct(
            $request->replacementChanges($organization),
            $actor,
            $request->reason(),
        );

        AuditLog::record(
            'payments',
            'replaced',
            'Voided and replaced payment.',
            $replacement,
            [
                'replaces_payment_id' => $payment->id,
                'amount_minor' => $replacement->amount_minor,
                'currency' => $replacement->currency,
                'method' => $replacement->method,
                'reason' => $request->reason(),
            ],
            causer: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Payment voided and replaced.',
        ]);

        return back();
    }

    /**
     * @param  Builder<Payment>  $query
     */
    private function applySearch(Builder $query, string $search): void
    {
        $escaped = addcslashes($search, '%_\\');
        $like = '%'.$escaped.'%';

        $query->where(function (Builder $subQuery) use ($like): void {
            $subQuery->where('payer_name', 'ilike', $like)
                ->orWhere('provider_reference', 'ilike', $like)
                ->orWhereHas('client', function (Builder $clientQuery) use ($like): void {
                    $clientQuery->where('display_name', 'ilike', $like)
                        ->orWhere('phone', 'ilike', $like);
                });
        });
    }

    public function print(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [Payment::class, $organization]);

        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);
        $allowedMethods = ['all', ...array_keys($methodLabels)];

        $validated = $request->validate([
            'preset' => ['nullable', Rule::in(self::PRESETS)],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['nullable', Rule::in(self::STATUSES)],
            'method' => ['nullable', Rule::in($allowedMethods)],
            'search' => ['nullable', 'string', 'max:120'],
        ]);

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';
        $nowLocal = CarbonImmutable::now($timezone);
        $todayLocal = $nowLocal->format('Y-m-d');
        $rawDateFrom = is_string($validated['date_from'] ?? null) ? $validated['date_from'] : '';
        $rawDateTo = is_string($validated['date_to'] ?? null) ? $validated['date_to'] : '';
        $preset = is_string($validated['preset'] ?? null)
            ? $validated['preset']
            : (($rawDateFrom !== '' || $rawDateTo !== '') ? 'custom' : 'all_time');

        [$dateFrom, $dateTo] = match ($preset) {
            'today' => [$todayLocal, $todayLocal],
            'last_7_days' => [$nowLocal->subDays(6)->format('Y-m-d'), $todayLocal],
            'this_month' => [$nowLocal->startOfMonth()->format('Y-m-d'), $todayLocal],
            'all_time' => ['', ''],
            default => [$rawDateFrom, $rawDateTo],
        };

        if ($dateFrom !== '' && $dateTo !== '' && $dateFrom > $dateTo) {
            [$dateFrom, $dateTo] = [$dateTo, $dateFrom];
        }

        $status = is_string($validated['status'] ?? null) ? $validated['status'] : 'all';
        $method = is_string($validated['method'] ?? null) ? $validated['method'] : 'all';
        $search = trim((string) ($validated['search'] ?? ''));
        $ids = TablePagination::parseSelectedIds($request);
        $labels = WorkspaceOrganization::labelsFor($organization);

        $query = Payment::query()->with(['client:id,display_name', 'serviceRecord:id,title']);

        if ($ids !== []) {
            $query->whereIn('id', $ids);
        } else {
            if ($dateFrom !== '') {
                $startLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateFrom, $timezone);
                if ($startLocal !== null) {
                    $query->whereRaw('COALESCE(paid_at, created_at) >= ?', [$startLocal->startOfDay()->utc()]);
                }
            }

            if ($dateTo !== '') {
                $endLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateTo, $timezone);
                if ($endLocal !== null) {
                    $query->whereRaw('COALESCE(paid_at, created_at) <= ?', [$endLocal->endOfDay()->utc()]);
                }
            }

            if ($status !== 'all') {
                $query->where('status', $status);
            }

            if ($method !== 'all') {
                $query->where('method', $method);
            }

            if ($search !== '') {
                $this->applySearch($query, $search);
            }
        }

        $items = $query
            ->orderByRaw('COALESCE(paid_at, created_at) desc')
            ->orderByDesc('id')
            ->limit(TablePagination::PRINT_CAP + 1)
            ->get();

        $truncated = $items->count() > TablePagination::PRINT_CAP;
        $rows = $items->take(TablePagination::PRINT_CAP)->map(static function (Payment $payment) use ($timezone, $currency, $methodLabels): array {
            $timestamp = ($payment->paid_at ?? $payment->created_at)?->setTimezone($timezone)->format('M j, Y g:i A') ?? '';
            $payerRef = trim(collect([$payment->payer_name, $payment->provider_reference])->filter()->implode(' · '));

            return [
                'date' => $timestamp,
                'client' => $payment->relationLoaded('client') ? $payment->client->display_name : '—',
                'service' => $payment->relationLoaded('serviceRecord') ? $payment->serviceRecord?->title : null,
                'method' => $methodLabels[$payment->method] ?? ucfirst(str_replace('_', ' ', $payment->method)),
                'payerRef' => $payerRef !== '' ? $payerRef : null,
                'status' => ucfirst($payment->status),
                'amount' => $currency.' '.number_format($payment->amount_minor / 100, 2),
            ];
        })->values()->all();

        $activeFilters = [];
        if ($ids !== []) {
            $activeFilters[] = ['label' => 'Selection', 'value' => count($ids).' selected'];
        } else {
            if ($dateFrom !== '' || $dateTo !== '') {
                $activeFilters[] = ['label' => 'Dates', 'value' => ($dateFrom ?: '…').' to '.($dateTo ?: '…')];
            }
            if ($status !== 'all') {
                $activeFilters[] = ['label' => 'Status', 'value' => ucfirst($status)];
            }
            if ($method !== 'all') {
                $activeFilters[] = ['label' => 'Method', 'value' => $methodLabels[$method] ?? $method];
            }
            if ($search !== '') {
                $activeFilters[] = ['label' => 'Search', 'value' => $search];
            }
        }

        return Inertia::render('workspace/print/table-report', TablePagination::buildPrintProps(
            organization: $organization,
            title: 'Payment Ledger',
            columns: [
                ['key' => 'date', 'label' => 'Date'],
                ['key' => 'client', 'label' => $labels['client']],
                ['key' => 'service', 'label' => $labels['serviceRecord']],
                ['key' => 'method', 'label' => 'Method'],
                ['key' => 'payerRef', 'label' => 'Payer / Ref'],
                ['key' => 'status', 'label' => 'Status'],
                ['key' => 'amount', 'label' => 'Amount', 'align' => 'right'],
            ],
            rows: $rows,
            activeFilters: $activeFilters,
            backUrl: route('workspace.payments.index'),
            truncated: $truncated,
        ));
    }
}
