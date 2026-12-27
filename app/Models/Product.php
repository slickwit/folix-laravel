<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use LogicException;
use Spatie\Image\Enums\Fit;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

/**
 * Retail product. `stock_on_hand` is a denormalized snapshot that may only change
 * through InventoryLedgerService (it is intentionally not mass-assignable).
 */
class Product extends Model implements HasMedia
{
    use BelongsToOrganization, HasUlids, InteractsWithMedia, SoftDeletes;

    public const STATUS_IN_STOCK = 'in_stock';

    public const STATUS_LOW = 'low_stock';

    public const STATUS_OUT = 'out_of_stock';

    public const STATUS_UNTRACKED = 'untracked';

    public const MEDIA_COLLECTION_IMAGE = 'image';

    public const MEDIA_CONVERSION_THUMB = 'thumb';

    public const MAX_IMAGE_KB = 5120;

    /**
     * @var list<string>
     */
    public const ALLOWED_IMAGE_MIMES = [
        'image/jpeg',
        'image/png',
        'image/webp',
    ];

    protected $fillable = [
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

    /**
     * @return array{cost_price_centavos: 'integer', selling_price_centavos: 'integer', track_inventory: 'boolean', stock_on_hand: 'integer', low_stock_threshold: 'integer', is_active: 'boolean'}
     */
    protected function casts(): array
    {
        return [
            'cost_price_centavos' => 'integer',
            'selling_price_centavos' => 'integer',
            'track_inventory' => 'boolean',
            'stock_on_hand' => 'integer',
            'low_stock_threshold' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    public function resolveImageDisk(): string
    {
        $disk = (string) config('folix.media_disk', config('folix.signatures_disk', 'local'));

        if ($disk === 'public') {
            throw new LogicException('Product images cannot be stored on the public disk.');
        }

        return $disk;
    }

    public function registerMediaCollections(): void
    {
        $this->addMediaCollection(self::MEDIA_COLLECTION_IMAGE)
            ->singleFile()
            ->useDisk($this->resolveImageDisk())
            ->acceptsMimeTypes(self::ALLOWED_IMAGE_MIMES);
    }

    public function registerMediaConversions(?Media $media = null): void
    {
        $this->addMediaConversion(self::MEDIA_CONVERSION_THUMB)
            ->performOnCollections(self::MEDIA_COLLECTION_IMAGE)
            ->nonQueued()
            ->fit(Fit::Crop, 320, 320);
    }

    public function imageMedia(): ?Media
    {
        if (! $this->relationLoaded('media')) {
            return null;
        }

        $media = $this->media->firstWhere('collection_name', self::MEDIA_COLLECTION_IMAGE);

        return $media instanceof Media ? $media : null;
    }

    public function imageUrl(): ?string
    {
        $media = $this->imageMedia();

        if ($media === null) {
            return null;
        }

        return route('workspace.inventory.image', [
            'product' => $this->id,
            'v' => $media->updated_at->timestamp ?? $media->id,
        ]);
    }

    public function imageThumbUrl(): ?string
    {
        $media = $this->imageMedia();

        if ($media === null) {
            return null;
        }

        return route('workspace.inventory.image', [
            'product' => $this->id,
            'variant' => self::MEDIA_CONVERSION_THUMB,
            'v' => $media->updated_at->timestamp ?? $media->id,
        ]);
    }

    /**
     * @return HasMany<InventoryMovement, $this>
     */
    public function movements(): HasMany
    {
        return $this->hasMany(InventoryMovement::class);
    }

    public function stockStatus(): string
    {
        if (! $this->track_inventory) {
            return self::STATUS_UNTRACKED;
        }

        if ($this->stock_on_hand <= 0) {
            return self::STATUS_OUT;
        }

        if ($this->stock_on_hand <= $this->low_stock_threshold) {
            return self::STATUS_LOW;
        }

        return self::STATUS_IN_STOCK;
    }
}
