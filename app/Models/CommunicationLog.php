<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Intentionally omits BelongsToOrganization global scope so platform-level
 * rows (organization_id = null) and queue/CLI writes work cleanly; tenant
 * queries must always scope explicitly by organization_id.
 *
 * @property string $id
 * @property string|null $organization_id
 * @property string|null $client_id
 * @property int|null $triggered_by_user_id
 * @property string|null $resent_from_id
 * @property string $channel
 * @property string $category
 * @property string|null $template_key
 * @property string $status
 * @property string|null $recipient_name
 * @property string $recipient_address
 * @property string|null $from_address
 * @property string|null $reply_to_address
 * @property string $subject
 * @property string|null $excerpt
 * @property string|null $html_body
 * @property string|null $text_body
 * @property bool $is_sensitive
 * @property string|null $mailer
 * @property string|null $provider_message_id
 * @property string|null $error_message
 * @property array<string, mixed>|null $metadata
 * @property CarbonImmutable|null $sent_at
 * @property CarbonImmutable|null $body_pruned_at
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 * @property-read Organization|null $organization
 * @property-read Client|null $client
 * @property-read User|null $triggeredBy
 * @property-read CommunicationLog|null $resentFrom
 */
class CommunicationLog extends Model
{
    use HasUlids;

    public const CHANNEL_EMAIL = 'email';

    public const CHANNEL_SMS = 'sms';

    public const CHANNEL_COPY = 'copy';

    public const STATUS_SENT = 'sent';

    public const STATUS_FAILED = 'failed';

    public const CATEGORY_ONBOARDING = 'onboarding';

    public const CATEGORY_AUTH = 'auth';

    public const CATEGORY_REMINDERS = 'reminders';

    public const CATEGORY_FOLLOW_UPS = 'follow_ups';

    public const CATEGORY_BILLING = 'billing';

    public const CATEGORY_TEAM = 'team';

    public const CATEGORY_SYSTEM = 'system';

    public const CATEGORY_GENERAL = 'general';

    /**
     * @var list<string>
     */
    public const ALL_CATEGORIES = [
        self::CATEGORY_ONBOARDING,
        self::CATEGORY_AUTH,
        self::CATEGORY_REMINDERS,
        self::CATEGORY_FOLLOW_UPS,
        self::CATEGORY_BILLING,
        self::CATEGORY_TEAM,
        self::CATEGORY_SYSTEM,
        self::CATEGORY_GENERAL,
    ];

    /**
     * Categories visible to non-owner Staff inside tenant workspaces.
     *
     * @var list<string>
     */
    public const STAFF_VISIBLE_CATEGORIES = [
        self::CATEGORY_REMINDERS,
        self::CATEGORY_FOLLOW_UPS,
        self::CATEGORY_BILLING,
        self::CATEGORY_GENERAL,
    ];

    protected $fillable = [
        'organization_id',
        'client_id',
        'triggered_by_user_id',
        'resent_from_id',
        'channel',
        'category',
        'template_key',
        'status',
        'recipient_name',
        'recipient_address',
        'from_address',
        'reply_to_address',
        'subject',
        'excerpt',
        'html_body',
        'text_body',
        'is_sensitive',
        'mailer',
        'provider_message_id',
        'error_message',
        'metadata',
        'sent_at',
        'body_pruned_at',
    ];

    /**
     * @return array{is_sensitive: 'boolean', metadata: 'array', sent_at: 'immutable_datetime', body_pruned_at: 'immutable_datetime'}
     */
    protected function casts(): array
    {
        return [
            'is_sensitive' => 'boolean',
            'metadata' => 'array',
            'sent_at' => 'immutable_datetime',
            'body_pruned_at' => 'immutable_datetime',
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
     * @return BelongsTo<Client, $this>
     */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function triggeredBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'triggered_by_user_id');
    }

    /**
     * @return BelongsTo<CommunicationLog, $this>
     */
    public function resentFrom(): BelongsTo
    {
        return $this->belongsTo(self::class, 'resent_from_id');
    }

    /**
     * @return HasMany<CommunicationLog, $this>
     */
    public function resends(): HasMany
    {
        return $this->hasMany(self::class, 'resent_from_id');
    }

    public function canResend(): bool
    {
        return $this->channel === self::CHANNEL_EMAIL
            && ! $this->is_sensitive
            && $this->body_pruned_at === null
            && ($this->html_body !== null || $this->text_body !== null);
    }
}
