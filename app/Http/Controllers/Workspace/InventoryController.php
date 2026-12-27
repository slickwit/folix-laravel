<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\RecordStockMovementRequest;
use App\Http\Requests\Workspace\UpsertProductRequest;
use App\Models\Product;
use App\Models\User;
use App\Services\InventoryLedgerService;
use App\Services\ProductService;
use App\Support\AuditLog;
use App\Support\TablePagination;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class InventoryController extends Controller
{
    public function index(Request $request, WorkspaceOrganization $workspace, ProductService $products): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [Product::class, $organization]);

        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'category' => ['nullable', 'string', 'max:80'],
            'status' => ['nullable', Rule::in(ProductService::STATUS_FILTERS)],
        ]);

        $filters = [
            'search' => trim((string) ($validated['search'] ?? '')),
            'category' => is_string($validated['category'] ?? null) && $validated['category'] !== '' ? $validated['category'] : 'all',
            'status' => is_string($validated['status'] ?? null) ? $validated['status'] : 'all',
        ];

        $perPage = TablePagination::resolvePerPage($request, 25);
        $canManage = $request->user()?->can('manage', [Product::class, $organization]) ?? false;

        $paginator = $products->list($filters, $perPage);
        $kpis = $products->kpis();

        if (! $canManage) {
            $kpis['costValueCentavos'] = null;
        }

        return Inertia::render('workspace/inventory/index', [
            'filters' => [
                ...$filters,
                'perPage' => $perPage,
            ],
            'kpis' => $kpis,
            'categories' => $products->categories(),
            'currency' => $organization->default_currency ?? 'PHP',
            'timezone' => $organization->timezone ?: 'Asia/Manila',
            'canManage' => $canManage,
            'products' => [
                'data' => collect($paginator->items())
                    ->map(static fn (Product $product): array => $products->serialize($product, $canManage))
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

    public function store(UpsertProductRequest $request, WorkspaceOrganization $workspace, ProductService $products): JsonResponse|RedirectResponse
    {
        $organization = $workspace->requireModel();
        /** @var User $actor */
        $actor = $request->user();

        $product = $products->create(
            $organization,
            $request->productAttributes(),
            $actor,
            $request->imageFile(),
        );
        $message = "Added {$product->name}.";

        if ($request->expectsJson()) {
            return response()->json([
                'product' => $products->serialize($product, true),
                'message' => $message,
            ], 201);
        }

        return back()->with('toast', [
            'type' => 'success',
            'message' => $message,
        ]);
    }

    public function update(UpsertProductRequest $request, Product $product, ProductService $products): JsonResponse|RedirectResponse
    {
        /** @var User $actor */
        $actor = $request->user();

        $updated = $products->update(
            $product,
            $request->productAttributes(),
            $actor,
            $request->imageFile(),
            $request->shouldRemoveImage(),
        );
        $message = "Updated {$updated->name}.";

        if ($request->expectsJson()) {
            return response()->json([
                'product' => $products->serialize($updated, true),
                'message' => $message,
            ]);
        }

        return back()->with('toast', [
            'type' => 'success',
            'message' => $message,
        ]);
    }

    public function destroy(Request $request, Product $product, WorkspaceOrganization $workspace): JsonResponse|RedirectResponse
    {
        Gate::authorize('manage', [Product::class, $workspace->requireModel()]);

        /** @var User $actor */
        $actor = $request->user();
        $name = $product->name;
        $id = $product->id;

        $product->delete();

        AuditLog::record(
            'inventory',
            'product_archived',
            "Archived product: {$name}.",
            $product,
            ['product_id' => $id],
            causer: $actor,
        );

        $message = "Archived {$name}.";

        if ($request->expectsJson()) {
            return response()->json(['message' => $message]);
        }

        return back()->with('toast', [
            'type' => 'success',
            'message' => $message,
        ]);
    }

    public function image(Request $request, Product $product, WorkspaceOrganization $workspace, ProductService $products): StreamedResponse
    {
        Gate::authorize('viewAny', [Product::class, $workspace->requireModel()]);

        $variant = $request->query('variant') === Product::MEDIA_CONVERSION_THUMB
            ? Product::MEDIA_CONVERSION_THUMB
            : null;

        return $products->streamImage($product, $variant);
    }

    public function preview(Request $request, Product $product, WorkspaceOrganization $workspace, ProductService $products): JsonResponse
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [Product::class, $organization]);

        $canManage = $request->user()?->can('manage', [Product::class, $organization]) ?? false;

        return response()->json($products->preview($product, $canManage));
    }

    public function recordMovement(
        RecordStockMovementRequest $request,
        Product $product,
        WorkspaceOrganization $workspace,
        InventoryLedgerService $ledger,
        ProductService $products,
    ): JsonResponse|RedirectResponse {
        $organization = $workspace->requireModel();
        /** @var User $actor */
        $actor = $request->user();
        $canManage = $actor->can('manage', [Product::class, $organization]);

        $movement = $ledger->recordMovement(
            $product,
            $request->movementType(),
            $request->quantityDelta(),
            $actor,
            $request->movementMeta(),
            allowNegative: false,
        );

        $product->refresh();
        $message = "Stock updated for {$product->name}.";

        if ($request->expectsJson()) {
            return response()->json([
                'product' => $products->serialize($product, $canManage),
                'movement' => [
                    'id' => $movement->id,
                    'type' => $movement->type,
                    'quantityDelta' => $movement->quantity_delta,
                    'balanceAfter' => $movement->balance_after,
                    'unitCostCentavos' => $canManage ? $movement->unit_cost_centavos : null,
                    'notes' => $movement->notes,
                    'occurredAt' => $movement->occurred_at->toIso8601String(),
                    'actorName' => $actor->name,
                ],
                'message' => $message,
            ], 201);
        }

        return back()->with('toast', [
            'type' => 'success',
            'message' => $message,
        ]);
    }
}
