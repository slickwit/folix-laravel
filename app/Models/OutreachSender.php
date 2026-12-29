<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property string $id
 * @property string $label
 * @property string $from_name
 * @property string $from_email
 * @property string|null $reply_to_email
 * @property string $mailer_mode
 * @property string|null $smtp_host
 * @property int|null $smtp_port
 * @property string|null $smtp_encryption
 * @property string|null $smtp_username
 * @property string|null $smtp_password
 * @property int $daily_limit
 * @property bool $is_default
 * @property bool $is_active
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 * @property-read Collection<int, OutreachCampaign> $campaigns
 */
class OutreachSender extends Model
{
    use HasUlids;

    public const MAILER_DEFAULT_SMTP = 'default_smtp';

    public const MAILER_CUSTOM_SMTP = 'custom_smtp';

    /**
     * @var list<string>
     */
    public const MAILER_MODES = [
        self::MAILER_DEFAULT_SMTP,
        self::MAILER_CUSTOM_SMTP,
    ];

    public const ENCRYPTION_TLS = 'tls';

    public const ENCRYPTION_SSL = 'ssl';

    /**
     * @var list<string>
     */
    public const ENCRYPTIONS = [
        self::ENCRYPTION_TLS,
        self::ENCRYPTION_SSL,
    ];

    protected $fillable = [
        'label',
        'from_name',
        'from_email',
        'reply_to_email',
        'mailer_mode',
        'smtp_host',
        'smtp_port',
        'smtp_encryption',
        'smtp_username',
        'smtp_password',
        'daily_limit',
        'is_default',
        'is_active',
    ];

    /**
     * @var list<string>
     */
    protected $hidden = [
        'smtp_password',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'smtp_password' => 'encrypted',
            'smtp_port' => 'integer',
            'daily_limit' => 'integer',
            'is_default' => 'boolean',
            'is_active' => 'boolean',
            'created_at' => 'immutable_datetime',
            'updated_at' => 'immutable_datetime',
        ];
    }

    public function hasSmtpPassword(): bool
    {
        $raw = $this->getRawOriginal('smtp_password');

        return is_string($raw) && $raw !== '';
    }

    /**
     * @return HasMany<OutreachCampaign, $this>
     */
    public function campaigns(): HasMany
    {
        return $this->hasMany(OutreachCampaign::class, 'sender_id');
    }
}
