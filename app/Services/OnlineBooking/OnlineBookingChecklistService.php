<?php

namespace App\Services\OnlineBooking;

use App\Enums\OrganizationRole;
use App\Models\OnlineBookingRequest;
use App\Models\OnlineBookingSetting;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;

final class OnlineBookingChecklistService
{
    /**
     * Compute org-scoped Go-Live setup checklist progress from real database rows.
     *
     * @return array{
     *     completedCount: int,
     *     totalRequiredCount: int,
     *     isReady: bool,
     *     bookableServicesCount: int,
     *     activeServicesCount: int,
     *     openDaysCount: int,
     *     hasReceivedBookings: bool,
     *     steps: list<array{
     *         key: string,
     *         label: string,
     *         detail: string,
     *         required: bool,
     *         completed: bool,
     *         tab: 'settings'|'share',
     *         sectionId: string|null
     *     }>
     * }
     */
    public function build(Organization $organization, OnlineBookingSetting $setting): array
    {
        $notificationEmail = trim((string) ($setting->notification_email ?? ''));
        $orgContactEmail = trim((string) ($organization->contact_email ?? ''));
        $hasOwnerEmail = $organization->users()
            ->wherePivot('role', OrganizationRole::Owner->value)
            ->whereNotNull('users.email')
            ->where('users.email', '!=', '')
            ->exists();
        $hasAlertEmail = $notificationEmail !== '' || $orgContactEmail !== '' || $hasOwnerEmail;
        $hasSlug = trim((string) $setting->slug) !== '';

        $weeklyHours = $setting->resolvedWeeklyHours();
        $openDaysCount = 0;
        foreach ($weeklyHours as $rule) {
            if (! empty($rule['enabled'])) {
                $openDaysCount++;
            }
        }

        $activeServicesCount = ServiceCatalogItem::query()
            ->where('is_active', true)
            ->count();

        $bookableServicesCount = ServiceCatalogItem::query()
            ->where('is_active', true)
            ->where('is_bookable_online', true)
            ->count();

        $hasReceivedBookings = OnlineBookingRequest::query()
            ->where('organization_id', $organization->id)
            ->exists();

        $steps = [
            [
                'key' => 'booking_link',
                'label' => 'Set your booking link & alert email',
                'detail' => $hasSlug && $hasAlertEmail
                    ? '/book/'.$setting->slug
                    : ($hasSlug ? 'Add a notification email' : 'Choose a booking slug'),
                'required' => true,
                'completed' => $hasSlug && $hasAlertEmail,
                'tab' => 'settings',
                'sectionId' => 'booking-step-link',
            ],
            [
                'key' => 'mode_reviewed',
                'label' => 'Choose booking mode',
                'detail' => $setting->booking_mode === OnlineBookingSetting::MODE_INSTANT
                    ? 'Instant Confirm active'
                    : 'Request to Book active',
                'required' => true,
                'completed' => in_array($setting->booking_mode, OnlineBookingSetting::BOOKING_MODES, true),
                'tab' => 'settings',
                'sectionId' => 'booking-step-mode',
            ],
            [
                'key' => 'hours_configured',
                'label' => 'Set open days, hours & window',
                'detail' => $openDaysCount > 0
                    ? $openDaysCount.' open '.($openDaysCount === 1 ? 'day' : 'days')
                    : 'No open days enabled',
                'required' => true,
                'completed' => $openDaysCount > 0,
                'tab' => 'settings',
                'sectionId' => 'booking-step-hours',
            ],
            [
                'key' => 'services_ready',
                'label' => 'Enable bookable services',
                'detail' => $bookableServicesCount > 0
                    ? $bookableServicesCount.' '.($bookableServicesCount === 1 ? 'service' : 'services').' bookable'
                    : 'No active services bookable online',
                'required' => true,
                'completed' => $bookableServicesCount > 0,
                'tab' => 'settings',
                'sectionId' => 'booking-step-services',
            ],
            [
                'key' => 'go_live',
                'label' => 'Toggle booking page Live',
                'detail' => $setting->is_enabled ? 'Booking page is Live' : 'Currently Paused',
                'required' => true,
                'completed' => (bool) $setting->is_enabled,
                'tab' => 'settings',
                'sectionId' => 'booking-step-link',
            ],
            [
                'key' => 'share_ready',
                'label' => 'Share your link & QR card',
                'detail' => $hasReceivedBookings
                    ? 'Receiving online bookings'
                    : 'Post link on Facebook/IG & print QR',
                'required' => false,
                'completed' => $hasReceivedBookings,
                'tab' => 'share',
                'sectionId' => null,
            ],
        ];

        $requiredSteps = array_filter($steps, static fn (array $step): bool => $step['required']);
        $totalRequiredCount = count($requiredSteps);
        $completedCount = count(array_filter($requiredSteps, static fn (array $step): bool => $step['completed']));

        return [
            'completedCount' => $completedCount,
            'totalRequiredCount' => $totalRequiredCount,
            'isReady' => $completedCount === $totalRequiredCount,
            'bookableServicesCount' => $bookableServicesCount,
            'activeServicesCount' => $activeServicesCount,
            'openDaysCount' => $openDaysCount,
            'hasReceivedBookings' => $hasReceivedBookings,
            'steps' => $steps,
        ];
    }
}
