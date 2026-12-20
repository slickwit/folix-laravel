<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Inertia\Inertia;

class ClientArchiveController extends Controller
{
    public function store(WorkspaceOrganization $workspace, Client $client): RedirectResponse
    {
        $labels = WorkspaceOrganization::labelsFor($workspace->requireModel());

        $client->archive();

        Inertia::flash('toast', [
            'type' => 'info',
            'message' => "{$labels['client']} archived.",
        ]);

        return back();
    }

    public function destroy(WorkspaceOrganization $workspace, Client $client): RedirectResponse
    {
        $labels = WorkspaceOrganization::labelsFor($workspace->requireModel());

        $client->restoreFromArchive();

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$labels['client']} restored.",
        ]);

        return back();
    }
}
