<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\UpsertServiceRecordRequest;
use App\Models\Client;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Inertia\Inertia;

class ClientServiceRecordController extends Controller
{
    public function store(
        UpsertServiceRecordRequest $request,
        WorkspaceOrganization $workspace,
        Client $client,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $labels = WorkspaceOrganization::labelsFor($organization);
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $record = $client->serviceRecords()->create([
            ...$request->serviceRecordAttributes($organization),
            'recorded_by' => $actor->id,
        ]);

        AuditLog::record(
            'services',
            'created',
            "Logged service record: {$record->title}.",
            $record,
            ['client_id' => $client->id],
            causer: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$labels['serviceRecord']} logged.",
        ]);

        return to_route('workspace.clients.show', $client);
    }

    public function update(
        UpsertServiceRecordRequest $request,
        WorkspaceOrganization $workspace,
        Client $client,
        ServiceRecord $serviceRecord,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $labels = WorkspaceOrganization::labelsFor($organization);
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $serviceRecord->correct($request->serviceRecordAttributes($organization), $actor);

        AuditLog::record(
            'services',
            'revised',
            "Revised service record: {$serviceRecord->title}.",
            $serviceRecord,
            ['client_id' => $client->id],
            causer: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$labels['serviceRecord']} revised.",
        ]);

        return to_route('workspace.clients.show', $client);
    }
}
