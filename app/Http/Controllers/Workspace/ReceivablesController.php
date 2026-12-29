<?php

namespace App\Http\Controllers\Workspace;

use App\Enums\WorkspacePermission;
use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\BatchConfirmReceivablesRequest;
use App\Models\Payment;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\TablePagination;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class ReceivablesController extends Controller
{
    private const PER_PAGE = 10;

    /**
     * @var list<string>
     */
    private const STATUSES = [Payment::STATUS_PENDING, Payment::STATUS_CONFIRMED, 'all'];

    /**
     * @var list<string>
     */
    private const AGING = ['all', 'over_7', 'over_14', 'over_30'];

    public function index(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [Payment::class, $organization]);

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';
        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);
        $nowLocal = CarbonImmutable::now($timezone);
        $todayLocalStart = $nowLocal->startOfDay();

        $validated = $request->validate([
            'status' => ['nullable', Rule::in(self::STATUSES)],
            'payer' => ['nullable', 'string', 'max:255'],
            'aging' => ['nullable', Rule::in(self::AGING)],
            'search' => ['nullable', 'string', 'max:120'],
        ]);

        $status = is_string($validated['status'] ?? null) ? $validated['status'] : Payment::STATUS_PENDING;
        $payer = is_string($validated['payer'] ?? null) && trim($validated['payer']) !== '' ? trim($validated['payer']) : 'all';
        $aging = is_string($validated['aging'] ?? null) ? $validated['aging'] : 'all';
        $search = is_string($validated['search'] ?? null) ? trim($validated['search']) : '';

        // 1. Payer rollups across ALL pending third-party receivables for this organization
        $pendingAll = Payment::query()
            ->thirdPartyReceivable()
            ->where('status', Payment::STATUS_PENDING)
            ->orderBy('created_at')
            ->get(['id', 'payer_name', 'method', 'amount_minor', 'created_at']);

        /** @var array<string, array{payerName: string, pendingCount: int, totalPendingMinor: int, oldestCreatedAt: ?string, oldestDays: int}> $groupedPayers */
        $groupedPayers = [];
        $totalPendingMinor = 0;

        foreach ($pendingAll as $pendingPayment) {
            $payerLabel = $this->resolvePayerLabel($pendingPayment, $methodLabels);
            $createdLocal = $pendingPayment->created_at?->setTimezone($timezone);
            $ageDays = $createdLocal !== null
                ? max(0, (int) $createdLocal->startOfDay()->diffInDays($todayLocalStart))
                : 0;

            $totalPendingMinor += $pendingPayment->amount_minor;

            if (! isset($groupedPayers[$payerLabel])) {
                $groupedPayers[$payerLabel] = [
                    'payerName' => $payerLabel,
                    'pendingCount' => 0,
                    'totalPendingMinor' => 0,
                    'oldestCreatedAt' => $pendingPayment->created_at?->toIso8601String(),
                    'oldestDays' => $ageDays,
                ];
            }

            $groupedPayers[$payerLabel]['pendingCount']++;
            $groupedPayers[$payerLabel]['totalPendingMinor'] += $pendingPayment->amount_minor;

            if ($ageDays > $groupedPayers[$payerLabel]['oldestDays']) {
                $groupedPayers[$payerLabel]['oldestDays'] = $ageDays;
                $groupedPayers[$payerLabel]['oldestCreatedAt'] = $pendingPayment->created_at?->toIso8601String();
            }
        }

        $payerSummaries = array_values($groupedPayers);
        usort(
            $payerSummaries,
            static fn (array $a, array $b): int => $b['totalPendingMinor'] <=> $a['totalPendingMinor'],
        );

        // Distinct payers across all third-party receivables (pending + confirmed + voided) for dropdown
        $availablePayers = Payment::query()
            ->thirdPartyReceivable()
            ->whereNotNull('payer_name')
            ->where('payer_name', '!=', '')
            ->distinct()
            ->orderBy('payer_name')
            ->pluck('payer_name')
            ->values()
            ->all();

        // 2. Filtered receivables query
        $query = Payment::query()
            ->thirdPartyReceivable()
            ->with(['client:id,display_name', 'serviceRecord:id,title']);

        if ($status !== 'all') {
            $query->where('status', $status);
        }

        if ($payer !== 'all') {
            $query->where(static function (Builder $payerQuery) use ($payer, $methodLabels): void {
                $payerQuery->where('payer_name', $payer);
                $matchingMethods = array_keys(array_filter(
                    $methodLabels,
                    static fn (string $label): bool => strcasecmp($label, $payer) === 0,
                ));

                if ($matchingMethods !== []) {
                    $payerQuery->orWhere(static function (Builder $fallbackQuery) use ($matchingMethods): void {
                        $fallbackQuery->where(static function (Builder $emptyPayer): void {
                            $emptyPayer->whereNull('payer_name')->orWhere('payer_name', '');
                        })->whereIn('method', $matchingMethods);
                    });
                }
            });
        }

        if ($aging === 'over_7') {
            $cutoff = $todayLocalStart->subDays(7)->utc();
            $query->where('created_at', '<=', $cutoff);
        } elseif ($aging === 'over_14') {
            $cutoff = $todayLocalStart->subDays(14)->utc();
            $query->where('created_at', '<=', $cutoff);
        } elseif ($aging === 'over_30') {
            $cutoff = $todayLocalStart->subDays(30)->utc();
            $query->where('created_at', '<=', $cutoff);
        }

        if ($search !== '') {
            $escaped = addcslashes($search, '%_\\');
            $like = '%'.$escaped.'%';
            $query->where(static function (Builder $searchQuery) use ($like): void {
                $searchQuery->where('payer_name', 'ilike', $like)
                    ->orWhere('provider_reference', 'ilike', $like)
                    ->orWhereHas('client', static fn (Builder $q) => $q->where('display_name', 'ilike', $like))
                    ->orWhereHas('serviceRecord', static fn (Builder $q) => $q->where('title', 'ilike', $like));
            });
        }

        $paginator = $query
            ->orderBy('created_at')
            ->orderBy('id')
            ->paginate(TablePagination::resolvePerPage($request, self::PER_PAGE))
            ->withQueryString();

        $receivables = $paginator->getCollection()
            ->map(function (Payment $payment) use ($timezone, $todayLocalStart, $methodLabels): array {
                $createdLocal = $payment->created_at?->setTimezone($timezone);
                $ageDays = $createdLocal !== null
                    ? max(0, (int) $createdLocal->startOfDay()->diffInDays($todayLocalStart))
                    : 0;

                return [
                    'id' => $payment->id,
                    'clientId' => $payment->client_id,
                    'clientName' => $payment->relationLoaded('client') ? $payment->client?->display_name : null,
                    'serviceRecordId' => $payment->service_record_id,
                    'serviceRecordTitle' => $payment->relationLoaded('serviceRecord') ? $payment->serviceRecord?->title : null,
                    'amountMinor' => $payment->amount_minor,
                    'currency' => $payment->currency,
                    'method' => $payment->method,
                    'methodLabel' => $methodLabels[$payment->method] ?? ucfirst(str_replace('_', ' ', $payment->method)),
                    'payerName' => $this->resolvePayerLabel($payment, $methodLabels),
                    'providerReference' => $payment->provider_reference,
                    'status' => $payment->status,
                    'paidAtLocal' => $payment->paid_at?->setTimezone($timezone)->format('M j, Y, g:i A'),
                    'createdAt' => $payment->created_at?->toIso8601String(),
                    'ageDays' => $ageDays,
                ];
            })
            ->values()
            ->all();

        return Inertia::render('workspace/receivables/index', [
            'filters' => [
                'status' => $status,
                'payer' => $payer,
                'aging' => $aging,
                'search' => $search,
                'perPage' => TablePagination::resolvePerPage($request, self::PER_PAGE),
            ],
            'currency' => $currency,
            'timezone' => $timezone,
            'defaultPaidAtLocal' => $nowLocal->format('Y-m-d\TH:i'),
            'summary' => [
                'totalPendingCount' => $pendingAll->count(),
                'totalPendingMinor' => $totalPendingMinor,
            ],
            'payerSummaries' => $payerSummaries,
            'availablePayers' => $availablePayers,
            'receivables' => [
                'data' => $receivables,
                'currentPage' => $paginator->currentPage(),
                'lastPage' => $paginator->lastPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem(),
                'to' => $paginator->lastItem(),
                'prevPageUrl' => $paginator->previousPageUrl(),
                'nextPageUrl' => $paginator->nextPageUrl(),
            ],
        ]);
    }

    public function updateReference(Request $request, Payment $payment): RedirectResponse
    {
        Gate::authorize('confirm', $payment);

        if ($payment->status !== Payment::STATUS_PENDING) {
            throw ValidationException::withMessages([
                'provider_reference' => 'Only pending receivables can have their reference updated.',
            ]);
        }

        $validated = $request->validate([
            'provider_reference' => ['nullable', 'string', 'max:255'],
        ]);

        $rawRef = $validated['provider_reference'] ?? null;
        $nextRef = is_string($rawRef) && trim($rawRef) !== '' ? trim($rawRef) : null;
        $previousRef = $payment->provider_reference;

        $payment->forceFill(['provider_reference' => $nextRef])->save();

        AuditLog::record(
            'payments',
            'receivable_reference_updated',
            "Updated receivable reference for {$payment->payer_name}.",
            $payment,
            [
                'payer_name' => $payment->payer_name,
                'previous_reference' => $previousRef,
                'provider_reference' => $nextRef,
            ],
            causer: $request->user(),
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Reference / LOA number updated.',
        ]);

        return back();
    }

    public function batchConfirm(
        BatchConfirmReceivablesRequest $request,
        WorkspaceOrganization $workspace,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $paidAtUtc = $request->resolvedPaidAtUtc($timezone);
        $rawPayoutRef = $request->validated('payout_reference');
        $payoutRef = is_string($rawPayoutRef) && trim($rawPayoutRef) !== '' ? trim($rawPayoutRef) : null;

        /** @var list<string> $paymentIds */
        $paymentIds = array_values(array_unique(array_map('strval', $request->validated('payment_ids'))));

        $confirmedSummary = DB::transaction(function () use ($paymentIds, $paidAtUtc, $payoutRef): array {
            $payments = Payment::query()
                ->whereIn('id', $paymentIds)
                ->where('status', Payment::STATUS_PENDING)
                ->lockForUpdate()
                ->get();

            $confirmedIds = [];
            $previousReferences = [];
            $totalMinor = 0;
            $payers = [];

            foreach ($payments as $payment) {
                $previousReferences[$payment->id] = $payment->provider_reference;

                if ($payoutRef !== null) {
                    $existing = trim((string) $payment->provider_reference);
                    $combined = $existing !== '' ? mb_substr("{$existing} · {$payoutRef}", 0, 255) : $payoutRef;
                    $payment->forceFill(['provider_reference' => $combined])->save();
                }

                $payment->confirm($paidAtUtc);
                $confirmedIds[] = $payment->id;
                $totalMinor += $payment->amount_minor;

                if (is_string($payment->payer_name) && $payment->payer_name !== '') {
                    $payers[] = $payment->payer_name;
                }
            }

            return [
                'ids' => $confirmedIds,
                'previous_references' => $previousReferences,
                'count' => count($confirmedIds),
                'total_minor' => $totalMinor,
                'payers' => array_values(array_unique($payers)),
            ];
        });

        $undoToken = (string) Str::ulid();
        Cache::put(
            "receivables_batch_undo:{$organization->id}:{$undoToken}",
            [
                'payment_ids' => $confirmedSummary['ids'],
                'previous_references' => $confirmedSummary['previous_references'],
            ],
            now()->addMinutes(15),
        );

        AuditLog::record(
            'payments',
            'receivables_batch_confirmed',
            "Confirmed {$confirmedSummary['count']} third-party receivables.",
            null,
            array_filter([
                'payment_ids' => $confirmedSummary['ids'],
                'count' => $confirmedSummary['count'],
                'total_amount_minor' => $confirmedSummary['total_minor'],
                'payers' => $confirmedSummary['payers'],
                'payout_reference' => $payoutRef,
            ], static fn (mixed $v): bool => $v !== null),
            causer: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$confirmedSummary['count']} receivable(s) confirmed.",
            'action' => [
                'label' => 'Undo',
                'url' => route('workspace.receivables.batch-undo', ['token' => $undoToken]),
                'method' => 'post',
            ],
        ]);

        return back();
    }

    public function batchUndo(
        Request $request,
        WorkspaceOrganization $workspace,
        string $token,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        if (! $actor->hasWorkspacePermission(WorkspacePermission::PaymentsConfirm, $organization)) {
            abort(403);
        }

        $payload = Cache::pull("receivables_batch_undo:{$organization->id}:{$token}");

        if (! is_array($payload)) {
            Inertia::flash('toast', [
                'type' => 'info',
                'message' => 'Undo window expired or already applied.',
            ]);

            return back();
        }

        /** @var list<string> $paymentIds */
        $paymentIds = is_array($payload['payment_ids'] ?? null) ? $payload['payment_ids'] : [];
        /** @var array<string, ?string> $previousReferences */
        $previousReferences = is_array($payload['previous_references'] ?? null) ? $payload['previous_references'] : [];

        $revertedIds = DB::transaction(function () use ($paymentIds, $previousReferences): array {
            $payments = Payment::query()
                ->whereIn('id', $paymentIds)
                ->where('status', Payment::STATUS_CONFIRMED)
                ->lockForUpdate()
                ->get();

            $ids = [];

            foreach ($payments as $payment) {
                $hadPrevious = array_key_exists($payment->id, $previousReferences);
                $payment->revertToPending(
                    $hadPrevious ? $previousReferences[$payment->id] : null,
                    $hadPrevious,
                );
                $ids[] = $payment->id;
            }

            return $ids;
        });

        AuditLog::record(
            'payments',
            'receivables_batch_undone',
            'Reverted '.count($revertedIds).' confirmed receivable(s) back to pending.',
            null,
            [
                'payment_ids' => $revertedIds,
                'count' => count($revertedIds),
            ],
            causer: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'info',
            'message' => count($revertedIds).' receivable(s) reverted to pending.',
        ]);

        return back();
    }

    /**
     * @param  array<string, string>  $methodLabels
     */
    private function resolvePayerLabel(Payment $payment, array $methodLabels): string
    {
        if (is_string($payment->payer_name) && trim($payment->payer_name) !== '') {
            return trim($payment->payer_name);
        }

        return $methodLabels[$payment->method] ?? ucfirst(str_replace('_', ' ', $payment->method));
    }

    public function print(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [Payment::class, $organization]);

        $validated = $request->validate([
            'status' => ['nullable', Rule::in(self::STATUSES)],
            'payer' => ['nullable', 'string', 'max:120'],
            'aging' => ['nullable', Rule::in(self::AGING)],
            'search' => ['nullable', 'string', 'max:120'],
        ]);

        $status = is_string($validated['status'] ?? null) ? $validated['status'] : Payment::STATUS_PENDING;
        $payer = is_string($validated['payer'] ?? null) && $validated['payer'] !== '' ? $validated['payer'] : 'all';
        $aging = is_string($validated['aging'] ?? null) ? $validated['aging'] : 'all';
        $search = trim((string) ($validated['search'] ?? ''));
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';
        $todayLocalStart = CarbonImmutable::now($timezone)->startOfDay();
        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);
        $ids = TablePagination::parseSelectedIds($request);
        $labels = WorkspaceOrganization::labelsFor($organization);

        $query = Payment::query()
            ->thirdPartyReceivable()
            ->with(['client:id,display_name', 'serviceRecord:id,title']);

        if ($ids !== []) {
            $query->whereIn('id', $ids);
        } else {
            if ($status !== 'all') {
                $query->where('status', $status);
            }

            if ($payer !== 'all') {
                $query->where('payer_name', $payer);
            }

            if ($aging === 'over_7') {
                $query->where('created_at', '<=', $todayLocalStart->subDays(7)->utc());
            } elseif ($aging === 'over_30') {
                $query->where('created_at', '<=', $todayLocalStart->subDays(30)->utc());
            }

            if ($search !== '') {
                $escaped = addcslashes($search, '%_\\');
                $like = '%'.$escaped.'%';
                $query->where(static function (Builder $searchQuery) use ($like): void {
                    $searchQuery->where('payer_name', 'ilike', $like)
                        ->orWhere('provider_reference', 'ilike', $like)
                        ->orWhereHas('client', static fn (Builder $q) => $q->where('display_name', 'ilike', $like))
                        ->orWhereHas('serviceRecord', static fn (Builder $q) => $q->where('title', 'ilike', $like));
                });
            }
        }

        $items = $query
            ->orderBy('created_at')
            ->orderBy('id')
            ->limit(TablePagination::PRINT_CAP + 1)
            ->get();

        $truncated = $items->count() > TablePagination::PRINT_CAP;
        $rows = $items->take(TablePagination::PRINT_CAP)->map(function (Payment $payment) use ($timezone, $todayLocalStart, $methodLabels, $currency): array {
            $createdLocal = $payment->created_at?->setTimezone($timezone);
            $ageDays = $createdLocal !== null
                ? max(0, (int) $createdLocal->startOfDay()->diffInDays($todayLocalStart))
                : 0;

            return [
                'created' => $createdLocal?->format('M j, Y') ?? '',
                'payer' => $this->resolvePayerLabel($payment, $methodLabels),
                'client' => $payment->relationLoaded('client') ? $payment->client->display_name : '—',
                'service' => $payment->relationLoaded('serviceRecord') ? $payment->serviceRecord?->title : null,
                'reference' => $payment->provider_reference,
                'age' => $ageDays.'d',
                'status' => ucfirst($payment->status),
                'amount' => $currency.' '.number_format($payment->amount_minor / 100, 2),
            ];
        })->values()->all();

        $activeFilters = [];
        if ($ids !== []) {
            $activeFilters[] = ['label' => 'Selection', 'value' => count($ids).' selected'];
        } else {
            if ($status !== 'all') {
                $activeFilters[] = ['label' => 'Status', 'value' => ucfirst($status)];
            }
            if ($payer !== 'all') {
                $activeFilters[] = ['label' => 'Payer', 'value' => $payer];
            }
            if ($aging !== 'all') {
                $activeFilters[] = ['label' => 'Aging', 'value' => $aging === 'over_7' ? 'Over 7 Days' : 'Over 30 Days'];
            }
            if ($search !== '') {
                $activeFilters[] = ['label' => 'Search', 'value' => $search];
            }
        }

        return Inertia::render('workspace/print/table-report', TablePagination::buildPrintProps(
            organization: $organization,
            title: $labels['receivables'],
            columns: [
                ['key' => 'created', 'label' => 'Created'],
                ['key' => 'payer', 'label' => 'Payer'],
                ['key' => 'client', 'label' => $labels['client']],
                ['key' => 'service', 'label' => $labels['serviceRecord']],
                ['key' => 'reference', 'label' => 'Reference / LOA'],
                ['key' => 'age', 'label' => 'Age', 'align' => 'right'],
                ['key' => 'status', 'label' => 'Status'],
                ['key' => 'amount', 'label' => 'Amount', 'align' => 'right'],
            ],
            rows: $rows,
            activeFilters: $activeFilters,
            backUrl: route('workspace.receivables.index'),
            truncated: $truncated,
        ));
    }
}
