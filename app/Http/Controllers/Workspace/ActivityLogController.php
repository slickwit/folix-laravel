<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Activity;
use App\Models\User;
use App\Services\ActivityRevertService;
use App\Support\TablePagination;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class ActivityLogController extends Controller
{
    /**
     * @var list<string>
     */
    private const CATEGORIES = [
        'all',
        'intake',
        'clients',
        'services',
        'payments',
        'team',
        'organization',
        'impersonation',
    ];

    public function index(
        Request $request,
        WorkspaceOrganization $workspace,
        ActivityRevertService $revertService,
    ): Response {
        $organization = $workspace->requireModel();
        Gate::authorize('viewActivityLog', $organization);

        $validated = $request->validate([
            'category' => ['nullable', Rule::in(self::CATEGORIES)],
            'actor' => ['nullable', 'string', 'max:36'],
        ]);

        $category = $validated['category'] ?? 'all';
        $actor = $validated['actor'] ?? 'all';
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $defaultCurrency = $organization->default_currency ?? 'PHP';
        $perPage = TablePagination::resolvePerPage($request, 10);

        $query = Activity::query()->with('causer');

        if ($category !== 'all') {
            $query->where('log_name', $category);
        }

        if ($actor === 'anonymous') {
            $query->whereNull('causer_id');
        } elseif ($actor !== 'all' && $actor !== '') {
            $query->where('causer_type', (new User)->getMorphClass())
                ->where('causer_id', $actor);
        }

        $paginator = $query
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($perPage)
            ->withQueryString();

        $actors = $organization->users()
            ->orderBy('name')
            ->get(['users.id', 'users.name'])
            ->map(static fn (User $user): array => [
                'id' => (string) $user->id,
                'name' => $user->name,
            ])
            ->values()
            ->all();

        $targets = $revertService->preloadTargets($paginator->getCollection());

        return Inertia::render('workspace/activity-log/index', [
            'filters' => [
                'category' => $category,
                'actor' => $actor,
                'perPage' => $perPage,
            ],
            'actors' => $actors,
            'timezone' => $timezone,
            'activities' => [
                'data' => $paginator->getCollection()->map(
                    static function (Activity $activity) use ($timezone, $defaultCurrency, $revertService, $targets): array {
                        $revert = $revertService->evaluate($activity, $targets);
                        $rawProperties = $activity->properties?->toArray() ?? [];
                        $hasSupportAttribution = isset($rawProperties['impersonated_by_user_id'])
                            && is_numeric($rawProperties['impersonated_by_user_id']);
                        $impersonatedByName = $hasSupportAttribution && is_string($rawProperties['impersonated_by_name'] ?? null) && $rawProperties['impersonated_by_name'] !== ''
                            ? $rawProperties['impersonated_by_name']
                            : ($hasSupportAttribution ? 'Folix Support' : null);

                        return [
                            'id' => $activity->id,
                            'timestampLocal' => $activity->created_at?->setTimezone($timezone)->format('M j, Y, g:i A') ?? '',
                            'category' => $activity->log_name ?? 'default',
                            'event' => $activity->event ?? 'logged',
                            'description' => $activity->description,
                            'actorName' => $activity->causer instanceof User ? $activity->causer->name : 'Public Intake',
                            'impersonatedByName' => $impersonatedByName,
                            'subjectLabel' => self::formatSubjectLabel($activity->subject_type, $activity->subject_id !== null ? (string) $activity->subject_id : null),
                            'details' => self::formatProperties($rawProperties, $defaultCurrency),
                            'can_revert' => $revert['can_revert'],
                            'is_reverted' => $revert['is_reverted'],
                            'revert_summary' => $revert['revert_summary'],
                        ];
                    },
                )->values()->all(),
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

    public function revert(
        Activity $activity,
        WorkspaceOrganization $workspace,
        ActivityRevertService $revertService,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        Gate::authorize('viewActivityLog', $organization);

        $revertService->revert($activity);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Action reverted and logged.',
        ]);

        return back();
    }

    private static function formatSubjectLabel(?string $subjectType, ?string $subjectId): string
    {
        if ($subjectType === null || $subjectType === '') {
            return '—';
        }

        $shortName = class_basename($subjectType);
        $spaced = trim((string) preg_replace('/(?<!^)([A-Z])/', ' $1', $shortName));

        if ($subjectId === null || $subjectId === '') {
            return $spaced;
        }

        $shortId = strlen($subjectId) > 10 ? substr($subjectId, -8) : $subjectId;

        return "{$spaced} #{$shortId}";
    }

    /**
     * @param  array<string, mixed>  $properties
     */
    private static function formatProperties(array $properties, string $defaultCurrency): ?string
    {
        if ($properties === []) {
            return null;
        }

        $currency = is_string($properties['currency'] ?? null) && $properties['currency'] !== ''
            ? $properties['currency']
            : $defaultCurrency;

        $parts = [];

        foreach ($properties as $key => $value) {
            if ($key === 'impersonated_by_user_id' || $key === 'impersonated_by_name') {
                continue;
            }

            if (str_ends_with($key, '_minor') && is_numeric($value)) {
                $displayKey = substr($key, 0, -6);
                $parts[] = "{$displayKey}: ".self::formatMinor((int) $value, $currency);
            } elseif (is_array($value)) {
                $normalized = self::normalizeNestedMoney($value, $currency);
                $encoded = json_encode($normalized, JSON_UNESCAPED_UNICODE);
                if ($encoded !== false) {
                    $parts[] = "{$key}: {$encoded}";
                }
            } elseif (is_bool($value)) {
                $parts[] = "{$key}: ".($value ? 'yes' : 'no');
            } elseif (is_scalar($value) && (string) $value !== '') {
                $parts[] = "{$key}: {$value}";
            }
        }

        return $parts !== [] ? implode(' · ', $parts) : null;
    }

    /**
     * @param  array<mixed>  $items
     * @return array<mixed>
     */
    private static function normalizeNestedMoney(array $items, string $currency): array
    {
        $result = [];

        foreach ($items as $key => $value) {
            if (is_string($key) && str_ends_with($key, '_minor') && is_numeric($value)) {
                $result[substr($key, 0, -6)] = self::formatMinor((int) $value, $currency);
            } elseif (is_array($value)) {
                $result[$key] = self::normalizeNestedMoney($value, $currency);
            } else {
                $result[$key] = $value;
            }
        }

        return $result;
    }

    private static function formatMinor(int $amountMinor, string $currency): string
    {
        $prefix = $currency === 'PHP' ? '₱' : $currency.' ';

        return $prefix.number_format($amountMinor / 100, 2, '.', ',');
    }

    public function print(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewActivityLog', $organization);

        $validated = $request->validate([
            'category' => ['nullable', Rule::in(self::CATEGORIES)],
            'actor' => ['nullable', 'string', 'max:36'],
        ]);

        $category = $validated['category'] ?? 'all';
        $actor = $validated['actor'] ?? 'all';
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $defaultCurrency = $organization->default_currency ?? 'PHP';
        $ids = TablePagination::parseSelectedIds($request);

        $query = Activity::query()->with('causer');

        if ($ids !== []) {
            $query->whereIn('id', $ids);
        } else {
            if ($category !== 'all') {
                $query->where('log_name', $category);
            }

            if ($actor === 'anonymous') {
                $query->whereNull('causer_id');
            } elseif ($actor !== 'all' && $actor !== '') {
                $query->where('causer_type', (new User)->getMorphClass())
                    ->where('causer_id', $actor);
            }
        }

        $items = $query
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(TablePagination::PRINT_CAP + 1)
            ->get();

        $truncated = $items->count() > TablePagination::PRINT_CAP;
        $rows = $items->take(TablePagination::PRINT_CAP)->map(static function (Activity $activity) use ($timezone, $defaultCurrency): array {
            $rawProperties = $activity->properties?->toArray() ?? [];
            $actorBase = $activity->causer instanceof User ? $activity->causer->name : 'Public Intake';
            $hasSupportAttribution = isset($rawProperties['impersonated_by_user_id'])
                && is_numeric($rawProperties['impersonated_by_user_id']);
            $supportSuffix = $hasSupportAttribution
                ? ' (via Folix Support)'
                : '';

            return [
                'timestamp' => $activity->created_at?->setTimezone($timezone)->format('M j, Y, g:i A') ?? '',
                'actor' => $actorBase.$supportSuffix,
                'category' => $activity->log_name ?? 'default',
                'description' => $activity->description,
                'subject' => self::formatSubjectLabel($activity->subject_type, $activity->subject_id !== null ? (string) $activity->subject_id : null),
                'details' => self::formatProperties($rawProperties, $defaultCurrency),
            ];
        })->values()->all();

        $activeFilters = [];
        if ($ids !== []) {
            $activeFilters[] = ['label' => 'Selection', 'value' => count($ids).' selected'];
        } else {
            if ($category !== 'all') {
                $activeFilters[] = ['label' => 'Category', 'value' => ucfirst($category)];
            }
            if ($actor !== 'all') {
                $activeFilters[] = ['label' => 'Actor', 'value' => $actor === 'anonymous' ? 'Public Intake' : $actor];
            }
        }

        return Inertia::render('workspace/print/table-report', TablePagination::buildPrintProps(
            organization: $organization,
            title: 'Activity Log',
            columns: [
                ['key' => 'timestamp', 'label' => 'Timestamp'],
                ['key' => 'actor', 'label' => 'Actor'],
                ['key' => 'category', 'label' => 'Category'],
                ['key' => 'description', 'label' => 'Event'],
                ['key' => 'subject', 'label' => 'Subject'],
                ['key' => 'details', 'label' => 'Details'],
            ],
            rows: $rows,
            activeFilters: $activeFilters,
            backUrl: route('workspace.activity-log.index'),
            truncated: $truncated,
        ));
    }
}
