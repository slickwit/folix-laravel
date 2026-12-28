<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property string $id
 * @property string $key
 * @property string $subject
 * @property string|null $greeting
 * @property string $body_markdown
 * @property string|null $cta_label
 * @property string|null $footer_markdown
 * @property string $logo_mode
 * @property bool $is_enabled
 * @property int|null $updated_by_user_id
 * @property CarbonImmutable|null $created_at
 * @property CarbonImmutable|null $updated_at
 * @property-read User|null $updatedBy
 */
class EmailTemplate extends Model
{
    use HasUlids;

    protected $fillable = [
        'key',
        'subject',
        'greeting',
        'body_markdown',
        'cta_label',
        'footer_markdown',
        'logo_mode',
        'is_enabled',
        'updated_by_user_id',
    ];

    /**
     * @return array{is_enabled: 'boolean'}
     */
    protected function casts(): array
    {
        return [
            'is_enabled' => 'boolean',
        ];
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function updatedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by_user_id');
    }
}
