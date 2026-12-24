<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Http\Requests\Settings\UpdateOrganizationRequest;
use App\Models\Organization;
use App\Support\AuditLog;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class OrganizationSettingsController extends Controller
{
    /**
     * @var array<string, string>
     */
    private const COMMON_TIMEZONES = [
        'Asia/Manila' => 'Asia/Manila (GMT+8, Philippines)',
        'Asia/Singapore' => 'Asia/Singapore (GMT+8)',
        'Asia/Kuala_Lumpur' => 'Asia/Kuala Lumpur (GMT+8)',
        'Asia/Hong_Kong' => 'Asia/Hong Kong (GMT+8)',
        'Asia/Taipei' => 'Asia/Taipei (GMT+8)',
        'Asia/Tokyo' => 'Asia/Tokyo (GMT+9)',
        'Asia/Seoul' => 'Asia/Seoul (GMT+9)',
        'Asia/Bangkok' => 'Asia/Bangkok (GMT+7)',
        'Asia/Jakarta' => 'Asia/Jakarta (GMT+7)',
        'Asia/Dubai' => 'Asia/Dubai (GMT+4)',
        'Australia/Sydney' => 'Australia/Sydney (AEST/AEDT)',
        'Europe/London' => 'Europe/London (GMT/BST)',
        'America/New_York' => 'America/New York (EST/EDT)',
        'America/Los_Angeles' => 'America/Los Angeles (PST/PDT)',
        'UTC' => 'UTC',
    ];

    public function edit(WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('manageSettings', $organization);
        $organization->loadMissing('media');

        $presetKey = WorkspaceOrganization::presetKeyFor($organization);
        $presetLabel = $presetKey !== null
            ? ucwords(str_replace(['_', '-'], ' ', $presetKey))
            : 'Standard Core';

        return Inertia::render('settings/organization', [
            'organizationSettings' => [
                'id' => $organization->id,
                'name' => $organization->name,
                'slogan' => $organization->slogan,
                'logoUrl' => $organization->logoUrl(),
                'logoThumbUrl' => $organization->logoThumbUrl(),
                'logoHeaderUrl' => $organization->logoHeaderUrl(),
                'slug' => $organization->slug,
                'timezone' => $organization->timezone,
                'defaultCurrency' => $organization->default_currency ?? 'PHP',
                'presetKey' => $presetKey,
                'presetLabel' => $presetLabel,
                'labels' => WorkspaceOrganization::labelsFor($organization),
            ],
            'timezones' => $this->timezoneOptions($organization->timezone),
        ]);
    }

    public function update(UpdateOrganizationRequest $request, WorkspaceOrganization $workspace): RedirectResponse
    {
        $organization = $workspace->requireModel();

        $before = [
            'name' => $organization->name,
            'slogan' => $organization->slogan,
            'timezone' => $organization->timezone,
        ];

        $rawSlogan = $request->validated('slogan');
        $slogan = is_string($rawSlogan) && trim($rawSlogan) !== ''
            ? trim($rawSlogan)
            : null;

        $organization->update([
            'name' => trim((string) $request->validated('name')),
            'slogan' => $slogan,
            'timezone' => (string) $request->validated('timezone'),
        ]);

        $logoUpdated = false;
        if ($request->hasFile('logo')) {
            $organization
                ->addMediaFromRequest('logo')
                ->toMediaCollection(Organization::MEDIA_COLLECTION_LOGO, (string) config('folix.logos_disk', 'public'));
            $logoUpdated = true;
        } elseif ($request->boolean('remove_logo')) {
            $organization->clearMediaCollection(Organization::MEDIA_COLLECTION_LOGO);
            $logoUpdated = true;
        }

        $organization->load('media');

        AuditLog::record(
            'organization',
            'updated',
            'Updated organization settings.',
            $organization,
            [
                'before' => $before,
                'after' => [
                    'name' => $organization->name,
                    'slogan' => $organization->slogan,
                    'timezone' => $organization->timezone,
                ],
                'has_logo' => $organization->logoUrl() !== null,
                'logo_updated' => $logoUpdated,
                'slogan_updated' => $before['slogan'] !== $organization->slogan,
            ],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Organization settings updated.',
        ]);

        return to_route('organization.edit');
    }

    /**
     * @return list<array{value: string, label: string}>
     */
    private function timezoneOptions(string $currentTimezone): array
    {
        $options = self::COMMON_TIMEZONES;

        if (! array_key_exists($currentTimezone, $options)) {
            $options = [$currentTimezone => $currentTimezone, ...$options];
        }

        $result = [];

        foreach ($options as $value => $label) {
            $result[] = [
                'value' => $value,
                'label' => $label,
            ];
        }

        return $result;
    }
}
