<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;

/**
 * @property string $id
 * @property string $name
 * @property string $category
 * @property string $subject
 * @property string $body_text
 * @property string|null $cta_label
 * @property bool $is_default
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 */
class OutreachTemplate extends Model
{
    use HasUlids;

    public const CATEGORY_CLINIC = 'clinic';

    public const CATEGORY_DENTAL = 'dental';

    public const CATEGORY_SALON = 'salon';

    public const CATEGORY_FOLLOW_UP = 'follow_up';

    public const CATEGORY_CUSTOM = 'custom';

    /**
     * @var list<string>
     */
    public const CATEGORIES = [
        self::CATEGORY_CLINIC,
        self::CATEGORY_DENTAL,
        self::CATEGORY_SALON,
        self::CATEGORY_FOLLOW_UP,
        self::CATEGORY_CUSTOM,
    ];

    protected $fillable = [
        'name',
        'category',
        'subject',
        'body_text',
        'cta_label',
        'is_default',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_default' => 'boolean',
            'created_at' => 'immutable_datetime',
            'updated_at' => 'immutable_datetime',
        ];
    }
}
