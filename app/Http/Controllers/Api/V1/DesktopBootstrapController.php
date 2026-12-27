<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\DesktopBootstrapRequest;
use App\Models\User;
use App\Services\DesktopBootstrapService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class DesktopBootstrapController extends Controller
{
    public function __invoke(
        DesktopBootstrapRequest $request,
        WorkspaceOrganization $workspace,
        DesktopBootstrapService $bootstrapService,
    ): JsonResponse {
        $actor = $request->user();

        if (! $actor instanceof User) {
            return response()->json(['message' => 'Unauthenticated.'], Response::HTTP_UNAUTHORIZED);
        }

        $organization = $workspace->requireModel();
        $payload = $bootstrapService->build($organization, $request->parsedSince(), $actor);

        return response()->json($payload);
    }
}
