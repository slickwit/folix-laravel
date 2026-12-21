<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Database\Factories\IntakeSubmissionFactory;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;
use LogicException;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;

class IntakeSubmission extends Model implements HasMedia
{
    /** @use HasFactory<IntakeSubmissionFactory> */
    use BelongsToOrganization, HasFactory, HasUlids, InteractsWithMedia;

    public const MEDIA_COLLECTION_SIGNATURES = 'signatures';

    protected bool $linkingClient = false;

    protected $fillable = [
        'intake_form_id',
        'form_version_id',
        'answers',
        'signature_path',
        'signer_name',
        'signer_relationship',
        'consented_at',
        'submitted_at',
        'metadata',
    ];

    /**
     * @return array{answers: 'array', consent_snapshot: 'array', consented_at: 'datetime', submitted_at: 'datetime', metadata: 'array'}
     */
    protected function casts(): array
    {
        return [
            'answers' => 'array',
            'consent_snapshot' => 'array',
            'consented_at' => 'datetime',
            'submitted_at' => 'datetime',
            'metadata' => 'array',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (self $submission): void {
            if ($submission->client_id !== null || $submission->form_version_id === null) {
                throw new LogicException('Create submissions with a published form version and link clients separately.');
            }

            $version = IntakeFormVersion::query()
                ->where('intake_form_id', $submission->intake_form_id)
                ->findOrFail($submission->form_version_id);

            if (! $version->intakeForm()->firstOrFail()->isAcceptingSubmissions()) {
                throw new LogicException('This intake form is closed or expired.');
            }

            $consent = $version->consent_config ?? [];

            if (($consent['required'] ?? false) && $submission->consented_at === null) {
                throw new LogicException('Consent is required for this form.');
            }

            if (($consent['signature_required'] ?? false) && blank($submission->signature_path)) {
                throw new LogicException('A signature is required for this form.');
            }

            if (filled($submission->signature_path) && (
                $submission->consented_at === null || blank($submission->signer_name) || blank($submission->signer_relationship)
            )) {
                throw new LogicException('A signature requires consent and the signer identity and relationship.');
            }

            $submission->consent_snapshot = $version->consent_config;
            $submission->submitted_at ??= now();
        });

        static::updating(function (self $submission): void {
            $changes = array_diff(array_keys($submission->getDirty()), ['client_id', 'updated_at']);

            if ($changes !== [] || ($submission->isDirty('client_id') && ! $submission->linkingClient)) {
                throw new LogicException('Submitted responses cannot be edited. Use linkClient() to change a client link.');
            }
        });

        static::deleting(function (): void {
            throw new LogicException('Submitted responses cannot be deleted.');
        });
    }

    public function linkClient(Client $client, User $actor): void
    {
        if (! $client->exists || ! $actor->exists) {
            throw new LogicException('A saved client and staff user are required.');
        }

        DB::transaction(function () use ($client, $actor): void {
            $submission = static::query()->lockForUpdate()->whereKey($this->getKey())->firstOrFail();
            $target = Client::query()->lockForUpdate()->whereKey($client->getKey())->firstOrFail();

            if ($submission->client_id === $target->id) {
                return;
            }

            if ($submission->organization_id !== $target->organization_id || $target->isArchived()) {
                throw new LogicException('Restore the client and use a client from the same organization.');
            }

            $previousClientId = $submission->client_id;
            $submission->linkingClient = true;

            try {
                $submission->forceFill(['client_id' => $target->id])->save();
            } finally {
                $submission->linkingClient = false;
            }

            $submission->linkChanges()->create([
                'previous_client_id' => $previousClientId,
                'client_id' => $target->id,
                'changed_by' => $actor->id,
                'changed_by_name' => $actor->name,
                'changed_at' => now(),
            ]);
        });

        $this->refresh();
    }

    public function registerMediaCollections(): void
    {
        $this->addMediaCollection(self::MEDIA_COLLECTION_SIGNATURES)
            ->singleFile()
            ->useDisk((string) config('folix.signatures_disk', 'local'))
            ->acceptsMimeTypes(['image/png']);
    }

    /**
     * @return BelongsTo<IntakeForm, $this>
     */
    public function intakeForm(): BelongsTo
    {
        return $this->belongsTo(IntakeForm::class);
    }

    /**
     * @return BelongsTo<IntakeFormVersion, $this>
     */
    public function formVersion(): BelongsTo
    {
        return $this->belongsTo(IntakeFormVersion::class, 'form_version_id');
    }

    /**
     * @return BelongsTo<Client, $this>
     */
    public function client(): BelongsTo
    {
        return $this->belongsTo(Client::class);
    }

    /**
     * @return HasMany<IntakeSubmissionLinkChange, $this>
     */
    public function linkChanges(): HasMany
    {
        return $this->hasMany(IntakeSubmissionLinkChange::class)->orderBy('changed_at')->orderBy('id');
    }
}
