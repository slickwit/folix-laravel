<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class IntakeForm extends Model
{
    use BelongsToOrganization, HasFactory, HasUlids;

    protected $fillable = [
        'name',
        'status',
        'definition',
        'consent_config',
        'metadata',
        'published_at',
        'expires_at',
    ];

    protected function casts(): array
    {
        return [
            'definition' => 'array',
            'consent_config' => 'array',
            'metadata' => 'array',
            'published_at' => 'datetime',
            'expires_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $form): void {
            $form->public_token ??= (string) Str::ulid();
        });
    }

    public function intakeSubmissions(): HasMany
    {
        return $this->hasMany(IntakeSubmission::class);
    }
}
