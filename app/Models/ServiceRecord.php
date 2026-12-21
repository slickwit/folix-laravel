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

    private const CORRECTABLE = ['client_id', 'title', 'summary', 'notes', 'occurred_at', 'metadata'];

    protected bool $correcting = false;

    protected $fillable = [
        'client_id',
        'recorded_by',
        'title',
        'summary',
        'notes',
        'occurred_at',
        'metadata',
    ];

    /**
     * @return array{occurred_at: 'datetime', metadata: 'array'}
     */
    protected function casts(): array
    {
        return [
            'occurred_at' => 'datetime',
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
            if (array_diff(array_keys($record->getDirty()), ['updated_at']) !== [] && ! $record->correcting) {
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
    public function recordedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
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
