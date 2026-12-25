<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Database\Factories\ServiceRecordFactory;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;
use LogicException;

class ServiceRecord extends Model
{
    /** @use HasFactory<ServiceRecordFactory> */
    use BelongsToOrganization, HasFactory, HasUlids;

    private const CORRECTABLE = [
        'client_id',
        'service_catalog_item_id',
        'assigned_user_id',
        'billed_amount_minor',
        'gross_amount_minor',
        'discount_type',
        'discount_value',
        'vat_exempt_amount_minor',
        'discount_amount_minor',
        'is_vat_exempt_applied',
        'discount_id_number',
        'discount_reason',
        'title',
        'summary',
        'notes',
        'occurred_at',
        'next_follow_up_at',
        'follow_up_note',
        'metadata',
    ];

    protected bool $correcting = false;

    protected bool $updatingFollowUp = false;

    protected bool $updatingDelivery = false;

    protected $fillable = [
        'client_id',
        'service_catalog_item_id',
        'billed_amount_minor',
        'gross_amount_minor',
        'discount_type',
        'discount_value',
        'vat_exempt_amount_minor',
        'discount_amount_minor',
        'is_vat_exempt_applied',
        'discount_id_number',
        'discount_reason',
        'recorded_by',
        'assigned_user_id',
        'title',
        'summary',
        'notes',
        'occurred_at',
        'next_follow_up_at',
        'follow_up_note',
        'metadata',
    ];

    /**
     * @return array{billed_amount_minor: 'integer', gross_amount_minor: 'integer', discount_value: 'float', vat_exempt_amount_minor: 'integer', discount_amount_minor: 'integer', is_vat_exempt_applied: 'boolean', occurred_at: 'datetime', next_follow_up_at: 'date', follow_up_completed_at: 'datetime', last_follow_up_reminded_at: 'datetime', summary_sent_at: 'datetime', summary_sent_count: 'integer', metadata: 'array'}
     */
    protected function casts(): array
    {
        return [
            'billed_amount_minor' => 'integer',
            'gross_amount_minor' => 'integer',
            'discount_value' => 'float',
            'vat_exempt_amount_minor' => 'integer',
            'discount_amount_minor' => 'integer',
            'is_vat_exempt_applied' => 'boolean',
            'occurred_at' => 'datetime',
            'next_follow_up_at' => 'date',
            'follow_up_completed_at' => 'datetime',
            'last_follow_up_reminded_at' => 'datetime',
            'summary_sent_at' => 'datetime',
            'summary_sent_count' => 'integer',
            'metadata' => 'array',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $record): void {
            if (Client::query()->findOrFail($record->client_id)->isArchived()) {
                throw new LogicException('Restore the client before adding a service record.');
            }
        });

        static::updating(function (self $record): void {
            if (array_diff(array_keys($record->getDirty()), ['updated_at']) !== []
                && ! $record->correcting
                && ! $record->updatingFollowUp
                && ! $record->updatingDelivery) {
                throw new LogicException('Use correct() to change a service record.');
            }

            if ($record->isDirty('client_id') && Client::query()->findOrFail($record->client_id)->isArchived()) {
                throw new LogicException('Restore the client before moving a service record.');
            }
        });

        static::deleting(function (): void {
            throw new LogicException('Service records cannot be deleted.');
        });
    }

    /**
     * @param  array<string, mixed>  $changes
     */
    public function correct(array $changes, User $actor): self
    {
        if (! $actor->exists || array_diff(array_keys($changes), self::CORRECTABLE) !== []) {
            throw new LogicException('A saved staff user and correctable fields are required.');
        }

        DB::transaction(function () use ($changes, $actor): void {
            $record = static::query()->lockForUpdate()->whereKey($this->getKey())->firstOrFail();
            $previousValues = $record->only(self::CORRECTABLE);
            $record->fill($changes);

            if (! $record->isDirty()) {
                return;
            }

            $record->revisions()->create([
                'previous_values' => $previousValues,
                'changed_by' => $actor->id,
                'changed_by_name' => $actor->name,
                'changed_at' => now(),
            ]);

            $record->correcting = true;

            try {
                $record->save();
            } finally {
                $record->correcting = false;
            }
        });

        return $this->refresh();
    }

    public function markFollowUpDone(): self
    {
        $this->updatingFollowUp = true;

        try {
            $this->forceFill(['follow_up_completed_at' => now()])->save();
        } finally {
            $this->updatingFollowUp = false;
        }

        return $this->refresh();
    }

    public function undoFollowUpDone(): self
    {
        $this->updatingFollowUp = true;

        try {
            $this->forceFill(['follow_up_completed_at' => null])->save();
        } finally {
            $this->updatingFollowUp = false;
        }

        return $this->refresh();
    }

    public function rescheduleFollowUp(string $date, ?string $note = null): self
    {
        $attributes = [
            'next_follow_up_at' => $date,
            'follow_up_completed_at' => null,
        ];

        if ($note !== null) {
            $trimmed = trim($note);
            $attributes['follow_up_note'] = $trimmed === '' ? null : $trimmed;
        }

        $this->updatingFollowUp = true;

        try {
            $this->forceFill($attributes)->save();
        } finally {
            $this->updatingFollowUp = false;
        }

        return $this->refresh();
    }

    public function recordSummaryDelivery(string $channel, ?string $recipient = null): self
    {
        $this->updatingDelivery = true;

        try {
            $this->forceFill([
                'summary_sent_at' => now(),
                'summary_sent_count' => ((int) $this->summary_sent_count) + 1,
                'summary_last_channel' => $channel,
                'summary_last_recipient' => $channel === 'email' ? $recipient : null,
            ])->save();
        } finally {
            $this->updatingDelivery = false;
        }

        return $this->refresh();
    }

    public function markFollowUpReminded(): self
    {
        $this->updatingDelivery = true;

        try {
            $this->forceFill([
                'last_follow_up_reminded_at' => now(),
            ])->save();
        } finally {
            $this->updatingDelivery = false;
        }

        return $this->refresh();
    }

    /**
     * @return BelongsTo<Client, $this>
     */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /**
     * @return BelongsTo<ServiceCatalogItem, $this>
     */
    public function catalogItem(): BelongsTo
    {
        return $this->belongsTo(ServiceCatalogItem::class, 'service_catalog_item_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function assignedUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'assigned_user_id');
    }

    /**
     * @return HasMany<Payment, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    /**
     * @return HasMany<ServiceRecordRevision, $this>
     */
    public function revisions(): HasMany
    {
        return $this->hasMany(ServiceRecordRevision::class)->orderBy('changed_at')->orderBy('id');
    }
}
