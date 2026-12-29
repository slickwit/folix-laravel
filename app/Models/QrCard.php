<?php

namespace App\Models;

use App\Models\Concerns\BelongsToOrganization;
use Illuminate\Database\Eloquent\Concerns\HasUlids;
use Illuminate\Database\Eloquent\Model;
use Spatie\Image\Enums\Fit;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class QrCard extends Model implements HasMedia
{
    use BelongsToOrganization, HasUlids, InteractsWithMedia;

    public const MEDIA_COLLECTION_CARD_LOGO = 'card_logo';

    public const MEDIA_CONVERSION_CARD_LOGO_THUMB = 'thumb';

    public const MAX_LOGO_KB = 2048;

    public const MAX_SVG_LOGO_KB = 512;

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

    public const TYPE_INTAKE = 'intake';

    public const TYPE_BOOKING = 'booking';

    public const TYPE_PAYMENT = 'payment';

    public const TYPE_LINK = 'link';

    public const TYPE_WIFI = 'wifi';

    public const TYPE_CUSTOM = 'custom';

    /**
     * @var list<string>
     */
    public const TYPES = [
        self::TYPE_INTAKE,
        self::TYPE_BOOKING,
        self::TYPE_PAYMENT,
        self::TYPE_LINK,
        self::TYPE_WIFI,
        self::TYPE_CUSTOM,
    ];

    public const LOGO_TOP_CENTER = 'top_center';

    public const LOGO_TOP_LEFT = 'top_left';

    public const LOGO_CENTER_QR = 'center_qr';

    public const LOGO_BOTH = 'both';

    public const LOGO_HIDDEN = 'hidden';

    /**
     * @var list<string>
     */
    public const LOGO_POSITIONS = [
        self::LOGO_TOP_CENTER,
        self::LOGO_TOP_LEFT,
        self::LOGO_CENTER_QR,
        self::LOGO_BOTH,
        self::LOGO_HIDDEN,
    ];

    public const LOGO_SOURCE_ORGANIZATION = 'organization';

    public const LOGO_SOURCE_CUSTOM = 'custom';

    /**
     * @var list<string>
     */
    public const LOGO_SOURCES = [
        self::LOGO_SOURCE_ORGANIZATION,
        self::LOGO_SOURCE_CUSTOM,
    ];

    public const PRINT_SIZE_A6 = 'a6';

    public const PRINT_SIZE_A5 = 'a5';

    public const PRINT_SIZE_A4 = 'a4';

    /**
     * @var list<string>
     */
    public const PRINT_SIZES = [
        self::PRINT_SIZE_A6,
        self::PRINT_SIZE_A5,
        self::PRINT_SIZE_A4,
    ];

    /**
     * @var list<string>
     */
    public const WIFI_SECURITIES = [
        'WPA',
        'WEP',
        'nopass',
    ];

    protected $fillable = [
        'type',
        'title',
        'badge_label',
        'show_badge',
        'show_accent_bar',
        'subtitle',
        'footer_note',
        'payload',
        'wifi_ssid',
        'wifi_password',
        'wifi_security',
        'logo_position',
        'logo_source',
        'accent_color',
        'print_size',
        'show_org_name',
        'show_slogan',
        'show_phone',
        'is_default_intake',
        'sort_order',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'show_badge' => 'boolean',
            'show_accent_bar' => 'boolean',
            'show_org_name' => 'boolean',
            'show_slogan' => 'boolean',
            'show_phone' => 'boolean',
            'is_default_intake' => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    public function registerMediaCollections(): void
    {
        $disk = (string) config('folix.logos_disk', 'public');

        $this->addMediaCollection(self::MEDIA_COLLECTION_CARD_LOGO)
            ->useDisk($disk)
            ->singleFile()
            ->acceptsMimeTypes(self::ALLOWED_LOGO_MIMES);
    }

    public function registerMediaConversions(?Media $media = null): void
    {
        if ($media !== null && in_array($media->mime_type, self::SVG_MIMES, true)) {
            return;
        }

        $thumb = $this->addMediaConversion(self::MEDIA_CONVERSION_CARD_LOGO_THUMB)
            ->performOnCollections(self::MEDIA_COLLECTION_CARD_LOGO)
            ->nonQueued();
        $thumb->fit(Fit::Max, 256, 256);

        if ($media?->mime_type === 'image/webp' && ! self::supportsWebpConversion()) {
            $thumb->format('png');
        } else {
            $thumb->keepOriginalImageFormat();
        }
    }

    public function customLogoUrl(): ?string
    {
        if (! $this->relationLoaded('media')) {
            return null;
        }

        $media = $this->getFirstMedia(self::MEDIA_COLLECTION_CARD_LOGO);

        if ($media === null) {
            return null;
        }

        if (in_array($media->mime_type, self::SVG_MIMES, true) && $media->uuid !== '') {
            return route('branding.logo.show', ['uuid' => $media->uuid]);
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
}
