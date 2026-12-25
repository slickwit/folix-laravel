<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Services\ServiceRecordAttachmentService;
use App\Support\TablePagination;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class ServiceRecordController extends Controller
{
    /**
     * @var list<string>
     */
    private const FOLLOW_UP_FILTERS = ['all', 'open', 'completed', 'none'];

    public function index(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [ServiceRecord::class, $organization]);

        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'follow_up' => ['nullable', Rule::in(self::FOLLOW_UP_FILTERS)],
            'provider' => ['nullable', 'string', 'max:36'],
        ]);

        $search = trim((string) ($validated['search'] ?? ''));
        $dateFrom = is_string($validated['date_from'] ?? null) ? $validated['date_from'] : '';
        $dateTo = is_string($validated['date_to'] ?? null) ? $validated['date_to'] : '';
        $followUp = is_string($validated['follow_up'] ?? null) ? $validated['follow_up'] : 'all';
        $provider = is_string($validated['provider'] ?? null) && $validated['provider'] !== '' ? $validated['provider'] : 'all';
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $perPage = TablePagination::resolvePerPage($request, 10);
        $todayLocal = CarbonImmutable::now($timezone)->format('Y-m-d');
        $currency = $organization->default_currency ?? 'PHP';

        if ($dateFrom !== '' && $dateTo !== '' && $dateFrom > $dateTo) {
            [$dateFrom, $dateTo] = [$dateTo, $dateFrom];
        }

        $counts = [
            'all' => ServiceRecord::query()->count(),
            'open' => ServiceRecord::query()
                ->whereNotNull('next_follow_up_at')
                ->whereNull('follow_up_completed_at')
                ->count(),
            'completed' => ServiceRecord::query()
                ->whereNotNull('next_follow_up_at')
                ->whereNotNull('follow_up_completed_at')
                ->count(),
            'none' => ServiceRecord::query()
                ->whereNull('next_follow_up_at')
                ->count(),
        ];

        $query = ServiceRecord::query()
            ->with([
                'client:id,display_name,phone,email',
                'recordedBy:id,name',
                'assignedUser:id,name',
                'payments:id,service_record_id,amount_minor,currency,status',
                'media',
            ]);

        match ($followUp) {
            'open' => $query->whereNotNull('next_follow_up_at')->whereNull('follow_up_completed_at'),
            'completed' => $query->whereNotNull('next_follow_up_at')->whereNotNull('follow_up_completed_at'),
            'none' => $query->whereNull('next_follow_up_at'),
            default => null,
        };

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
            $this->applySearch($query, $search);
        }

        $paginator = $query
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->paginate($perPage)
            ->withQueryString();

        $providers = $organization->users()
            ->orderBy('name')
            ->get(['users.id', 'users.name'])
            ->map(static fn (User $member): array => [
                'id' => (string) $member->id,
                'name' => $member->name,
            ])
            ->values()
            ->all();

        return Inertia::render('workspace/service-records/index', [
            'filters' => [
                'search' => $search,
                'date_from' => $dateFrom,
                'date_to' => $dateTo,
                'follow_up' => $followUp,
                'provider' => $provider,
                'perPage' => $perPage,
            ],
            'providers' => $providers,
            'counts' => $counts,
            'timezone' => $timezone,
            'records' => [
                'data' => $paginator->getCollection()
                    ->map(static function (ServiceRecord $record) use ($todayLocal, $timezone, $currency): array {
                        $followUpDate = $record->next_follow_up_at?->format('Y-m-d');
                        $followUpBucket = match (true) {
                            $followUpDate === null => 'none',
                            $record->follow_up_completed_at !== null => 'completed',
                            $followUpDate < $todayLocal => 'overdue',
                            $followUpDate === $todayLocal => 'due_today',
                            default => 'upcoming',
                        };

                        $confirmedMinor = 0;
                        $pendingMinor = 0;
                        $voidedCount = 0;
                        $paymentCurrency = $currency;

                        foreach ($record->payments as $payment) {
                            $paymentCurrency = $payment->currency;
                            if ($payment->status === Payment::STATUS_CONFIRMED) {
                                $confirmedMinor += $payment->amount_minor;
                            } elseif ($payment->status === Payment::STATUS_PENDING) {
                                $pendingMinor += $payment->amount_minor;
                            } elseif ($payment->status === Payment::STATUS_VOIDED) {
                                $voidedCount++;
                            }
                        }

                        $paymentStatus = match (true) {
                            $confirmedMinor > 0 => 'paid',
                            $pendingMinor > 0 => 'pending',
                            $voidedCount > 0 => 'voided',
                            default => 'unpaid',
                        };

                        $billedMinor = $record->billed_amount_minor !== null ? max(0, (int) $record->billed_amount_minor) : 0;
                        $remainingMinor = $billedMinor > 0 ? max(0, $billedMinor - $confirmedMinor) : 0;
                        $isFullyPaid = $billedMinor === 0 || $remainingMinor === 0;

                        return [
                            'id' => $record->id,
                            'clientId' => $record->client_id,
                            'clientName' => $record->client->display_name,
                            'clientPhone' => $record->client->phone,
                            'clientEmail' => $record->client->email,
                            'title' => $record->title,
                            'summary' => $record->summary,
                            'notes' => $record->notes,
                            'occurredAt' => $record->occurred_at->toIso8601String(),
                            'occurredAtLocal' => $record->occurred_at->setTimezone($timezone)->format('M j, Y, g:i A'),
                            'metadata' => $record->metadata,
                            'recordedByName' => $record->recordedBy?->name,
                            'assignedUserId' => $record->assigned_user_id !== null ? (string) $record->assigned_user_id : null,
                            'assignedUserName' => $record->assignedUser?->name,
                            'nextFollowUpAt' => $followUpDate,
                            'followUpNote' => $record->follow_up_note,
                            'followUpCompletedAt' => $record->follow_up_completed_at?->toIso8601String(),
                            'followUpBucket' => $followUpBucket,
                            'billedAmountMinor' => $billedMinor > 0 ? $billedMinor : null,
                            'grossAmountMinor' => $record->gross_amount_minor ?? ($billedMinor > 0 ? $billedMinor : null),
                            'discountType' => $record->discount_type ?: 'none',
                            'discountValue' => $record->discount_value,
                            'vatExemptAmountMinor' => (int) ($record->vat_exempt_amount_minor ?? 0),
                            'discountAmountMinor' => (int) ($record->discount_amount_minor ?? 0),
                            'isVatExemptApplied' => (bool) $record->is_vat_exempt_applied,
                            'discountIdNumber' => $record->discount_id_number,
                            'discountReason' => $record->discount_reason,
                            'confirmedPaidMinor' => $confirmedMinor,
                            'pendingPaidMinor' => $pendingMinor,
                            'remainingBalanceMinor' => $remainingMinor,
                            'isFullyPaid' => $isFullyPaid,
                            'summarySentAt' => $record->summary_sent_at?->toIso8601String(),
                            'summarySentCount' => (int) $record->summary_sent_count,
                            'summaryLastChannel' => $record->summary_last_channel,
                            'summaryLastRecipient' => $record->summary_last_recipient,
                            'attachments' => ServiceRecordAttachmentService::serializeCollection($record),
                            'paymentSummary' => [
                                'confirmedMinor' => $confirmedMinor,
                                'pendingMinor' => $pendingMinor,
                                'voidedCount' => $voidedCount,
                                'currency' => $paymentCurrency,
                                'status' => $paymentStatus,
                            ],
                        ];
                    })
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

    /**
     * @param  Builder<ServiceRecord>  $query
     */
    private function applySearch(Builder $query, string $search): void
    {
        $escaped = addcslashes($search, '%_\\');
        $like = '%'.$escaped.'%';
        $digits = preg_replace('/\D+/', '', $search) ?? '';

        if (strlen($digits) >= 4 && str_starts_with($digits, '0')) {
            $digits = substr($digits, 1);
        }

        $query->where(function (Builder $subQuery) use ($like, $digits): void {
            $subQuery->where('title', 'ilike', $like)
                ->orWhere('summary', 'ilike', $like)
                ->orWhere('notes', 'ilike', $like)
                ->orWhere('follow_up_note', 'ilike', $like)
                ->orWhereHas('client', function (Builder $clientQuery) use ($like, $digits): void {
                    $clientQuery->where('display_name', 'ilike', $like)
                        ->orWhere('phone', 'ilike', $like);

                    if (strlen($digits) >= 3) {
                        $clientQuery->orWhereRaw(
                            "regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') like ?",
                            ['%'.$digits.'%'],
                        );
                    }
                });
        });
    }

    public function print(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [ServiceRecord::class, $organization]);

        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'follow_up' => ['nullable', Rule::in(self::FOLLOW_UP_FILTERS)],
            'provider' => ['nullable', 'string', 'max:36'],
        ]);

        $search = trim((string) ($validated['search'] ?? ''));
        $dateFrom = is_string($validated['date_from'] ?? null) ? $validated['date_from'] : '';
        $dateTo = is_string($validated['date_to'] ?? null) ? $validated['date_to'] : '';
        $followUp = is_string($validated['follow_up'] ?? null) ? $validated['follow_up'] : 'all';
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
                $this->applySearch($query, $search);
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
