<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Retail product. `stock_on_hand` is a denormalized snapshot that may only change
 * through InventoryLedgerService (it is intentionally not mass-assignable).
 */
class Product extends Model
{
    use BelongsToOrganization, HasUlids, SoftDeletes;

    public const STATUS_IN_STOCK = 'in_stock';

    public const STATUS_LOW = 'low_stock';

    public const STATUS_OUT = 'out_of_stock';

    public const STATUS_UNTRACKED = 'untracked';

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
