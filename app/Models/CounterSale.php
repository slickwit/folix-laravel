<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CounterSale extends Model
{
    use BelongsToOrganization, HasUlids;

    public const STATUS_COMPLETED = 'completed';

    public const STATUS_VOIDED = 'voided';

    public const TAX_VAT = 'vat';

    public const TAX_NON_VAT = 'non_vat';

    protected $fillable = [
        'client_id',
        'user_id',
        'idempotency_key',
        'slip_number',
        'status',
        'retail_gross_centavos',
        'retail_vat_exempt_centavos',
        'retail_discount_centavos',
        'retail_net_centavos',
        'service_settlement_centavos',
        'grand_total_centavos',
        'total_paid_centavos',
        'change_centavos',
        'discount_type',
        'discount_value',
        'osca_pwd_id',
        'tax_status_snapshot',
        'notes',
        'completed_at',
        'voided_at',
        'voided_by',
        'void_reason',
    ];

    /**
     * @return array{retail_gross_centavos: 'integer', retail_vat_exempt_centavos: 'integer', retail_discount_centavos: 'integer', retail_net_centavos: 'integer', service_settlement_centavos: 'integer', grand_total_centavos: 'integer', total_paid_centavos: 'integer', change_centavos: 'integer', discount_value: 'float', completed_at: 'datetime', voided_at: 'datetime'}
     */
    protected function casts(): array
    {
        return [
            'retail_gross_centavos' => 'integer',
            'retail_vat_exempt_centavos' => 'integer',
            'retail_discount_centavos' => 'integer',
            'retail_net_centavos' => 'integer',
            'service_settlement_centavos' => 'integer',
            'grand_total_centavos' => 'integer',
            'total_paid_centavos' => 'integer',
            'change_centavos' => 'integer',
            'discount_value' => 'float',
            'completed_at' => 'datetime',
            'voided_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Client, $this>
     */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function cashier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function voidedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'voided_by');
    }

    /**
     * @return HasMany<CounterSaleItem, $this>
     */
    public function items(): HasMany
    {
        return $this->hasMany(CounterSaleItem::class);
    }

    /**
     * @return HasMany<CounterSalePayment, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(CounterSalePayment::class);
    }

    /**
     * @return HasMany<Payment, $this>
     */
    public function linkedPayments(): HasMany
    {
        return $this->hasMany(Payment::class, 'counter_sale_id');
    }
}
