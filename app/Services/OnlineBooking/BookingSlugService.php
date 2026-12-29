<?php

namespace App\Services\OnlineBooking;

use App\Models\OnlineBookingSetting;
use App\Models\Organization;
use Illuminate\Support\Str;

final class BookingSlugService
{
    public const SLUG_REGEX = '/^[a-z0-9]+(?:-[a-z0-9]+)*$/';

    /**
     * @var list<string>
     */
    public const RESERVED_SLUGS = [
        'admin',
        'super-admin',
        'login',
        'logout',
        'register',
        'signup',
        'password',
        'verify',
        'dashboard',
        'settings',
        'appointments',
        'clients',
        'services',
        'inventory',
        'qr',
        'intake',
        'book',
        'booking',
        'bookings',
        'api',
        'webhooks',
        'health',
        'up',
        'privacy',
        'terms',
        'support',
        'help',
        'folix',
        'folix-desk',
        'app',
        'www',
        'mail',
        'assets',
        'storage',
        'build',
        'robots',
        'sitemap',
        'workspace',
        'setup',
    ];

    public function normalize(string $slug): string
    {
        return strtolower(trim($slug));
    }

    public function isValidFormat(string $slug): bool
    {
        $normalized = $this->normalize($slug);
        $length = strlen($normalized);

        return $length >= 3
            && $length <= 50
            && preg_match(self::SLUG_REGEX, $normalized) === 1;
    }

    public function isReserved(string $slug): bool
    {
        return in_array($this->normalize($slug), self::RESERVED_SLUGS, true);
    }

    public function isAvailable(string $slug, ?string $ignoreOrganizationId = null): bool
    {
        $normalized = $this->normalize($slug);

        if (! $this->isValidFormat($normalized) || $this->isReserved($normalized)) {
            return false;
        }

        $query = OnlineBookingSetting::query()->where('slug', $normalized);

        if ($ignoreOrganizationId !== null) {
            $query->where('organization_id', '!=', $ignoreOrganizationId);
        }

        return ! $query->exists();
    }

    /**
     * @return array{available: bool, slug: string, reason: string|null}
     */
    public function check(string $slug, ?string $ignoreOrganizationId = null): array
    {
        $normalized = $this->normalize($slug);

        if (! $this->isValidFormat($normalized)) {
            return [
                'available' => false,
                'slug' => $normalized,
                'reason' => 'Use 3–50 lowercase letters, numbers, or single hyphens.',
            ];
        }

        if ($this->isReserved($normalized)) {
            return [
                'available' => false,
                'slug' => $normalized,
                'reason' => 'This link name is reserved. Please pick another.',
            ];
        }

        $available = $this->isAvailable($normalized, $ignoreOrganizationId);

        return [
            'available' => $available,
            'slug' => $normalized,
            'reason' => $available ? null : 'This booking link is already taken.',
        ];
    }

    public function generateUniqueForOrganization(Organization $organization): string
    {
        $candidate = Str::slug($organization->slug ?: $organization->name);

        if ($candidate === '') {
            $candidate = 'business';
        }

        if (strlen($candidate) < 3) {
            $candidate = "book-{$candidate}";
        }

        $candidate = substr($candidate, 0, 44);
        $candidate = trim($candidate, '-');

        if ($this->isReserved($candidate)) {
            $candidate = substr("{$candidate}-book", 0, 44);
        }

        if ($this->isAvailable($candidate, $organization->id)) {
            return $candidate;
        }

        $suffix = 2;
        while ($suffix < 1000) {
            $withSuffix = substr($candidate, 0, max(3, 50 - strlen((string) $suffix) - 1))."-{$suffix}";
            if ($this->isAvailable($withSuffix, $organization->id)) {
                return $withSuffix;
            }
            $suffix++;
        }

        return 'book-'.strtolower(Str::random(8));
    }

    public function ensureSettingsForOrganization(Organization $organization): OnlineBookingSetting
    {
        $existing = OnlineBookingSetting::query()
            ->where('organization_id', $organization->id)
            ->first();

        if ($existing instanceof OnlineBookingSetting) {
            return $existing;
        }

        return OnlineBookingSetting::query()->create([
            'organization_id' => $organization->id,
            'is_enabled' => false,
            'slug' => $this->generateUniqueForOrganization($organization),
            'booking_mode' => OnlineBookingSetting::MODE_REQUEST,
            'headline' => 'Book your visit online',
            'welcome_message' => null,
            'accent_color' => OnlineBookingSetting::DEFAULT_ACCENT_COLOR,
            'weekly_hours' => OnlineBookingSetting::defaultWeeklyHours(),
            'blocked_dates' => [],
            'slot_interval_minutes' => 30,
            'default_duration_minutes' => 30,
            'buffer_minutes' => 0,
            'allow_overlapping_bookings' => false,
            'notify_missed_bookings' => true,
            'missed_grace_minutes' => 30,
            'max_concurrent_bookings' => 1,
            'min_lead_time_minutes' => 120,
            'max_advance_days' => 30,
            'show_prices' => true,
            'require_email' => false,
            'link_intake_form' => true,
            'notification_email' => $organization->contact_email,
        ]);
    }
}
