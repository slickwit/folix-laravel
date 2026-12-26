<?php

namespace App\Http\Controllers;

use App\Enums\WorkspacePermission;
use App\Models\Organization;
use App\Models\User;
use App\Services\ImpersonationService;
use App\Services\LogoUploadService;
use App\Services\OrganizationOnboardingService;
use App\Support\AuditLog;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Inertia\Inertia;
use Inertia\Response;

class SetupController extends Controller
{
    public function index(Request $request, WorkspaceOrganization $workspace): Response|RedirectResponse
    {
        $organization = $workspace->requireModel();

        if ($organization->isOnboarded()) {
            return to_route('dashboard');
        }

        $actor = $request->user();
        $canManage = $actor instanceof User
            && $actor->hasWorkspacePermission(WorkspacePermission::OrganizationManage, $organization);

        $metadata = is_array($organization->metadata) ? $organization->metadata : [];
        $organization->loadMissing('media');
        $needsTrialStart = $organization->subscription_status === Organization::SUBSCRIPTION_PENDING_TRIAL
            || $organization->trial_started_at === null;

        return Inertia::render('setup/index', [
            'canManage' => $canManage,
            'needsTrialStart' => $needsTrialStart && $organization->subscription_status !== Organization::SUBSCRIPTION_ACTIVE,
            'mustChangePassword' => $actor instanceof User
                && (bool) $actor->must_change_password
                && ! app(ImpersonationService::class)->isImpersonating(),
            'organization' => [
                'id' => $organization->id,
                'name' => $organization->name,
                'slogan' => $organization->slogan ?? '',
                'contactEmail' => $organization->contact_email ?? '',
                'address' => $organization->resolvedAddress() ?? '',
                'acceptsThirdPartyPayers' => (bool) $organization->accepts_third_party_payers,
                'isVatRegistered' => (bool) $organization->is_vat_registered,
                'logoUrl' => $organization->logoUrl(),
                'logoThumbUrl' => $organization->logoThumbUrl(),
                'logoHeaderUrl' => $organization->logoHeaderUrl(),
                'timezone' => $organization->timezone ?: 'Asia/Manila',
                'phone' => is_string($metadata['phone'] ?? null) ? $metadata['phone'] : '',
                'presetKey' => WorkspaceOrganization::presetKeyFor($organization) ?? OrganizationOnboardingService::PRESET_DENTAL,
                'trialDurationDays' => $organization->trial_duration_days,
                'subscriptionStatus' => $organization->effectiveSubscriptionStatus(),
                'trialEndsAt' => $organization->trial_ends_at?->toIso8601String(),
            ],
            'presets' => OrganizationOnboardingService::availablePresets(),
            'timezones' => [
                'Asia/Manila',
                'Asia/Singapore',
                'Asia/Tokyo',
                'Asia/Hong_Kong',
                'UTC',
            ],
        ]);
    }

    public function startTrial(Request $request, WorkspaceOrganization $workspace): RedirectResponse
    {
        $organization = $workspace->requireModel();

        $actor = $request->user();
        abort_unless(
            $actor instanceof User && $actor->hasWorkspacePermission(WorkspacePermission::OrganizationManage, $organization),
            403,
        );

        if ($organization->trial_started_at !== null || $organization->subscription_status === Organization::SUBSCRIPTION_ACTIVE) {
            return back();
        }

        $trialDays = max(1, (int) ($organization->trial_duration_days ?: 30));
        $startedAt = now();
        $endsAt = $startedAt->copy()->addDays($trialDays);

        $organization->forceFill([
            'subscription_status' => Organization::SUBSCRIPTION_TRIALING,
            'trial_started_at' => $startedAt,
            'trial_ends_at' => $endsAt,
        ])->save();

        AuditLog::record(
            'organization',
            'trial_started',
            "Started {$trialDays}-day free trial for {$organization->name}.",
            $organization,
            [
                'trial_duration_days' => $trialDays,
                'trial_ends_at' => $endsAt->toIso8601String(),
            ],
            causer: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Your {$trialDays}-day free trial has started!",
        ]);

        return back();
    }

    public function store(
        Request $request,
        WorkspaceOrganization $workspace,
        OrganizationOnboardingService $onboarding,
        LogoUploadService $logoUploads,
    ): RedirectResponse {
        $organization = $workspace->requireModel();

        if ($organization->isOnboarded()) {
            return to_route('dashboard');
        }

        $actor = $request->user();
        abort_unless(
            $actor instanceof User && $actor->hasWorkspacePermission(WorkspacePermission::OrganizationManage, $organization),
            403,
        );

        $rules = [
            'preset' => ['required', 'string', Rule::in(OrganizationOnboardingService::PRESET_KEYS)],
            'name' => ['required', 'string', 'max:255'],
            'slogan' => ['nullable', 'string', 'max:160'],
            'contact_email' => ['nullable', 'email', 'max:160'],
            'address' => ['nullable', 'string', 'max:255'],
            'timezone' => ['required', 'string', 'timezone'],
            'phone' => ['nullable', 'string', 'max:40'],
            'accepts_third_party_payers' => ['nullable', 'boolean'],
            'is_vat_registered' => ['nullable', 'boolean'],
            'logo' => $logoUploads->validationRules(Organization::MAX_LOGO_KB, Organization::MAX_SVG_LOGO_KB),
            'remove_logo' => ['nullable', 'boolean'],
            'seed_catalog' => ['required', 'boolean'],
            'create_intake_form' => ['required', 'boolean'],
        ];

        $mustChangePassword = $actor->must_change_password
            && ! app(ImpersonationService::class)->isImpersonating();

        if ($mustChangePassword) {
            $passwordRule = Password::min(12)
                ->mixedCase()
                ->letters()
                ->numbers()
                ->symbols();

            if (app()->isProduction()) {
                $passwordRule->uncompromised();
            }

            $rules['new_password'] = ['required', 'string', 'confirmed', $passwordRule];
        }

        $validated = $request->validate($rules);

        if ($mustChangePassword) {
            $actor->forceFill([
                'password' => Hash::make((string) $validated['new_password']),
                'must_change_password' => false,
            ])->save();
        }

        $rawSlogan = $validated['slogan'] ?? null;
        $organization->forceFill([
            'slogan' => is_string($rawSlogan) && trim($rawSlogan) !== '' ? trim($rawSlogan) : null,
        ])->save();

        $logoFile = $request->file('logo');
        if ($logoFile instanceof UploadedFile) {
            $logoUploads->attachLogo(
                $organization,
                $logoFile,
                Organization::MEDIA_COLLECTION_LOGO,
                (string) config('folix.logos_disk', 'public'),
            );
        } elseif ($request->boolean('remove_logo')) {
            $organization->clearMediaCollection(Organization::MEDIA_COLLECTION_LOGO);
        }

        $onboarding->complete($organization, [
            'preset' => (string) $validated['preset'],
            'name' => (string) $validated['name'],
            'timezone' => (string) $validated['timezone'],
            'phone' => isset($validated['phone']) ? (string) $validated['phone'] : null,
            'contact_email' => isset($validated['contact_email']) ? (string) $validated['contact_email'] : null,
            'address' => isset($validated['address']) ? (string) $validated['address'] : null,
            'accepts_third_party_payers' => array_key_exists('accepts_third_party_payers', $validated)
                ? (bool) $validated['accepts_third_party_payers']
                : ((string) $validated['preset'] === OrganizationOnboardingService::PRESET_DENTAL),
            'is_vat_registered' => array_key_exists('is_vat_registered', $validated)
                ? (bool) $validated['is_vat_registered']
                : false,
            'seed_catalog' => (bool) $validated['seed_catalog'],
            'create_intake_form' => (bool) $validated['create_intake_form'],
        ], $actor);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Your workspace is ready! Welcome to Folix.',
        ]);

        return to_route('dashboard');
    }
}
