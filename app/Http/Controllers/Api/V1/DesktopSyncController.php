<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\DesktopSyncRequest;
use App\Models\User;
use App\Services\DesktopSyncService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

class DesktopSyncController extends Controller
{
    public function __invoke(
        DesktopSyncRequest $request,
        WorkspaceOrganization $workspace,
        DesktopSyncService $syncService,
    ): JsonResponse {
        $actor = $request->user();

        if (! $actor instanceof User) {
            return response()->json(['message' => 'Unauthenticated.'], Response::HTTP_UNAUTHORIZED);
        }

        $organization = $workspace->requireModel();
        $result = $syncService->processBatch(
            $organization,
            $actor,
            strtolower(trim((string) $request->validated('device_id'))),
            $request->operations(),
        );

        return response()->json($result);
    }
}
