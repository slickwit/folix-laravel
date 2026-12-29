<?php

namespace App\Models;

use Database\Factories\OrganizationFactory;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Spatie\Image\Enums\Fit;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class Organization extends Model implements HasMedia
{
    /** @use HasFactory<OrganizationFactory> */
    use HasFactory, HasUlids, InteractsWithMedia;

    public const MEDIA_COLLECTION_LOGO = 'logo';

    public const MEDIA_CONVERSION_LOGO_THUMB = 'thumb';

    public const MEDIA_CONVERSION_LOGO_HEADER = 'header';

    /**
     * @var list<string>
     */
    public const SVG_MIMES = [
        'image/svg+xml',
        'image/svg',
    ];

    /**
     * @var list<string>
     */
    public const ALLOWED_LOGO_MIMES = [
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/svg+xml',
        'image/svg',
    ];

    public const MAX_LOGO_KB = 2048;

    public const MAX_SVG_LOGO_KB = 512;

    /**
     * @var array{show_slogan_on_intake: bool, show_slogan_on_qr: bool, show_slogan_on_prints: bool, show_slogan_in_sidebar: bool}
     */
    public const DEFAULT_DISPLAY_SETTINGS = [
        'show_slogan_on_intake' => true,
        'show_slogan_on_qr' => true,
        'show_slogan_on_prints' => true,
        'show_slogan_in_sidebar' => false,
    ];

    public const PLAN_FREE_TRIAL = 'free_trial';

    public const PLAN_STANDARD = 'standard';

    public const PLAN_PILOT = 'pilot';

    /**
     * @var list<string>
     */
    public const PLAN_TIERS = [
        self::PLAN_FREE_TRIAL,
        self::PLAN_STANDARD,
        self::PLAN_PILOT,
    ];

    public const SUBSCRIPTION_PENDING_TRIAL = 'pending_trial';

    public const SUBSCRIPTION_TRIALING = 'trialing';

    public const SUBSCRIPTION_ACTIVE = 'active';

    public const SUBSCRIPTION_EXPIRED = 'expired';

    public const SUBSCRIPTION_SUSPENDED = 'suspended';

    /**
     * @var list<string>
     */
    public const SUBSCRIPTION_STATUSES = [
        self::SUBSCRIPTION_PENDING_TRIAL,
        self::SUBSCRIPTION_TRIALING,
        self::SUBSCRIPTION_ACTIVE,
        self::SUBSCRIPTION_EXPIRED,
        self::SUBSCRIPTION_SUSPENDED,
    ];

    protected $fillable = [
        'name',
        'slogan',
        'contact_email',
        'address',
        'slug',
        'timezone',
        'default_currency',
        'accepts_third_party_payers',
        'is_vat_registered',
        'display_settings',
        'enabled_modules',
        'entitled_modules',
        'onboarding_completed_at',
        'plan_tier',
        'subscription_status',
        'trial_duration_days',
        'trial_started_at',
        'trial_ends_at',
        'subscription_ends_at',
        'metadata',
    ];

    /**
     * @return array{accepts_third_party_payers: 'boolean', is_vat_registered: 'boolean', display_settings: 'array', enabled_modules: 'array', entitled_modules: 'array', metadata: 'array', onboarding_completed_at: 'datetime', trial_duration_days: 'integer', trial_started_at: 'datetime', trial_ends_at: 'datetime', subscription_ends_at: 'datetime'}
     */
    protected function casts(): array
    {
        return [
            'accepts_third_party_payers' => 'boolean',
            'is_vat_registered' => 'boolean',
            'display_settings' => 'array',
            'enabled_modules' => 'array',
            'entitled_modules' => 'array',
            'metadata' => 'array',
            'onboarding_completed_at' => 'datetime',
            'trial_duration_days' => 'integer',
            'trial_started_at' => 'datetime',
            'trial_ends_at' => 'datetime',
            'subscription_ends_at' => 'datetime',
        ];
    }

    /**
     * @return array{show_slogan_on_intake: bool, show_slogan_on_qr: bool, show_slogan_on_prints: bool, show_slogan_in_sidebar: bool}
     */
    public function resolvedDisplaySettings(): array
    {
        $raw = is_array($this->display_settings) ? $this->display_settings : [];

        return [
            'show_slogan_on_intake' => array_key_exists('show_slogan_on_intake', $raw)
                ? (bool) $raw['show_slogan_on_intake']
                : self::DEFAULT_DISPLAY_SETTINGS['show_slogan_on_intake'],
            'show_slogan_on_qr' => array_key_exists('show_slogan_on_qr', $raw)
                ? (bool) $raw['show_slogan_on_qr']
                : self::DEFAULT_DISPLAY_SETTINGS['show_slogan_on_qr'],
            'show_slogan_on_prints' => array_key_exists('show_slogan_on_prints', $raw)
                ? (bool) $raw['show_slogan_on_prints']
                : self::DEFAULT_DISPLAY_SETTINGS['show_slogan_on_prints'],
            'show_slogan_in_sidebar' => array_key_exists('show_slogan_in_sidebar', $raw)
                ? (bool) $raw['show_slogan_in_sidebar']
                : self::DEFAULT_DISPLAY_SETTINGS['show_slogan_in_sidebar'],
        ];
    }

    public function resolvedAddress(): ?string
    {
        if (is_string($this->address) && trim($this->address) !== '') {
            return trim($this->address);
        }

        $metadata = is_array($this->metadata) ? $this->metadata : [];

        return is_string($metadata['address'] ?? null) && trim($metadata['address']) !== ''
            ? trim($metadata['address'])
            : null;
    }

    public function resolvedPhone(): ?string
    {
        $metadata = is_array($this->metadata) ? $this->metadata : [];

        return is_string($metadata['phone'] ?? null) && trim($metadata['phone']) !== ''
            ? trim($metadata['phone'])
            : null;
    }

    public function registerMediaCollections(): void
    {
        $this->addMediaCollection(self::MEDIA_COLLECTION_LOGO)
            ->singleFile()
            ->useDisk((string) config('folix.logos_disk', 'public'))
            ->acceptsMimeTypes(self::ALLOWED_LOGO_MIMES);
    }

    public function registerMediaConversions(?Media $media = null): void
    {
        if ($media !== null && in_array($media->mime_type, self::SVG_MIMES, true)) {
            return;
        }

        $usePngFallback = $media?->mime_type === 'image/webp' && ! self::supportsWebpConversion();

        $thumb = $this->addMediaConversion(self::MEDIA_CONVERSION_LOGO_THUMB)
            ->performOnCollections(self::MEDIA_COLLECTION_LOGO)
            ->nonQueued();
        $thumb->fit(Fit::Max, 128, 128);

        $header = $this->addMediaConversion(self::MEDIA_CONVERSION_LOGO_HEADER)
            ->performOnCollections(self::MEDIA_COLLECTION_LOGO)
            ->nonQueued();
        $header->fit(Fit::Max, 600, 300);

        if ($usePngFallback) {
            $thumb->format('png');
            $header->format('png');
        } else {
            $thumb->keepOriginalImageFormat();
            $header->keepOriginalImageFormat();
        }
    }

    public function logoUrl(): ?string
    {
        $media = $this->getFirstMedia(self::MEDIA_COLLECTION_LOGO);

        if ($media === null) {
            return null;
        }

        if (in_array($media->mime_type, self::SVG_MIMES, true) && $media->uuid !== '') {
            return route('branding.logo.show', ['uuid' => $media->uuid]);
        }

        return $media->getUrl();
    }

    public function logoThumbUrl(): ?string
    {
        return $this->logoConversionUrl(self::MEDIA_CONVERSION_LOGO_THUMB);
    }

    public function logoHeaderUrl(): ?string
    {
        return $this->logoConversionUrl(self::MEDIA_CONVERSION_LOGO_HEADER);
    }

    private function logoConversionUrl(string $conversion): ?string
    {
        $media = $this->getFirstMedia(self::MEDIA_COLLECTION_LOGO);

        if ($media === null) {
            return null;
        }

        if (in_array($media->mime_type, self::SVG_MIMES, true)) {
            return $this->logoUrl();
        }

        if ($media->hasGeneratedConversion($conversion)) {
            return $media->getUrl($conversion);
        }

        return $media->getUrl();
    }

    private static function supportsWebpConversion(): bool
    {
        if (extension_loaded('imagick') && class_exists(\Imagick::class)) {
            try {
                return in_array('WEBP', \Imagick::queryFormats('WEBP'), true);
            } catch (\Throwable) {
                // Fall through to GD check.
            }
        }

        if (extension_loaded('gd') && function_exists('gd_info')) {
            $info = gd_info();

            return (bool) ($info['WebP Support'] ?? false);
        }

        return false;
    }

    public function isOnboarded(): bool
    {
        return $this->onboarding_completed_at !== null;
    }

    public function isTrialExpired(): bool
    {
        return $this->subscription_status === self::SUBSCRIPTION_TRIALING
            && $this->trial_ends_at !== null
            && ! $this->trial_ends_at->isFuture();
    }

    public function hasActiveAccess(): bool
    {
        if ($this->subscription_status === self::SUBSCRIPTION_ACTIVE) {
            return $this->subscription_ends_at === null || $this->subscription_ends_at->isFuture();
        }

        if ($this->subscription_status === self::SUBSCRIPTION_TRIALING) {
            return $this->trial_ends_at !== null && $this->trial_ends_at->isFuture();
        }

        return false;
    }

    public function effectiveSubscriptionStatus(): string
    {
        if ($this->isTrialExpired()) {
            return self::SUBSCRIPTION_EXPIRED;
        }

        if ($this->subscription_status === self::SUBSCRIPTION_ACTIVE
            && $this->subscription_ends_at !== null
            && ! $this->subscription_ends_at->isFuture()) {
            return self::SUBSCRIPTION_EXPIRED;
        }

        return $this->subscription_status ?: self::SUBSCRIPTION_PENDING_TRIAL;
    }

    public function trialDaysRemaining(): ?int
    {
        if ($this->subscription_status !== self::SUBSCRIPTION_TRIALING || $this->trial_ends_at === null) {
            return null;
        }

        if (! $this->trial_ends_at->isFuture()) {
            return 0;
        }

        return (int) max(0, ceil(now()->diffInSeconds($this->trial_ends_at, false) / 86400));
    }

    /**
     * @return BelongsToMany<User, $this>
     */
    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class)
            ->withPivot('role')
            ->withTimestamps();
    }

    /**
     * @return HasMany<Client, $this>
     */
    public function clients(): HasMany
    {
        return $this->hasMany(Client::class);
    }

    /**
     * @return HasMany<IntakeForm, $this>
     */
    public function intakeForms(): HasMany
    {
        return $this->hasMany(IntakeForm::class);
    }

    /**
     * @return HasMany<IntakeSubmission, $this>
     */
    public function intakeSubmissions(): HasMany
    {
        return $this->hasMany(IntakeSubmission::class);
    }

    /**
     * @return HasMany<ServiceRecord, $this>
     */
    public function serviceRecords(): HasMany
    {
        return $this->hasMany(ServiceRecord::class);
    }

    /**
     * @return HasMany<Payment, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    /**
     * @return HasMany<OrganizationInvitation, $this>
     */
    public function invitations(): HasMany
    {
        return $this->hasMany(OrganizationInvitation::class);
    }

    /**
     * @return HasOne<OnlineBookingSetting, $this>
     */
    public function onlineBookingSetting(): HasOne
    {
        return $this->hasOne(OnlineBookingSetting::class);
    }

    /**
     * @return HasMany<OnlineBookingRequest, $this>
     */
    public function onlineBookingRequests(): HasMany
    {
        return $this->hasMany(OnlineBookingRequest::class);
    }
}
