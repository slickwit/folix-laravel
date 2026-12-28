<?php

namespace App\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Http\Controllers\Controller;
use App\Models\CommunicationLog;
use App\Models\Organization;
use App\Models\User;
use App\Services\CommunicationLogService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class SentMailController extends Controller
{
    public function index(
        Request $request,
        WorkspaceOrganization $workspace,
        CommunicationLogService $service,
    ): Response {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $workspace->requireModel();
        $isOwner = $this->isOwner($organization, $actor);
        $allowedCategories = $isOwner ? null : CommunicationLog::STAFF_VISIBLE_CATEGORIES;

        $filters = [
            'status' => is_string($request->query('status')) ? $request->query('status') : 'all',
            'category' => is_string($request->query('category')) ? $request->query('category') : 'all',
            'search' => is_string($request->query('search')) ? $request->query('search') : '',
        ];

        $paginator = $service->paginate(
            organizationId: $organization->id,
            isSuperAdminView: false,
            filters: $filters,
            allowedCategories: $allowedCategories,
        );

        $items = $paginator->getCollection()
            ->map(static fn (CommunicationLog $log): array => $service->serializeListItem($log))
            ->values()
            ->all();

        $firstId = isset($items[0]['id']) && is_string($items[0]['id']) ? $items[0]['id'] : null;
        $initialSelected = $firstId !== null
            ? $service->serializeDetail(
                CommunicationLog::query()
                    ->where('organization_id', $organization->id)
                    ->findOrFail($firstId),
            )
            : null;

        return Inertia::render('workspace/sent-mail/index', [
            'messages' => [
                'data' => $items,
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem(),
                'to' => $paginator->lastItem(),
                'prev_page_url' => $paginator->previousPageUrl(),
                'next_page_url' => $paginator->nextPageUrl(),
            ],
            'counts' => $service->counts($organization->id, false, null, $allowedCategories),
            'filters' => $filters,
            'initialSelected' => $initialSelected,
            'categories' => $allowedCategories ?? CommunicationLog::ALL_CATEGORIES,
            'timezone' => $organization->timezone ?: 'Asia/Manila',
        ]);
    }

    public function show(
        Request $request,
        CommunicationLog $communicationLog,
        WorkspaceOrganization $workspace,
        CommunicationLogService $service,
    ): JsonResponse {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $workspace->requireModel();
        $this->authorizeTenantLog($organization, $actor, $communicationLog);

        return response()->json([
            'message' => $service->serializeDetail($communicationLog),
        ]);
    }

    public function resend(
        Request $request,
        CommunicationLog $communicationLog,
        WorkspaceOrganization $workspace,
        CommunicationLogService $service,
    ): RedirectResponse|JsonResponse {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $organization = $workspace->requireModel();
        $this->authorizeTenantLog($organization, $actor, $communicationLog);

        $service->resend($communicationLog, $actor);

        if ($request->expectsJson()) {
            return response()->json([
                'message' => "Queued resend to {$communicationLog->recipient_address}.",
            ]);
        }

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Queued resend to {$communicationLog->recipient_address}.",
        ]);

        return back();
    }

    private function authorizeTenantLog(Organization $organization, User $actor, CommunicationLog $log): void
    {
        if ($log->organization_id !== $organization->id) {
            abort(404);
        }

        if (! $this->isOwner($organization, $actor)
            && ! in_array($log->category, CommunicationLog::STAFF_VISIBLE_CATEGORIES, true)) {
            abort(403, 'You do not have permission to view this message category.');
        }
    }

    private function isOwner(Organization $organization, User $actor): bool
    {
        $role = $organization->users()
            ->where('users.id', $actor->id)
            ->value('organization_user.role');

        return $role === OrganizationRole::Owner->value;
    }
}
