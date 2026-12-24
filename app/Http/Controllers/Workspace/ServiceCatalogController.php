<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\UpsertServiceCatalogItemRequest;
use App\Models\ServiceCatalogItem;
use App\Support\AuditLog;
use App\Support\TablePagination;
use App\Support\WorkspaceOrganization;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class ServiceCatalogController extends Controller
{
    /**
     * @var list<string>
     */
    private const STATUSES = ['active', 'archived', 'all'];

    public function index(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [ServiceCatalogItem::class, $organization]);

        $validated = $request->validate([
            'status' => ['nullable', Rule::in(self::STATUSES)],
            'category' => ['nullable', 'string', 'max:80'],
            'search' => ['nullable', 'string', 'max:120'],
        ]);

        $status = is_string($validated['status'] ?? null) ? $validated['status'] : 'active';
        $category = is_string($validated['category'] ?? null) && $validated['category'] !== '' ? $validated['category'] : 'all';
        $search = trim((string) ($validated['search'] ?? ''));
        $currency = $organization->default_currency ?? 'PHP';

        $counts = [
            'active' => ServiceCatalogItem::query()->where('is_active', true)->count(),
            'archived' => ServiceCatalogItem::query()->where('is_active', false)->count(),
            'all' => ServiceCatalogItem::query()->count(),
        ];

        $categories = ServiceCatalogItem::query()
            ->whereNotNull('category')
            ->where('category', '!=', '')
            ->distinct()
            ->orderBy('category')
            ->pluck('category')
            ->values()
            ->all();

        $query = ServiceCatalogItem::query();

        if ($status === 'active') {
            $query->where('is_active', true);
        } elseif ($status === 'archived') {
            $query->where('is_active', false);
        }

        if ($category !== 'all') {
            $query->where('category', $category);
        }

        if ($search !== '') {
            $escaped = addcslashes($search, '%_\\');
            $like = '%'.$escaped.'%';

            $query->where(function (Builder $subQuery) use ($like): void {
                $subQuery->where('name', 'ilike', $like)
                    ->orWhere('category', 'ilike', $like)
                    ->orWhere('description', 'ilike', $like);
            });
        }

        $items = $query
            ->orderByDesc('is_active')
            ->orderBy('name')
            ->orderBy('id')
            ->get()
            ->map(static fn (ServiceCatalogItem $item): array => [
                'id' => $item->id,
                'name' => $item->name,
                'category' => $item->category,
                'description' => $item->description,
                'defaultPriceMinor' => $item->default_price_minor,
                'defaultPriceFormatted' => number_format($item->default_price_minor / 100, 2, '.', ''),
                'defaultDurationMinutes' => $item->default_duration_minutes,
                'defaultSummary' => $item->default_summary,
                'defaultDetailedNotes' => $item->default_detailed_notes,
                'defaultFollowUpDays' => $item->default_follow_up_days,
                'defaultFollowUpNote' => $item->default_follow_up_note,
                'isActive' => $item->is_active,
            ])
            ->values()
            ->all();

        return Inertia::render('workspace/service-catalog/index', [
            'filters' => [
                'status' => $status,
                'category' => $category,
                'search' => $search,
            ],
            'counts' => $counts,
            'categories' => $categories,
            'currency' => $currency,
            'items' => $items,
        ]);
    }

    public function store(UpsertServiceCatalogItemRequest $request): RedirectResponse
    {
        $item = ServiceCatalogItem::query()->create([
            ...$request->catalogItemAttributes(),
            'is_active' => true,
        ]);

        AuditLog::record(
            'services',
            'catalog_created',
            "Added service catalog item: {$item->name}.",
            $item,
            [
                'name' => $item->name,
                'category' => $item->category,
                'default_price_minor' => $item->default_price_minor,
                'default_duration_minutes' => $item->default_duration_minutes,
                'default_follow_up_days' => $item->default_follow_up_days,
                'has_defaults' => $item->default_summary !== null
                    || $item->default_detailed_notes !== null
                    || $item->default_follow_up_days !== null
                    || $item->default_follow_up_note !== null,
            ],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Service catalog item added.',
        ]);

        return back();
    }

    public function update(UpsertServiceCatalogItemRequest $request, ServiceCatalogItem $serviceCatalogItem): RedirectResponse
    {
        $before = [
            'name' => $serviceCatalogItem->name,
            'default_price_minor' => $serviceCatalogItem->default_price_minor,
            'default_duration_minutes' => $serviceCatalogItem->default_duration_minutes,
        ];

        $serviceCatalogItem->fill($request->catalogItemAttributes())->save();

        AuditLog::record(
            'services',
            'catalog_updated',
            "Updated service catalog item: {$serviceCatalogItem->name}.",
            $serviceCatalogItem,
            [
                'before' => $before,
                'after' => [
                    'name' => $serviceCatalogItem->name,
                    'default_price_minor' => $serviceCatalogItem->default_price_minor,
                    'default_duration_minutes' => $serviceCatalogItem->default_duration_minutes,
                ],
            ],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Service catalog item updated.',
        ]);

        return back();
    }

    public function toggle(WorkspaceOrganization $workspace, ServiceCatalogItem $serviceCatalogItem): RedirectResponse
    {
        $organization = $workspace->requireModel();
        Gate::authorize('manage', [ServiceCatalogItem::class, $organization]);

        $previousIsActive = (bool) $serviceCatalogItem->is_active;

        $serviceCatalogItem->forceFill([
            'is_active' => ! $previousIsActive,
        ])->save();

        $event = $serviceCatalogItem->is_active ? 'catalog_activated' : 'catalog_archived';
        $actionLabel = $serviceCatalogItem->is_active ? 'Activated' : 'Archived';

        AuditLog::record(
            'services',
            $event,
            "{$actionLabel} service catalog item: {$serviceCatalogItem->name}.",
            $serviceCatalogItem,
            [
                'is_active' => $serviceCatalogItem->is_active,
                'from_is_active' => $previousIsActive,
                'to_is_active' => $serviceCatalogItem->is_active,
            ],
        );

        Inertia::flash('toast', [
            'type' => $serviceCatalogItem->is_active ? 'success' : 'info',
            'message' => $serviceCatalogItem->is_active
                ? 'Service catalog item activated.'
                : 'Service catalog item archived.',
        ]);

        return back();
    }

    public function print(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [ServiceCatalogItem::class, $organization]);

        $validated = $request->validate([
            'status' => ['nullable', Rule::in(self::STATUSES)],
            'category' => ['nullable', 'string', 'max:80'],
            'search' => ['nullable', 'string', 'max:120'],
        ]);

        $status = is_string($validated['status'] ?? null) ? $validated['status'] : 'active';
        $category = is_string($validated['category'] ?? null) && $validated['category'] !== '' ? $validated['category'] : 'all';
        $search = trim((string) ($validated['search'] ?? ''));
        $currency = $organization->default_currency ?? 'PHP';
        $ids = TablePagination::parseSelectedIds($request);

        $query = ServiceCatalogItem::query();

        if ($ids !== []) {
            $query->whereIn('id', $ids);
        } else {
            if ($status === 'active') {
                $query->where('is_active', true);
            } elseif ($status === 'archived') {
                $query->where('is_active', false);
            }

            if ($category !== 'all') {
                $query->where('category', $category);
            }

            if ($search !== '') {
                $escaped = addcslashes($search, '%_\\');
                $like = '%'.$escaped.'%';
                $query->where(function (Builder $subQuery) use ($like): void {
                    $subQuery->where('name', 'ilike', $like)
                        ->orWhere('category', 'ilike', $like)
                        ->orWhere('description', 'ilike', $like);
                });
            }
        }

        $items = $query
            ->orderByDesc('is_active')
            ->orderBy('name')
            ->orderBy('id')
            ->limit(TablePagination::PRINT_CAP + 1)
            ->get();

        $truncated = $items->count() > TablePagination::PRINT_CAP;
        $rows = $items->take(TablePagination::PRINT_CAP)->map(static fn (ServiceCatalogItem $item): array => [
            'name' => $item->name,
            'category' => $item->category,
            'duration' => $item->default_duration_minutes !== null ? $item->default_duration_minutes.' min' : '—',
            'price' => $currency.' '.number_format($item->default_price_minor / 100, 2),
            'status' => $item->is_active ? 'Active' : 'Archived',
        ])->values()->all();

        $activeFilters = [];
        if ($ids !== []) {
            $activeFilters[] = ['label' => 'Selection', 'value' => count($ids).' selected'];
        } else {
            if ($status !== 'active') {
                $activeFilters[] = ['label' => 'Status', 'value' => ucfirst($status)];
            }
            if ($category !== 'all') {
                $activeFilters[] = ['label' => 'Category', 'value' => $category];
            }
            if ($search !== '') {
                $activeFilters[] = ['label' => 'Search', 'value' => $search];
            }
        }

        return Inertia::render('workspace/print/table-report', TablePagination::buildPrintProps(
            organization: $organization,
            title: 'Service Catalog',
            columns: [
                ['key' => 'name', 'label' => 'Service Name'],
                ['key' => 'category', 'label' => 'Category'],
                ['key' => 'duration', 'label' => 'Duration', 'align' => 'right'],
                ['key' => 'price', 'label' => 'Default Price', 'align' => 'right'],
                ['key' => 'status', 'label' => 'Status'],
            ],
            rows: $rows,
            activeFilters: $activeFilters,
            backUrl: route('workspace.service-catalog.index'),
            truncated: $truncated,
        ));
    }
}
