<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Client;
use App\Services\ClientPrintService;
use App\Support\WorkspaceOrganization;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class ClientPrintController extends Controller
{
    public function profile(
        WorkspaceOrganization $workspace,
        Client $client,
        ClientPrintService $printService,
    ): Response {
        $organization = $workspace->requireModel();
        Gate::authorize('view', $client);

        return Inertia::render(
            'workspace/clients/print-profile',
            $printService->buildProfilePayload($organization, $client),
        );
    }

    public function payments(
        WorkspaceOrganization $workspace,
        Client $client,
        ClientPrintService $printService,
    ): Response {
        $organization = $workspace->requireModel();
        Gate::authorize('view', $client);

        return Inertia::render(
            'workspace/clients/print-payments',
            $printService->buildPaymentsPayload($organization, $client),
        );
    }
}
