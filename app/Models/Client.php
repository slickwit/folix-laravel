<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Client extends Model
{
    use BelongsToOrganization, HasFactory, HasUlids;

    protected $fillable = [
        'display_name',
        'email',
        'phone',
        'metadata',
    ];

    /**
     * @return array{metadata: 'array', archived_at: 'datetime'}
     */
    protected function casts(): array
    {
        return [
            'metadata' => 'array',
            'archived_at' => 'datetime',
        ];
    }

    public function isArchived(): bool
    {
        return $this->archived_at !== null;
    }

    public function archive(): void
    {
        if (! $this->isArchived()) {
            $this->forceFill(['archived_at' => now()])->save();
        }
    }

    public function restoreFromArchive(): void
    {
        $this->forceFill(['archived_at' => null])->save();
    }

    /**
     * @return HasMany<IntakeSubmission, $this>
     */
    public function intakeSubmissions(): HasMany
    {
        return $this->hasMany(IntakeSubmission::class);
    }

    /**
     * @return HasMany<ServiceRecord, $this>
     */
    public function serviceRecords(): HasMany
    {
        return $this->hasMany(ServiceRecord::class);
    }

    /**
     * @return HasMany<Payment, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }
}
