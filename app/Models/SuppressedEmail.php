<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

/**
 * @property string $id
 * @property string $email
 * @property string $reason
 * @property string|null $notes
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 */
class SuppressedEmail extends Model
{
    use HasUlids;

    public const REASON_UNSUBSCRIBED = 'unsubscribed';

    public const REASON_BOUNCED = 'bounced';

    public const REASON_MANUAL = 'manual';

    public const REASON_REPLIED_STOP = 'replied_stop';

    /**
     * @var list<string>
     */
    public const REASONS = [
        self::REASON_UNSUBSCRIBED,
        self::REASON_BOUNCED,
        self::REASON_MANUAL,
        self::REASON_REPLIED_STOP,
    ];

    protected $fillable = [
        'email',
        'reason',
        'notes',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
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
}
