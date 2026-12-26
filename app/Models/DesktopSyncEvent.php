<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * @property string $id
 * @property string $organization_id
 * @property int|null $user_id
 * @property string $device_id
 * @property string $idempotency_key
 * @property string $entity_type
 * @property string $entity_id
 * @property string|null $server_entity_id
 * @property string $action
 * @property string $status
 * @property array<string, mixed> $response_json
 * @property Carbon $processed_at
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class DesktopSyncEvent extends Model
{
    use BelongsToOrganization, HasUlids;

    public const STATUS_APPLIED = 'applied';

    public const STATUS_CONFLICT = 'conflict';

    public const STATUS_REJECTED = 'rejected';

    protected $fillable = [
        'user_id',
        'device_id',
        'idempotency_key',
        'entity_type',
        'entity_id',
        'server_entity_id',
        'action',
        'status',
        'response_json',
        'processed_at',
    ];

    /**
     * @return array{response_json: 'array', processed_at: 'datetime'}
     */
    protected function casts(): array
    {
        return [
            'response_json' => 'array',
            'processed_at' => 'datetime',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
