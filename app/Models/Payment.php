<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Database\Factories\PaymentFactory;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Facades\DB;
use LogicException;

class Payment extends Model
{
    /** @use HasFactory<PaymentFactory> */
    use BelongsToOrganization, HasFactory, HasUlids;

    public const STATUS_PENDING = 'pending';

    public const STATUS_CONFIRMED = 'confirmed';

    public const STATUS_FAILED = 'failed';

    public const STATUS_VOIDED = 'voided';

    public const PAYER_CLIENT = 'client';

    public const PAYER_THIRD_PARTY = 'third_party';

    private const CORRECTABLE = [
        'client_id', 'service_record_id', 'amount_minor', 'currency', 'method',
        'payer_type', 'payer_name', 'provider_reference', 'paid_at', 'metadata',
    ];

    protected bool $transitioning = false;

    protected bool $revertingToPending = false;

    protected bool $updatingReceipt = false;

    protected $fillable = [
        'client_id',
        'service_record_id',
        'counter_sale_id',
        'amount_minor',
        'currency',
        'method',
        'payer_type',
        'payer_name',
        'status',
        'provider_reference',
        'paid_at',
        'last_receipt_sent_at',
        'metadata',
    ];

    /**
     * @return array{amount_minor: 'integer', paid_at: 'datetime', last_receipt_sent_at: 'datetime', voided_at: 'datetime', metadata: 'array'}
     */
    protected function casts(): array
    {
        return [
            'amount_minor' => 'integer',
            'paid_at' => 'datetime',
            'last_receipt_sent_at' => 'datetime',
            'voided_at' => 'datetime',
            'metadata' => 'array',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $payment): void {
            $payment->status ??= self::STATUS_PENDING;
            $payment->payer_type ??= self::PAYER_CLIENT;

            if (blank($payment->currency)) {
                $payment->currency = Organization::query()->findOrFail($payment->organization_id)->default_currency;
            }

            if (! in_array($payment->status, [self::STATUS_PENDING, self::STATUS_CONFIRMED], true)) {
                throw new LogicException('A new payment must be pending or confirmed.');
            }

            $payment->validateDetails();
        });

        static::updating(function (self $payment): void {
            if ($payment->isDirty('status') && ! $payment->transitioning) {
                throw new LogicException('Use the payment lifecycle methods to change status.');
            }

            if ($payment->getRawOriginal('status') !== self::STATUS_PENDING) {
                $allowed = match (true) {
                    $payment->updatingReceipt => ['last_receipt_sent_at', 'updated_at'],
                    $payment->revertingToPending => ['status', 'paid_at', 'provider_reference', 'updated_at'],
                    $payment->transitioning => ['status', 'voided_at', 'voided_by', 'voided_by_name', 'void_reason', 'updated_at'],
                    default => ['updated_at'],
                };

                if (array_diff(array_keys($payment->getDirty()), $allowed) !== []) {
                    throw new LogicException('Use correct() to replace a confirmed payment.');
                }
            }

            $payment->validateDetails();
        });

        static::deleting(function (): void {
            throw new LogicException('Payments cannot be deleted. Void an erroneous entry instead.');
        });
    }

    private function validateDetails(): void
    {
        $amount = filter_var($this->getAttributes()['amount_minor'] ?? null, FILTER_VALIDATE_INT);

        if ($amount === false || $amount <= 0) {
            throw new LogicException('A payment amount must be a positive integer in minor units.');
        }

        if (! preg_match('/^[A-Z]{3}$/', $this->currency)) {
            throw new LogicException('A payment requires a three letter currency code.');
        }

        if ($this->payer_type !== null && ! in_array($this->payer_type, [self::PAYER_CLIENT, self::PAYER_THIRD_PARTY], true)) {
            throw new LogicException('The payer type is invalid.');
        }

        if ($this->payer_type === self::PAYER_THIRD_PARTY && blank($this->payer_name)) {
            throw new LogicException('A third party payment requires a payer name.');
        }

        if ($this->status === self::STATUS_CONFIRMED && $this->paid_at === null) {
            throw new LogicException('A confirmed payment requires a received date.');
        }

        if ($this->status === self::STATUS_CONFIRMED && $this->payer_type === null) {
            throw new LogicException('Select the payer before confirming this payment.');
        }

        if ($this->status === self::STATUS_VOIDED && (
            $this->voided_at === null || blank($this->voided_by_name) || blank($this->void_reason)
        )) {
            throw new LogicException('A voided payment requires a date, staff name, and reason.');
        }
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function applyTransition(string $status, array $attributes = []): void
    {
        $allowed = match ($this->status) {
            self::STATUS_PENDING => [self::STATUS_CONFIRMED, self::STATUS_FAILED, self::STATUS_VOIDED],
            self::STATUS_CONFIRMED, self::STATUS_FAILED => [self::STATUS_VOIDED],
            default => [],
        };

        if (! in_array($status, $allowed, true)) {
            throw new LogicException('This payment status transition is not allowed.');
        }

        $this->transitioning = true;

        try {
            $this->forceFill(['status' => $status, ...$attributes])->save();
        } finally {
            $this->transitioning = false;
        }
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function transitionTo(string $status, array $attributes = []): void
    {
        DB::transaction(function () use ($status, $attributes): void {
            $payment = static::query()->whereKey($this->getKey())->lockForUpdate()->firstOrFail();
            $payment->applyTransition($status, $attributes);
        });

        $this->refresh();
    }

    public function confirm(DateTimeInterface $receivedAt): void
    {
        $this->transitionTo(self::STATUS_CONFIRMED, ['paid_at' => $receivedAt]);
    }

    public function revertToPending(?string $providerReference = null, bool $restoreReference = false): void
    {
        DB::transaction(function () use ($providerReference, $restoreReference): void {
            $payment = static::query()->whereKey($this->getKey())->lockForUpdate()->firstOrFail();

            if ($payment->status !== self::STATUS_CONFIRMED) {
                throw new LogicException('Only confirmed payments can be reverted to pending.');
            }

            $attributes = [
                'status' => self::STATUS_PENDING,
                'paid_at' => null,
            ];

            if ($restoreReference) {
                $attributes['provider_reference'] = $providerReference;
            }

            $payment->transitioning = true;
            $payment->revertingToPending = true;

            try {
                $payment->forceFill($attributes)->save();
            } finally {
                $payment->transitioning = false;
                $payment->revertingToPending = false;
            }
        });

        $this->refresh();
    }

    public function markFailed(): void
    {
        $this->transitionTo(self::STATUS_FAILED);
    }

    public function voidEntry(User $actor, string $reason): void
    {
        if (! $actor->exists || blank($reason)) {
            throw new LogicException('Voiding a payment requires a saved staff user and reason.');
        }

        $this->transitionTo(self::STATUS_VOIDED, [
            'voided_at' => now(),
            'voided_by' => $actor->id,
            'voided_by_name' => $actor->name,
            'void_reason' => $reason,
        ]);
    }

    /**
     * @param  array<string, mixed>  $changes
     */
    public function correct(array $changes, User $actor, string $reason): self
    {
        if (! $actor->exists || blank($reason) || array_diff(array_keys($changes), self::CORRECTABLE) !== []) {
            throw new LogicException('A saved staff user, reason, and correctable payment fields are required.');
        }

        $replacement = DB::transaction(function () use ($changes, $actor, $reason): self {
            $payment = static::query()->whereKey($this->getKey())->lockForUpdate()->firstOrFail();

            if ($payment->status !== self::STATUS_CONFIRMED) {
                throw new LogicException('Only confirmed payments can be corrected.');
            }

            if ($payment->payer_type === null && ! isset($changes['payer_type'])) {
                throw new LogicException('Select the payer when correcting a payment with unknown payer details.');
            }

            $payment->applyTransition(self::STATUS_VOIDED, [
                'voided_at' => now(),
                'voided_by' => $actor->id,
                'voided_by_name' => $actor->name,
                'void_reason' => $reason,
            ]);

            $replacement = $payment->replicate(['voided_at', 'voided_by', 'voided_by_name', 'void_reason', 'replaces_payment_id']);
            $replacement->fill($changes);
            $replacement->forceFill([
                'status' => self::STATUS_CONFIRMED,
                'replaces_payment_id' => $payment->id,
            ])->save();

            return $replacement;
        });

        $this->refresh();

        return $replacement;
    }

    /**
     * @return BelongsTo<Client, $this>
     */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /**
     * @return BelongsTo<ServiceRecord, $this>
     */
    public function serviceRecord(): BelongsTo
    {
        return $this->belongsTo(ServiceRecord::class);
    }

    /**
     * @return BelongsTo<CounterSale, $this>
     */
    public function counterSale(): BelongsTo
    {
        return $this->belongsTo(CounterSale::class, 'counter_sale_id');
    }

    /**
     * @return BelongsTo<self, $this>
     */
    public function replaces(): BelongsTo
    {
        return $this->belongsTo(self::class, 'replaces_payment_id');
    }

    /**
     * @return HasOne<self, $this>
     */
    public function replacement(): HasOne
    {
        return $this->hasOne(self::class, 'replaces_payment_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function voidedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'voided_by');
    }

    public function markReceiptSent(): self
    {
        $this->updatingReceipt = true;

        try {
            $this->forceFill([
                'last_receipt_sent_at' => now(),
            ])->save();
        } finally {
            $this->updatingReceipt = false;
        }

        return $this->refresh();
    }

    /**
     * @param  Builder<self>  $query
     * @return Builder<self>
     */
    public function scopeThirdPartyReceivable(Builder $query): Builder
    {
        return $query->where(static function (Builder $subQuery): void {
            $subQuery->where('payer_type', self::PAYER_THIRD_PARTY)
                ->orWhere(static function (Builder $payerQuery): void {
                    $payerQuery->whereNotNull('payer_name')
                        ->where('payer_name', '!=', '');
                })
                ->orWhere('method', 'hmo');
        });
    }
}
