<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Models\IntakeSubmission;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

class IntakeSubmissionClientLinkController extends Controller
{
    public function update(
        Request $request,
        WorkspaceOrganization $workspace,
        IntakeSubmission $intakeSubmission,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $labels = WorkspaceOrganization::labelsFor($organization);
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'client_id' => [
                'required',
                'string',
                'ulid',
                Rule::exists('clients', 'id')->where('organization_id', $organization->id),
            ],
        ], [
            'client_id.required' => "Select an active {$labels['client']} to link this response.",
        ]);

        $clientId = is_string($validated['client_id']) ? $validated['client_id'] : '';
        $client = Client::query()->whereKey($clientId)->firstOrFail();

        if ($client->isArchived()) {
            throw ValidationException::withMessages([
                'client_id' => "Restore this {$labels['client']} before linking an intake response.",
            ]);
        }

        $intakeSubmission->linkClient($client, $actor);

        AuditLog::record(
            'intake',
            'linked',
            "Linked intake submission to {$client->display_name}.",
            $intakeSubmission,
            [
                'client_id' => $client->id,
                'client_name' => $client->display_name,
            ],
            causer: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Linked response to {$client->display_name}.",
        ]);

        return back();
    }
}
