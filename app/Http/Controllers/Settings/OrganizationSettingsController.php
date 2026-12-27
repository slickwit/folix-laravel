<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Http\Requests\Settings\UpdateOrganizationRequest;
use App\Models\Organization;
use App\Services\LogoUploadService;
use App\Services\ModuleAccessService;
use App\Support\AuditLog;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\UploadedFile;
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
                'contactEmail' => $organization->contact_email,
                'address' => $organization->resolvedAddress(),
                'logoUrl' => $organization->logoUrl(),
                'logoThumbUrl' => $organization->logoThumbUrl(),
                'logoHeaderUrl' => $organization->logoHeaderUrl(),
                'slug' => $organization->slug,
                'timezone' => $organization->timezone,
                'defaultCurrency' => $organization->default_currency ?? 'PHP',
                'acceptsThirdPartyPayers' => (bool) $organization->accepts_third_party_payers,
                'isVatRegistered' => (bool) $organization->is_vat_registered,
                'displaySettings' => $organization->resolvedDisplaySettings(),
                'presetKey' => $presetKey,
                'presetLabel' => $presetLabel,
                'labels' => WorkspaceOrganization::labelsFor($organization),
            ],
            'timezones' => $this->timezoneOptions($organization->timezone),
        ]);
    }

    public function update(
        UpdateOrganizationRequest $request,
        WorkspaceOrganization $workspace,
        LogoUploadService $logoUploads,
    ): RedirectResponse {
        $organization = $workspace->requireModel();

        $before = [
            'name' => $organization->name,
            'slogan' => $organization->slogan,
            'contact_email' => $organization->contact_email,
            'address' => $organization->resolvedAddress(),
            'timezone' => $organization->timezone,
            'accepts_third_party_payers' => (bool) $organization->accepts_third_party_payers,
            'is_vat_registered' => (bool) $organization->is_vat_registered,
            'display_settings' => $organization->resolvedDisplaySettings(),
        ];

        $rawSlogan = $request->validated('slogan');
        $slogan = is_string($rawSlogan) && trim($rawSlogan) !== ''
            ? trim($rawSlogan)
            : null;

        $rawContactEmail = $request->validated('contact_email');
        $contactEmail = is_string($rawContactEmail) && trim($rawContactEmail) !== ''
            ? trim($rawContactEmail)
            : null;

        $rawAddress = $request->validated('address');
        $address = is_string($rawAddress) && trim($rawAddress) !== ''
            ? trim($rawAddress)
            : null;

        $acceptsThirdPartyPayers = $request->has('accepts_third_party_payers')
            ? $request->boolean('accepts_third_party_payers')
            : (bool) $organization->accepts_third_party_payers;

        $isVatRegistered = $request->has('is_vat_registered')
            ? $request->boolean('is_vat_registered')
            : (bool) $organization->is_vat_registered;

        $currentDisplaySettings = $organization->resolvedDisplaySettings();
        $incomingDisplaySettings = $request->validated('display_settings');
        $nextDisplaySettings = $currentDisplaySettings;

        if (is_array($incomingDisplaySettings)) {
            foreach (array_keys(Organization::DEFAULT_DISPLAY_SETTINGS) as $key) {
                if (array_key_exists($key, $incomingDisplaySettings)) {
                    $nextDisplaySettings[$key] = (bool) filter_var(
                        $incomingDisplaySettings[$key],
                        FILTER_VALIDATE_BOOLEAN,
                    );
                }
            }
        }

        $metadata = is_array($organization->metadata) ? $organization->metadata : [];
        if ($address !== null) {
            $metadata['address'] = $address;
        } else {
            unset($metadata['address']);
        }

        $organization->update([
            'name' => trim((string) $request->validated('name')),
            'slogan' => $slogan,
            'contact_email' => $contactEmail,
            'address' => $address,
            'timezone' => (string) $request->validated('timezone'),
            'accepts_third_party_payers' => $acceptsThirdPartyPayers,
            'is_vat_registered' => $isVatRegistered,
            'display_settings' => $nextDisplaySettings,
            'metadata' => $metadata,
        ]);

        app(ModuleAccessService::class)->syncThirdPartyPayerModule($organization, $acceptsThirdPartyPayers);

        $logoUpdated = false;
        $logoFile = $request->file('logo');
        if ($logoFile instanceof UploadedFile) {
            $logoUploads->attachLogo(
                $organization,
                $logoFile,
                Organization::MEDIA_COLLECTION_LOGO,
                (string) config('folix.logos_disk', 'public'),
            );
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
                    'contact_email' => $organization->contact_email,
                    'address' => $organization->resolvedAddress(),
                    'timezone' => $organization->timezone,
                    'accepts_third_party_payers' => (bool) $organization->accepts_third_party_payers,
                    'is_vat_registered' => (bool) $organization->is_vat_registered,
                    'display_settings' => $nextDisplaySettings,
                ],
                'has_logo' => $organization->logoUrl() !== null,
                'logo_updated' => $logoUpdated,
                'slogan_updated' => $before['slogan'] !== $organization->slogan,
                'display_settings_updated' => $before['display_settings'] !== $nextDisplaySettings,
                'accepts_third_party_payers' => (bool) $organization->accepts_third_party_payers,
                'is_vat_registered' => (bool) $organization->is_vat_registered,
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
