<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property string $id
 * @property string $name
 * @property string $email
 * @property string $business_name
 * @property string|null $source
 * @property string|null $plan
 * @property string $token_hash
 * @property CarbonImmutable $expires_at
 * @property CarbonImmutable|null $activated_at
 * @property string|null $organization_id
 * @property int|null $user_id
 * @property string|null $ip_address
 * @property string|null $user_agent
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 */
class TrialRequest extends Model
{
    use HasUlids;

    protected $fillable = [
        'name',
        'email',
        'business_name',
        'source',
        'plan',
        'token_hash',
        'expires_at',
        'activated_at',
        'organization_id',
        'user_id',
        'ip_address',
        'user_agent',
    ];

    /**
     * @return array{expires_at: 'datetime', activated_at: 'datetime'}
     */
    protected function casts(): array
    {
        return [
            'expires_at' => 'datetime',
            'activated_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<Organization, $this>
     */
    public function organization(): BelongsTo
    {
        return $this->belongsTo(Organization::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function isActivated(): bool
    {
        return $this->activated_at !== null;
    }

    public function isExpired(): bool
    {
        return ! $this->expires_at->isFuture();
    }

    public function isPending(): bool
    {
        return ! $this->isActivated() && ! $this->isExpired();
    }
}
