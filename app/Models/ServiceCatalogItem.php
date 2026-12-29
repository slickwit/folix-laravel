<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Database\Factories\ServiceCatalogItemFactory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ServiceCatalogItem extends Model
{
    use BelongsToOrganization;

    /** @use HasFactory<ServiceCatalogItemFactory> */
    use HasFactory;

    use HasUlids;

    protected $fillable = [
        'name',
        'category',
        'description',
        'default_summary',
        'default_detailed_notes',
        'default_follow_up_days',
        'default_follow_up_note',
        'default_price_minor',
        'default_duration_minutes',
        'is_active',
        'is_bookable_online',
        'booking_duration_minutes',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'default_price_minor' => 'integer',
            'default_duration_minutes' => 'integer',
            'default_follow_up_days' => 'integer',
            'is_active' => 'boolean',
            'is_bookable_online' => 'boolean',
            'booking_duration_minutes' => 'integer',
        ];
    }

    public function effectiveBookingDurationMinutes(int $fallback): int
    {
        $duration = $this->booking_duration_minutes ?? $this->default_duration_minutes ?? $fallback;

        return max(5, $duration);
    }

    /**
     * @param  Builder<self>  $query
     */
    public function scopeActive(Builder $query): void
    {
        $query->where('is_active', true);
    }

    /**
     * @return HasMany<ServiceRecord, $this>
     */
    public function serviceRecords(): HasMany
    {
        return $this->hasMany(ServiceRecord::class);
    }
}
