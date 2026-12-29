<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property string $id
 * @property string $sender_id
 * @property string|null $template_id
 * @property string|null $batch_id
 * @property string $name
 * @property string $subject
 * @property string $body_text
 * @property string|null $cta_label
 * @property int $delay_seconds
 * @property string $status
 * @property int $total_count
 * @property int $sent_count
 * @property int $failed_count
 * @property int $skipped_count
 * @property int $created_by
 * @property CarbonImmutable|null $started_at
 * @property CarbonImmutable|null $completed_at
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 * @property-read OutreachSender $sender
 * @property-read OutreachTemplate|null $template
 * @property-read User $creator
 * @property-read Collection<int, OutreachRecipient> $recipients
 */
class OutreachCampaign extends Model
{
    use HasUlids;

    public const STATUS_DRAFT = 'draft';

    public const STATUS_QUEUED = 'queued';

    public const STATUS_SENDING = 'sending';

    public const STATUS_COMPLETED = 'completed';

    public const STATUS_CANCELLED = 'cancelled';

    public const STATUS_FAILED = 'failed';

    /**
     * @var list<string>
     */
    public const STATUSES = [
        self::STATUS_DRAFT,
        self::STATUS_QUEUED,
        self::STATUS_SENDING,
        self::STATUS_COMPLETED,
        self::STATUS_CANCELLED,
        self::STATUS_FAILED,
    ];

    /**
     * @var list<string>
     */
    public const TERMINAL_STATUSES = [
        self::STATUS_COMPLETED,
        self::STATUS_CANCELLED,
        self::STATUS_FAILED,
    ];

    protected $fillable = [
        'sender_id',
        'template_id',
        'batch_id',
        'name',
        'subject',
        'body_text',
        'cta_label',
        'delay_seconds',
        'status',
        'total_count',
        'sent_count',
        'failed_count',
        'skipped_count',
        'created_by',
        'started_at',
        'completed_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'delay_seconds' => 'integer',
            'total_count' => 'integer',
            'sent_count' => 'integer',
            'failed_count' => 'integer',
            'skipped_count' => 'integer',
            'created_by' => 'integer',
            'started_at' => 'immutable_datetime',
            'completed_at' => 'immutable_datetime',
            'created_at' => 'immutable_datetime',
            'updated_at' => 'immutable_datetime',
        ];
    }

    /**
     * @return BelongsTo<OutreachSender, $this>
     */
    public function sender(): BelongsTo
    {
        return $this->belongsTo(OutreachSender::class, 'sender_id');
    }

    /**
     * @return BelongsTo<OutreachTemplate, $this>
     */
    public function template(): BelongsTo
    {
        return $this->belongsTo(OutreachTemplate::class, 'template_id');
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * @return HasMany<OutreachRecipient, $this>
     */
    public function recipients(): HasMany
    {
        return $this->hasMany(OutreachRecipient::class, 'campaign_id');
    }
}
