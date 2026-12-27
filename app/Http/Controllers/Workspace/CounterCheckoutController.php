<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\StoreCounterSaleRequest;
use App\Http\Requests\Workspace\VoidCounterSaleRequest;
use App\Models\CounterSale;
use App\Models\Product;
use App\Models\User;
use App\Services\CounterCheckoutService;
use App\Services\ModuleAccessService;
use App\Services\ProductService;
use App\Support\TablePagination;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class CounterCheckoutController extends Controller
{
    public function index(
        Request $request,
        WorkspaceOrganization $workspace,
        ProductService $productService,
        CounterCheckoutService $checkout,
        ModuleAccessService $modules,
    ): Response {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [CounterSale::class, $organization]);

        $validated = $request->validate([
            'tab' => ['nullable', Rule::in(['register', 'slips'])],
            'search' => ['nullable', 'string', 'max:120'],
            'status' => ['nullable', Rule::in(CounterCheckoutService::STATUS_FILTERS)],
        ]);

        $activeTab = is_string($validated['tab'] ?? null) ? $validated['tab'] : 'register';
        $filters = [
            'search' => trim((string) ($validated['search'] ?? '')),
            'status' => is_string($validated['status'] ?? null) ? $validated['status'] : 'all',
        ];
        $perPage = TablePagination::resolvePerPage($request, 15);

        $catalogProducts = Product::query()
            ->with('media')
            ->where('is_active', true)
            ->orderBy('name')
            ->orderBy('id')
            ->limit(500)
            ->get()
            ->map(static fn (Product $product): array => [
                'id' => $product->id,
                'name' => $product->name,
                'sku' => $product->sku,
                'barcode' => $product->barcode,
                'category' => $product->category,
                'unit' => $product->unit,
                'sellingPriceCentavos' => $product->selling_price_centavos,
                'trackInventory' => (bool) $product->track_inventory,
                'stockOnHand' => $product->stock_on_hand,
                'lowStockThreshold' => $product->low_stock_threshold,
                'stockStatus' => $product->stockStatus(),
                'imageUrl' => $product->imageUrl(),
                'imageThumbUrl' => $product->imageThumbUrl(),
            ])
            ->values()
            ->all();

        $slipsPaginator = $checkout->recentSlips($filters, $perPage);
        $canVoid = $request->user()?->can('void', [CounterSale::class, $organization]) ?? false;

        return Inertia::render('workspace/checkout/index', [
            'activeTab' => $activeTab,
            'filters' => [
                ...$filters,
                'perPage' => $perPage,
            ],
            'products' => $catalogProducts,
            'categories' => $productService->categories(),
            'slips' => [
                'data' => collect($slipsPaginator->items())
                    ->map(static fn (CounterSale $sale): array => $checkout->serializeSale($sale, $organization))
                    ->values()
                    ->all(),
                'currentPage' => $slipsPaginator->currentPage(),
                'lastPage' => $slipsPaginator->lastPage(),
                'perPage' => $slipsPaginator->perPage(),
                'total' => $slipsPaginator->total(),
                'from' => $slipsPaginator->firstItem(),
                'to' => $slipsPaginator->lastItem(),
                'prevPageUrl' => $slipsPaginator->previousPageUrl(),
                'nextPageUrl' => $slipsPaginator->nextPageUrl(),
            ],
            'currency' => $organization->default_currency ?? 'PHP',
            'timezone' => $organization->timezone ?: 'Asia/Manila',
            'isVatRegistered' => (bool) $organization->is_vat_registered,
            'acceptsHmo' => $modules->isActive($organization, ModuleAccessService::MODULE_THIRD_PARTY_PAYERS),
            'canVoid' => $canVoid,
            'organizationBranding' => $checkout->organizationBranding($organization),
            'labels' => WorkspaceOrganization::labelsFor($organization),
        ]);
    }

    public function clients(
        Request $request,
        WorkspaceOrganization $workspace,
        CounterCheckoutService $checkout,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        Gate::authorize('operate', [CounterSale::class, $organization]);

        $query = trim($request->string('q')->toString());

        return response()->json([
            'clients' => $checkout->searchClientsWithUnpaidRecords($organization, $query),
        ]);
    }

    public function store(
        StoreCounterSaleRequest $request,
        WorkspaceOrganization $workspace,
        CounterCheckoutService $checkout,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        /** @var User $actor */
        $actor = $request->user();

        $sale = $checkout->checkout($organization, $request->validated(), $actor, allowNegativeStock: false);

        return response()->json([
            'sale' => $checkout->serializeSale($sale, $organization),
            'message' => "Slip {$sale->slip_number} completed.",
        ], 201);
    }

    public function void(
        VoidCounterSaleRequest $request,
        CounterSale $counterSale,
        WorkspaceOrganization $workspace,
        CounterCheckoutService $checkout,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        /** @var User $actor */
        $actor = $request->user();

        $voided = $checkout->void($counterSale, (string) $request->validated('reason'), $actor);

        return response()->json([
            'sale' => $checkout->serializeSale($voided, $organization),
            'message' => "Slip {$voided->slip_number} voided.",
        ]);
    }

    public function slip(
        Request $request,
        CounterSale $counterSale,
        WorkspaceOrganization $workspace,
        CounterCheckoutService $checkout,
    ): Response {
        $organization = $workspace->requireModel();
        Gate::authorize('viewAny', [CounterSale::class, $organization]);

        $format = $request->query('format');
        $initialFormat = in_array($format, ['80mm', '58mm', 'a5'], true) ? $format : '80mm';

        $counterSale->load(['items', 'payments', 'client:id,display_name,phone', 'cashier:id,name', 'voidedBy:id,name']);

        return Inertia::render('workspace/print/order-slip', [
            'sale' => $checkout->serializeSale($counterSale, $organization),
            'initialFormat' => $initialFormat,
            'autoPrint' => $request->boolean('autoprint'),
            'backUrl' => route('workspace.checkout.index', ['tab' => 'slips']),
        ]);
    }
}
