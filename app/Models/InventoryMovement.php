<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

/**
 * Strictly append-only stock ledger entry. Corrections are made with new compensating rows.
 */
class InventoryMovement extends Model
{
    use BelongsToOrganization, HasUlids;

    public const TYPE_INITIAL_STOCK = 'initial_stock';

    public const TYPE_STOCK_IN = 'stock_in';

    public const TYPE_SALE = 'sale';

    public const TYPE_VOID_RESTOCK = 'void_restock';

    public const TYPE_ADJUSTMENT = 'adjustment';

    public const TYPE_DAMAGE_SHRINKAGE = 'damage_shrinkage';

    public const TYPE_RETURN_IN = 'return_in';

    /**
     * @var list<string>
     */
    public const TYPES = [
        self::TYPE_INITIAL_STOCK,
        self::TYPE_STOCK_IN,
        self::TYPE_SALE,
        self::TYPE_VOID_RESTOCK,
        self::TYPE_ADJUSTMENT,
        self::TYPE_DAMAGE_SHRINKAGE,
        self::TYPE_RETURN_IN,
    ];

    protected $fillable = [
        'product_id',
        'user_id',
        'idempotency_key',
        'type',
        'quantity_delta',
        'balance_after',
        'unit_cost_centavos',
        'reference_type',
        'reference_id',
        'notes',
        'occurred_at',
    ];

    /**
     * @return array{quantity_delta: 'integer', balance_after: 'integer', unit_cost_centavos: 'integer', occurred_at: 'datetime'}
     */
    protected function casts(): array
    {
        return [
            'quantity_delta' => 'integer',
            'balance_after' => 'integer',
            'unit_cost_centavos' => 'integer',
            'occurred_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::updating(function (): void {
            throw new LogicException('Inventory movements are append-only. Record a compensating movement instead.');
        });

        static::deleting(function (): void {
            throw new LogicException('Inventory movements are append-only and cannot be deleted.');
        });
    }

    /**
     * @return BelongsTo<Product, $this>
     */
    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class)->withTrashed();
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
