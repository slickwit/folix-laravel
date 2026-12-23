<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\ServiceRecord;
use App\Support\TablePagination;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class FollowUpController extends Controller
{
    /**
     * @var list<string>
     */
    private const TABS = ['overdue', 'due_today', 'upcoming', 'all_open', 'completed'];

    public function index(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [ServiceRecord::class, $organization]);

        $validated = $request->validate([
            'tab' => ['nullable', Rule::in(self::TABS)],
            'search' => ['nullable', 'string', 'max:120'],
        ]);

        $tab = $validated['tab'] ?? 'all_open';
        $search = trim((string) ($validated['search'] ?? ''));
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $perPage = TablePagination::resolvePerPage($request, 10);
        $todayLocal = CarbonImmutable::now($timezone)->format('Y-m-d');

        $baseQuery = ServiceRecord::query()->whereNotNull('next_follow_up_at');

        $counts = [
            'overdue' => (clone $baseQuery)
                ->whereNull('follow_up_completed_at')
                ->whereDate('next_follow_up_at', '<', $todayLocal)
                ->count(),
            'due_today' => (clone $baseQuery)
                ->whereNull('follow_up_completed_at')
                ->whereDate('next_follow_up_at', '=', $todayLocal)
                ->count(),
            'upcoming' => (clone $baseQuery)
                ->whereNull('follow_up_completed_at')
                ->whereDate('next_follow_up_at', '>', $todayLocal)
                ->count(),
            'all_open' => (clone $baseQuery)
                ->whereNull('follow_up_completed_at')
                ->count(),
            'completed' => (clone $baseQuery)
                ->whereNotNull('follow_up_completed_at')
                ->count(),
        ];

        $query = (clone $baseQuery)->with(['client:id,display_name,phone']);

        match ($tab) {
            'overdue' => $query
                ->whereNull('follow_up_completed_at')
                ->whereDate('next_follow_up_at', '<', $todayLocal),
            'due_today' => $query
                ->whereNull('follow_up_completed_at')
                ->whereDate('next_follow_up_at', '=', $todayLocal),
            'upcoming' => $query
                ->whereNull('follow_up_completed_at')
                ->whereDate('next_follow_up_at', '>', $todayLocal),
            'completed' => $query->whereNotNull('follow_up_completed_at'),
            default => $query->whereNull('follow_up_completed_at'),
        };

        if ($search !== '') {
            $this->applySearch($query, $search);
        }

        if ($tab === 'completed') {
            $query->orderByDesc('follow_up_completed_at')->orderByDesc('id');
        } else {
            $query->orderBy('next_follow_up_at')->orderBy('id');
        }

        $paginator = $query
            ->paginate($perPage)
            ->withQueryString();

        return Inertia::render('workspace/follow-ups/index', [
            'filters' => [
                'tab' => $tab,
                'search' => $search,
                'perPage' => $perPage,
            ],
            'counts' => $counts,
            'timezone' => $timezone,
            'todayDateLocal' => $todayLocal,
            'followUps' => [
                'data' => $paginator->getCollection()
                    ->map(static function (ServiceRecord $record) use ($todayLocal, $timezone): array {
                        $followUpDate = $record->next_follow_up_at?->format('Y-m-d') ?? '';
                        $completedAt = $record->follow_up_completed_at;
                        $bucket = match (true) {
                            $completedAt !== null => 'completed',
                            $followUpDate < $todayLocal => 'overdue',
                            $followUpDate === $todayLocal => 'due_today',
                            default => 'upcoming',
                        };

                        return [
                            'id' => $record->id,
                            'clientId' => $record->client_id,
                            'clientName' => $record->client->display_name,
                            'clientPhone' => $record->client->phone,
                            'title' => $record->title,
                            'summary' => $record->summary,
                            'occurredAtLocal' => $record->occurred_at->setTimezone($timezone)->format('M j, Y'),
                            'nextFollowUpAt' => $followUpDate,
                            'followUpNote' => $record->follow_up_note,
                            'followUpCompletedAt' => $completedAt?->toIso8601String(),
                            'followUpCompletedAtLocal' => $completedAt?->setTimezone($timezone)->format('M j, Y, g:i A'),
                            'bucket' => $bucket,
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
            'tab' => ['nullable', Rule::in(self::TABS)],
            'search' => ['nullable', 'string', 'max:120'],
        ]);

        $tab = $validated['tab'] ?? 'all_open';
        $search = trim((string) ($validated['search'] ?? ''));
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $todayLocal = CarbonImmutable::now($timezone)->format('Y-m-d');
        $ids = TablePagination::parseSelectedIds($request);
        $labels = WorkspaceOrganization::labelsFor($organization);

        $query = ServiceRecord::query()
            ->whereNotNull('next_follow_up_at')
            ->with(['client:id,display_name,phone']);

        if ($ids !== []) {
            $query->whereIn('id', $ids);
        } else {
            match ($tab) {
                'overdue' => $query
                    ->whereNull('follow_up_completed_at')
                    ->whereDate('next_follow_up_at', '<', $todayLocal),
                'due_today' => $query
                    ->whereNull('follow_up_completed_at')
                    ->whereDate('next_follow_up_at', '=', $todayLocal),
                'upcoming' => $query
                    ->whereNull('follow_up_completed_at')
                    ->whereDate('next_follow_up_at', '>', $todayLocal),
                'completed' => $query->whereNotNull('follow_up_completed_at'),
                default => $query->whereNull('follow_up_completed_at'),
            };

            if ($search !== '') {
                $this->applySearch($query, $search);
            }
        }

        if ($tab === 'completed') {
            $query->orderByDesc('follow_up_completed_at')->orderByDesc('id');
        } else {
            $query->orderBy('next_follow_up_at')->orderBy('id');
        }

        $items = $query->limit(TablePagination::PRINT_CAP + 1)->get();
        $truncated = $items->count() > TablePagination::PRINT_CAP;

        $rows = $items->take(TablePagination::PRINT_CAP)->map(static function (ServiceRecord $record) use ($todayLocal): array {
            $followUpDate = $record->next_follow_up_at?->format('Y-m-d') ?? '';
            $statusLabel = match (true) {
                $record->follow_up_completed_at !== null => 'Completed',
                $followUpDate < $todayLocal => 'Overdue',
                $followUpDate === $todayLocal => 'Due Today',
                default => 'Upcoming',
            };

            return [
                'date' => $record->next_follow_up_at?->format('M j, Y') ?? '',
                'client' => $record->client->display_name,
                'phone' => $record->client->phone,
                'service' => $record->title,
                'note' => $record->follow_up_note,
                'status' => $statusLabel,
            ];
        })->values()->all();

        $activeFilters = [];
        if ($ids !== []) {
            $activeFilters[] = ['label' => 'Selection', 'value' => count($ids).' selected'];
        } else {
            $activeFilters[] = ['label' => 'Tab', 'value' => ucfirst(str_replace('_', ' ', $tab))];
            if ($search !== '') {
                $activeFilters[] = ['label' => 'Search', 'value' => $search];
            }
        }

        return Inertia::render('workspace/print/table-report', TablePagination::buildPrintProps(
            organization: $organization,
            title: 'Follow-Ups',
            columns: [
                ['key' => 'date', 'label' => 'Follow-Up Date'],
                ['key' => 'client', 'label' => $labels['client']],
                ['key' => 'phone', 'label' => 'Phone'],
                ['key' => 'service', 'label' => $labels['serviceRecord']],
                ['key' => 'note', 'label' => 'Note'],
                ['key' => 'status', 'label' => 'Status'],
            ],
            rows: $rows,
            activeFilters: $activeFilters,
            backUrl: route('workspace.follow-ups.index'),
            truncated: $truncated,
        ));
    }
}
