<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Database\Factories\IntakeFormVersionFactory;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use LogicException;

class IntakeFormVersion extends Model
{
    /** @use HasFactory<IntakeFormVersionFactory> */
    use BelongsToOrganization, HasFactory, HasUlids;

    public $timestamps = false;

    // Consent configuration uses text, required, and signature_required keys.
    protected $fillable = [
        'version_number',
        'name',
        'definition',
        'consent_config',
        'published_at',
    ];

    /**
     * @return array{version_number: 'integer', definition: 'array', consent_config: 'array', published_at: 'datetime', created_at: 'datetime'}
     */
    protected function casts(): array
    {
        return [
            'version_number' => 'integer',
            'definition' => 'array',
            'consent_config' => 'array',
            'published_at' => 'datetime',
            'created_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::updating(function (): void {
            throw new LogicException('Published form versions cannot be changed.');
        });

        static::deleting(function (): void {
            throw new LogicException('Published form versions cannot be deleted.');
        });
    }

    /**
     * @return BelongsTo<IntakeForm, $this>
     */
    public function intakeForm(): BelongsTo
    {
        return $this->belongsTo(IntakeForm::class);
    }

    /**
     * @return HasMany<IntakeSubmission, $this>
     */
    public function submissions(): HasMany
    {
        return $this->hasMany(IntakeSubmission::class, 'form_version_id');
    }
}
