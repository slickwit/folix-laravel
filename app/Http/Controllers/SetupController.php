<?php

namespace App\Http\Controllers;

use App\Enums\WorkspacePermission;
use App\Models\User;
use App\Services\OrganizationOnboardingService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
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

        return Inertia::render('setup/index', [
            'canManage' => $canManage,
            'organization' => [
                'id' => $organization->id,
                'name' => $organization->name,
                'timezone' => $organization->timezone ?: 'Asia/Manila',
                'phone' => is_string($metadata['phone'] ?? null) ? $metadata['phone'] : '',
                'presetKey' => WorkspaceOrganization::presetKeyFor($organization) ?? OrganizationOnboardingService::PRESET_DENTAL,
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

    public function store(
        Request $request,
        WorkspaceOrganization $workspace,
        OrganizationOnboardingService $onboarding,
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

        $validated = $request->validate([
            'preset' => ['required', 'string', Rule::in(OrganizationOnboardingService::PRESET_KEYS)],
            'name' => ['required', 'string', 'max:255'],
            'timezone' => ['required', 'string', 'timezone'],
            'phone' => ['nullable', 'string', 'max:40'],
            'seed_catalog' => ['required', 'boolean'],
            'create_intake_form' => ['required', 'boolean'],
        ]);

        $onboarding->complete($organization, [
            'preset' => (string) $validated['preset'],
            'name' => (string) $validated['name'],
            'timezone' => (string) $validated['timezone'],
            'phone' => isset($validated['phone']) ? (string) $validated['phone'] : null,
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
