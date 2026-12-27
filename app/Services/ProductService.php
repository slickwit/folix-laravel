<?php

namespace App\Services;

use App\Models\InventoryMovement;
use App\Models\Organization;
use App\Models\Product;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Product catalog domain logic: creation (with ledger-backed opening stock), updates that can never
 * touch stock_on_hand, listing, KPI valuation, and drawer previews.
 */
final class ProductService
{
    /**
     * @var list<string>
     */
    public const STATUS_FILTERS = ['all', 'low_stock', 'out_of_stock', 'untracked', 'inactive'];

    /**
     * @var list<string>
     */
    private const UPDATABLE_FIELDS = [
        'name',
        'sku',
        'barcode',
        'category',
        'unit',
        'cost_price_centavos',
        'selling_price_centavos',
        'track_inventory',
        'low_stock_threshold',
        'is_active',
        'notes',
    ];

    public function __construct(
        private InventoryLedgerService $ledger,
        private OrganizationContext $context,
    ) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(Organization $organization, array $data, User $actor, ?UploadedFile $image = null): Product
    {
        return $this->context->run($organization->id, function () use ($data, $actor, $image): Product {
            return DB::transaction(function () use ($data, $actor, $image): Product {
                $attributes = Arr::only($data, self::UPDATABLE_FIELDS);
                $attributes['is_active'] = $attributes['is_active'] ?? true;

                $product = Product::query()->create($attributes);
                $openingStock = (int) ($data['opening_stock'] ?? 0);

                if ($product->track_inventory === true && $openingStock > 0) {
                    $this->ledger->recordMovement(
                        $product,
                        InventoryMovement::TYPE_INITIAL_STOCK,
                        $openingStock,
                        $actor,
                        ['notes' => 'Opening stock'],
                    );
                }

                if ($image !== null) {
                    $this->attachImage($product, $image);
                }

                $product->refresh()->load('media');

                AuditLog::record(
                    'inventory',
                    'product_created',
                    "Added product: {$product->name}.",
                    $product,
                    [
                        'product_id' => $product->id,
                        'sku' => $product->sku,
                        'opening_stock' => $product->track_inventory ? $openingStock : 0,
                        'has_image' => $image !== null,
                    ],
                    causer: $actor,
                );

                return $product;
            });
        });
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(Product $product, array $data, User $actor, ?UploadedFile $image = null, bool $removeImage = false): Product
    {
        // Only whitelisted catalog fields are applied: stock_on_hand / opening_stock are never writable here.
        $attributes = Arr::only($data, self::UPDATABLE_FIELDS);

        $product->fill($attributes);
        $changed = array_keys($product->getDirty());

        if ($changed !== []) {
            $product->save();
        }

        $imageChanged = false;
        if ($image !== null) {
            $this->attachImage($product, $image);
            $changed[] = 'image';
            $imageChanged = true;
        } elseif ($removeImage) {
            $this->removeImage($product);
            $changed[] = 'image_removed';
            $imageChanged = true;
        }

        if ($changed !== []) {
            AuditLog::record(
                'inventory',
                'product_updated',
                "Updated product: {$product->name}.",
                $product,
                [
                    'product_id' => $product->id,
                    'changed_fields' => $changed,
                    'image_changed' => $imageChanged,
                ],
                causer: $actor,
            );
        }

        return $product->refresh()->load('media');
    }

    public function attachImage(Product $product, UploadedFile $file): Media
    {
        $disk = $product->resolveImageDisk();
        $extension = strtolower($file->extension() ?: $file->getClientOriginalExtension());
        $storedFileName = strtolower((string) Str::ulid()).($extension !== '' ? '.'.$extension : '');

        return $product
            ->addMedia($file)
            ->usingName($product->name)
            ->usingFileName($storedFileName)
            ->withCustomProperties([
                'organization_id' => $product->organization_id,
                'original_filename' => $file->getClientOriginalName(),
            ])
            ->toMediaCollection(Product::MEDIA_COLLECTION_IMAGE, $disk);
    }

    public function removeImage(Product $product): void
    {
        $product->clearMediaCollection(Product::MEDIA_COLLECTION_IMAGE);
    }

    public function streamImage(Product $product, ?string $variant = null): StreamedResponse
    {
        $product->loadMissing('media');
        $media = $product->imageMedia();

        abort_if($media === null, 404);

        $useThumb = $variant === Product::MEDIA_CONVERSION_THUMB
            && $media->hasGeneratedConversion(Product::MEDIA_CONVERSION_THUMB);

        $relativePath = $useThumb
            ? $media->getPathRelativeToRoot(Product::MEDIA_CONVERSION_THUMB)
            : $media->getPathRelativeToRoot();

        $disk = Storage::disk($media->disk);
        if (! $disk->exists($relativePath)) {
            $relativePath = $media->getPathRelativeToRoot();
            abort_unless($disk->exists($relativePath), 404);
        }

        $stream = $disk->readStream($relativePath);
        abort_if($stream === null, 404);

        $mimeType = $useThumb
            ? 'image/jpeg'
            : ($media->mime_type !== '' ? $media->mime_type : 'application/octet-stream');

        $headers = [
            'Content-Type' => $mimeType,
            'Content-Disposition' => 'inline; filename="'.addslashes($media->file_name).'"',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, max-age=3600',
        ];

        return response()->stream(static function () use ($stream): void {
            fpassthru($stream);
            if (is_resource($stream)) {
                fclose($stream);
            }
        }, 200, $headers);
    }

    /**
     * @param  array{search: string, category: string, status: string}  $filters
     * @return LengthAwarePaginator<int, Product>
     */
    public function list(array $filters, int $perPage): LengthAwarePaginator
    {
        $query = Product::query()->with('media');
        $this->applyStatus($query, $filters['status']);

        if ($filters['category'] !== 'all') {
            $query->where('category', $filters['category']);
        }

        $search = $filters['search'];

        if ($search !== '') {
            $like = '%'.addcslashes($search, '%_\\').'%';

            $query->where(static function (Builder $sub) use ($like): void {
                $sub->where('name', 'ilike', $like)
                    ->orWhere('sku', 'ilike', $like)
                    ->orWhere('barcode', 'ilike', $like);
            });

            // Scanner-friendly: an exact barcode/SKU match floats to the top.
            $query->orderByRaw('CASE WHEN barcode = ? OR sku = ? THEN 0 ELSE 1 END', [$search, $search]);
        }

        return $query
            ->orderByDesc('is_active')
            ->orderBy('name')
            ->orderBy('id')
            ->paginate($perPage)
            ->withQueryString();
    }

    /**
     * @return array{counts: array{all: int, low_stock: int, out_of_stock: int, untracked: int, inactive: int}, activeProducts: int, lowStock: int, outOfStock: int, costValueCentavos: int, retailValueCentavos: int}
     */
    public function kpis(): array
    {
        $counts = [];

        foreach (self::STATUS_FILTERS as $status) {
            $query = Product::query();
            $this->applyStatus($query, $status);
            $counts[$status] = $query->count();
        }

        $valuation = Product::query()
            ->where('is_active', true)
            ->where('track_inventory', true)
            ->where('stock_on_hand', '>', 0)
            ->selectRaw('coalesce(sum(cast(stock_on_hand as bigint) * cast(cost_price_centavos as bigint)), 0) as cost_value, coalesce(sum(cast(stock_on_hand as bigint) * cast(selling_price_centavos as bigint)), 0) as retail_value')
            ->first();

        return [
            'counts' => [
                'all' => $counts['all'],
                'low_stock' => $counts['low_stock'],
                'out_of_stock' => $counts['out_of_stock'],
                'untracked' => $counts['untracked'],
                'inactive' => $counts['inactive'],
            ],
            'activeProducts' => $counts['all'],
            'lowStock' => $counts['low_stock'],
            'outOfStock' => $counts['out_of_stock'],
            'costValueCentavos' => (int) ($valuation?->getAttribute('cost_value') ?? 0),
            'retailValueCentavos' => (int) ($valuation?->getAttribute('retail_value') ?? 0),
        ];
    }

    /**
     * @return list<string>
     */
    public function categories(): array
    {
        /** @var list<string> $categories */
        $categories = Product::query()
            ->whereNotNull('category')
            ->where('category', '!=', '')
            ->distinct()
            ->orderBy('category')
            ->pluck('category')
            ->values()
            ->all();

        return $categories;
    }

    /**
     * @return array<string, mixed>
     */
    public function serialize(Product $product, bool $includeCost): array
    {
        $cost = $product->cost_price_centavos;
        $selling = $product->selling_price_centavos;
        $margin = $selling - $cost;

        return [
            'id' => $product->id,
            'name' => $product->name,
            'sku' => $product->sku,
            'barcode' => $product->barcode,
            'category' => $product->category,
            'unit' => $product->unit,
            'sellingPriceCentavos' => $selling,
            'costPriceCentavos' => $includeCost ? $cost : null,
            'marginCentavos' => $includeCost ? $margin : null,
            'marginPercent' => $includeCost && $selling > 0 ? round(($margin / $selling) * 100, 1) : null,
            'trackInventory' => (bool) $product->track_inventory,
            'stockOnHand' => $product->stock_on_hand,
            'lowStockThreshold' => $product->low_stock_threshold,
            'stockStatus' => $product->stockStatus(),
            'isActive' => (bool) $product->is_active,
            'notes' => $product->notes,
            'imageUrl' => $product->imageUrl(),
            'imageThumbUrl' => $product->imageThumbUrl(),
            'updatedAt' => $product->updated_at?->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function preview(Product $product, bool $includeCost): array
    {
        $product->loadMissing('media');
        $movements = $product->movements()
            ->with('user:id,name')
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->limit(25)
            ->get()
            ->map(static fn (InventoryMovement $movement): array => [
                'id' => $movement->id,
                'type' => $movement->type,
                'quantityDelta' => $movement->quantity_delta,
                'balanceAfter' => $movement->balance_after,
                'unitCostCentavos' => $includeCost ? $movement->unit_cost_centavos : null,
                'notes' => $movement->notes,
                'occurredAt' => $movement->occurred_at->toIso8601String(),
                'actorName' => $movement->user?->name,
            ])
            ->values()
            ->all();

        return [
            'product' => $this->serialize($product, $includeCost),
            'movements' => $movements,
        ];
    }

    /**
     * @param  Builder<Product>  $query
     */
    private function applyStatus(Builder $query, string $status): void
    {
        match ($status) {
            'inactive' => $query->where('is_active', false),
            'low_stock' => $query->where('is_active', true)
                ->where('track_inventory', true)
                ->where('stock_on_hand', '>', 0)
                ->whereColumn('stock_on_hand', '<=', 'low_stock_threshold'),
            'out_of_stock' => $query->where('is_active', true)
                ->where('track_inventory', true)
                ->where('stock_on_hand', '<=', 0),
            'untracked' => $query->where('is_active', true)->where('track_inventory', false),
            default => $query->where('is_active', true),
        };
    }
}
