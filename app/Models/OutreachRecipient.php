<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

/**
 * @property string $id
 * @property string $campaign_id
 * @property string $email
 * @property string|null $business_name
 * @property string|null $city
 * @property string $status
 * @property string|null $skip_reason
 * @property string|null $error_message
 * @property CarbonImmutable|null $sent_at
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 * @property-read OutreachCampaign $campaign
 */
class OutreachRecipient extends Model
{
    use HasUlids;

    public const STATUS_PENDING = 'pending';

    public const STATUS_QUEUED = 'queued';

    public const STATUS_SENT = 'sent';

    public const STATUS_FAILED = 'failed';

    public const STATUS_SKIPPED = 'skipped';

    public const SKIP_DUPLICATE = 'duplicate';

    public const SKIP_SUPPRESSED = 'suppressed';

    public const SKIP_ALREADY_CONTACTED = 'already_contacted';

    public const SKIP_CANCELLED = 'cancelled';

    public const SKIP_DAILY_LIMIT = 'daily_limit';

    /**
     * @var list<string>
     */
    public const STATUSES = [
        self::STATUS_PENDING,
        self::STATUS_QUEUED,
        self::STATUS_SENT,
        self::STATUS_FAILED,
        self::STATUS_SKIPPED,
    ];

    protected $fillable = [
        'campaign_id',
        'email',
        'business_name',
        'city',
        'status',
        'skip_reason',
        'error_message',
        'sent_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'sent_at' => 'immutable_datetime',
            'created_at' => 'immutable_datetime',
            'updated_at' => 'immutable_datetime',
        ];
    }

    /**
     * @return Attribute<string, string>
     */
    protected function email(): Attribute
    {
        return Attribute::make(
            get: static fn (string $value): string => Str::lower(trim($value)),
            set: static fn (string $value): string => Str::lower(trim($value)),
        );
    }

    /**
     * @return BelongsTo<OutreachCampaign, $this>
     */
    public function campaign(): BelongsTo
    {
        return $this->belongsTo(OutreachCampaign::class, 'campaign_id');
    }
}
