<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\ModuleAccessService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class ModuleSettingsController extends Controller
{
    public function index(
        WorkspaceOrganization $workspace,
        ModuleAccessService $moduleAccess,
    ): Response {
        $organization = $workspace->requireModel();
        Gate::authorize('manageSettings', $organization);

        return Inertia::render('settings/modules', [
            'modules' => $moduleAccess->catalogFor($organization),
            'supportEmail' => (string) config('folix.support_email', 'support@folix.app'),
            'organizationName' => $organization->name,
            'organizationSlug' => $organization->slug,
        ]);
    }

    public function update(
        Request $request,
        string $module,
        WorkspaceOrganization $workspace,
        ModuleAccessService $moduleAccess,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        Gate::authorize('manageSettings', $organization);

        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'enabled' => ['required', 'boolean'],
        ]);

        $enabled = (bool) $validated['enabled'];
        $moduleAccess->toggleForOrganization($organization, $module, $enabled, $actor);

        $definition = $moduleAccess->definitions()[$module] ?? null;
        $label = $definition['name'] ?? $module;

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => ($enabled ? 'Enabled ' : 'Disabled ')."{$label}.",
        ]);

        return back();
    }
}
