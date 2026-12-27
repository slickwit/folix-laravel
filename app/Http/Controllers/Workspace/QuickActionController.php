<?php

namespace App\Http\Controllers\Workspace;

use App\Enums\WorkspacePermission;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\QuickActionOptionsService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class QuickActionController extends Controller
{
    public function formOptions(
        Request $request,
        WorkspaceOrganization $workspace,
        QuickActionOptionsService $options,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $allowed = $actor->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $organization)
            || $actor->hasWorkspacePermission(WorkspacePermission::PaymentsCreate, $organization);

        abort_unless($allowed, 403);

        return response()->json($options->formOptions($organization, $actor));
    }
}
