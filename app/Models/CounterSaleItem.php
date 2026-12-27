<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CounterSaleItem extends Model
{
    use BelongsToOrganization, HasUlids;

    public const TYPE_PRODUCT = 'product';

    public const TYPE_SERVICE_RECORD = 'service_record';

    public const TYPE_CUSTOM = 'custom';

    /**
     * @var list<string>
     */
    public const TYPES = [
        self::TYPE_PRODUCT,
        self::TYPE_SERVICE_RECORD,
        self::TYPE_CUSTOM,
    ];

    protected $fillable = [
        'counter_sale_id',
        'item_type',
        'product_id',
        'service_record_id',
        'description',
        'sku_snapshot',
        'unit_snapshot',
        'quantity',
        'unit_price_centavos',
        'unit_cost_centavos',
        'line_total_centavos',
    ];

    /**
     * @return array{quantity: 'integer', unit_price_centavos: 'integer', unit_cost_centavos: 'integer', line_total_centavos: 'integer'}
     */
    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'unit_price_centavos' => 'integer',
            'unit_cost_centavos' => 'integer',
            'line_total_centavos' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<CounterSale, $this>
     */
    public function sale(): BelongsTo
    {
        return $this->belongsTo(CounterSale::class, 'counter_sale_id');
    }

    /**
     * @return BelongsTo<Product, $this>
     */
    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class)->withTrashed();
    }

    /**
     * @return BelongsTo<ServiceRecord, $this>
     */
    public function serviceRecord(): BelongsTo
    {
        return $this->belongsTo(ServiceRecord::class);
    }
}
