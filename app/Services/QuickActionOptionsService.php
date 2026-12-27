<?php

namespace App\Services;

use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;

/**
 * Provides lazy-loaded tenant-scoped form options for in-place Log Service and Collect Payment dialogs.
 */
final class QuickActionOptionsService
{
    /**
     * @return array<string, mixed>
     */
    public function formOptions(Organization $organization, User $actor): array
    {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $nowLocal = CarbonImmutable::now($timezone);

        $providers = $organization->users()
            ->orderBy('name')
            ->get(['users.id', 'users.name'])
            ->map(static fn (User $member): array => [
                'id' => (string) $member->id,
                'name' => $member->name,
            ])
            ->values()
            ->all();

        $catalogServices = ServiceCatalogItem::query()
            ->active()
            ->orderBy('name')
            ->orderBy('id')
            ->get()
            ->map(static fn (ServiceCatalogItem $item): array => [
                'id' => $item->id,
                'name' => $item->name,
                'category' => $item->category,
                'default_price_minor' => $item->default_price_minor,
                'default_duration_minutes' => $item->default_duration_minutes,
                'default_summary' => $item->default_summary,
                'default_detailed_notes' => $item->default_detailed_notes,
                'default_follow_up_days' => $item->default_follow_up_days,
                'default_follow_up_note' => $item->default_follow_up_note,
            ])
            ->values()
            ->all();

        return [
            'providers' => $providers,
            'catalog_services' => $catalogServices,
            'currency' => $organization->default_currency ?? 'PHP',
            'is_vat_registered' => (bool) $organization->is_vat_registered,
            'accepts_third_party_payers' => (bool) $organization->accepts_third_party_payers,
            'payment_methods' => WorkspaceOrganization::paymentMethodsFor($organization),
            'default_occurred_at_local' => $nowLocal->format('Y-m-d\TH:i'),
            'default_paid_at_local' => $nowLocal->format('Y-m-d\TH:i'),
            'current_user_id' => (string) $actor->id,
        ];
    }
}
