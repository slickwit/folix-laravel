<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CounterSalePayment extends Model
{
    use BelongsToOrganization, HasUlids;

    public const METHOD_CASH = 'cash';

    public const METHOD_GCASH = 'gcash';

    public const METHOD_CARD = 'card';

    public const METHOD_BANK_TRANSFER = 'bank_transfer';

    public const METHOD_HMO = 'hmo';

    /**
     * @var list<string>
     */
    public const METHODS = [
        self::METHOD_CASH,
        self::METHOD_GCASH,
        self::METHOD_CARD,
        self::METHOD_BANK_TRANSFER,
        self::METHOD_HMO,
    ];

    protected $fillable = [
        'counter_sale_id',
        'method',
        'amount_centavos',
        'tendered_centavos',
        'change_centavos',
        'reference_no',
    ];

    /**
     * @return array{amount_centavos: 'integer', tendered_centavos: 'integer', change_centavos: 'integer'}
     */
    protected function casts(): array
    {
        return [
            'amount_centavos' => 'integer',
            'tendered_centavos' => 'integer',
            'change_centavos' => 'integer',
        ];
    }

    /**
     * @return BelongsTo<CounterSale, $this>
     */
    public function sale(): BelongsTo
    {
        return $this->belongsTo(CounterSale::class, 'counter_sale_id');
    }
}
