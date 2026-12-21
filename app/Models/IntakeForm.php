<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Database\Factories\IntakeFormFactory;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;

class IntakeForm extends Model
{
    /** @use HasFactory<IntakeFormFactory> */
    use BelongsToOrganization, HasFactory, HasUlids;

    public const STATUS_DRAFT = 'draft';

    public const STATUS_PUBLISHED = 'published';

    public const STATUS_CLOSED = 'closed';

    /** @var array<string, mixed> */
    protected $attributes = [
        'status' => self::STATUS_DRAFT,
    ];

    protected bool $changingPublication = false;

    protected $fillable = [
        'name',
        'definition',
        'consent_config',
        'metadata',
        'expires_at',
    ];

    /**
     * @return array{definition: 'array', consent_config: 'array', metadata: 'array', published_at: 'datetime', expires_at: 'datetime'}
     */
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

        static::updating(function (self $form): void {
            if ($form->isDirty(['status', 'published_at']) && ! $form->changingPublication) {
                throw new LogicException('Use publish() or close() to change form publication.');
            }
        });

        static::deleting(function (self $form): void {
            if ($form->versions()->exists() || $form->intakeSubmissions()->exists()) {
                throw new LogicException('Close forms with history instead of deleting them.');
            }
        });
    }

    public function publish(): IntakeFormVersion
    {
        $version = DB::transaction(function (): IntakeFormVersion {
            $form = static::query()->lockForUpdate()->whereKey($this->getKey())->firstOrFail();

            if ($form->status === self::STATUS_CLOSED) {
                throw new LogicException('Reopen the form before publishing a new version.');
            }

            $publishedAt = now();

            $version = $form->versions()->create([
                'version_number' => ((int) $form->versions()->max('version_number')) + 1,
                'name' => $form->name,
                'definition' => $form->definition,
                'consent_config' => $form->consent_config,
                'published_at' => $publishedAt,
            ]);

            $form->changingPublication = true;

            try {
                $form->forceFill(['status' => self::STATUS_PUBLISHED, 'published_at' => $publishedAt])->save();
            } finally {
                $form->changingPublication = false;
            }

            return $version;
        });

        $this->refresh();

        return $version;
    }

    public function close(): void
    {
        $this->changingPublication = true;

        try {
            $this->forceFill(['status' => self::STATUS_CLOSED])->save();
        } finally {
            $this->changingPublication = false;
        }
    }

    public function reopen(): void
    {
        DB::transaction(function (): void {
            $form = static::query()->lockForUpdate()->whereKey($this->getKey())->firstOrFail();

            if ($form->status !== self::STATUS_CLOSED) {
                throw new LogicException('Only a closed form can be reopened.');
            }

            $hasPublishedVersion = $form->versions()->exists();

            if ($hasPublishedVersion && $form->expires_at !== null && ! $form->expires_at->isFuture()) {
                throw new LogicException('Extend the expiry date before reopening the form.');
            }

            $form->changingPublication = true;

            try {
                $form->forceFill(['status' => $hasPublishedVersion ? self::STATUS_PUBLISHED : self::STATUS_DRAFT])->save();
            } finally {
                $form->changingPublication = false;
            }
        });

        $this->refresh();
    }

    /**
     * @param  array<string, mixed>  $response
     */
    public function submit(IntakeFormVersion $version, array $response): IntakeSubmission
    {
        if (! $version->exists) {
            throw new LogicException('A published form version is required.');
        }

        return DB::transaction(function () use ($version, $response): IntakeSubmission {
            $form = static::query()->lockForUpdate()->whereKey($this->getKey())->firstOrFail();

            return $form->intakeSubmissions()->create([
                ...$response,
                'form_version_id' => $version->getKey(),
            ]);
        });
    }

    public function isAcceptingSubmissions(): bool
    {
        return $this->status === self::STATUS_PUBLISHED
            && ($this->expires_at === null || $this->expires_at->isFuture());
    }

    /**
     * @return HasMany<IntakeFormVersion, $this>
     */
    public function versions(): HasMany
    {
        return $this->hasMany(IntakeFormVersion::class);
    }

    /**
     * @return HasOne<IntakeFormVersion, $this>
     */
    public function publishedVersion(): HasOne
    {
        return $this->hasOne(IntakeFormVersion::class)->ofMany('version_number', 'max');
    }

    /**
     * @return HasMany<IntakeSubmission, $this>
     */
    public function intakeSubmissions(): HasMany
    {
        return $this->hasMany(IntakeSubmission::class);
    }
}
