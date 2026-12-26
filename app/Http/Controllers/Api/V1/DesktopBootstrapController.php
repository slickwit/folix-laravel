<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\DesktopBootstrapRequest;
use App\Services\DesktopBootstrapService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\JsonResponse;

class DesktopBootstrapController extends Controller
{
    public function __invoke(
        DesktopBootstrapRequest $request,
        WorkspaceOrganization $workspace,
        DesktopBootstrapService $bootstrapService,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        $payload = $bootstrapService->build($organization, $request->parsedSince());

        return response()->json($payload);
    }
}
