<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\CommunicationLog;
use App\Models\Organization;
use App\Models\User;
use App\Services\CommunicationLogService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class AdminSentMailController extends Controller
{
    public function index(Request $request, CommunicationLogService $service): Response
    {
        $filters = [
            'scope' => is_string($request->query('scope')) ? $request->query('scope') : 'all',
            'status' => is_string($request->query('status')) ? $request->query('status') : 'all',
            'category' => is_string($request->query('category')) ? $request->query('category') : 'all',
            'search' => is_string($request->query('search')) ? $request->query('search') : '',
        ];

        $paginator = $service->paginate(
            organizationId: null,
            isSuperAdminView: true,
            filters: $filters,
        );

        $items = $paginator->getCollection()
            ->map(static fn (CommunicationLog $log): array => $service->serializeListItem($log))
            ->values()
            ->all();

        $firstId = isset($items[0]['id']) && is_string($items[0]['id']) ? $items[0]['id'] : null;
        $initialSelected = $firstId !== null
            ? $service->serializeDetail(CommunicationLog::query()->findOrFail($firstId))
            : null;

        $organizations = Organization::query()
            ->orderBy('name')
            ->get(['id', 'name', 'slug'])
            ->map(static fn (Organization $org): array => [
                'id' => $org->id,
                'name' => $org->name,
                'slug' => $org->slug,
            ])
            ->values()
            ->all();

        return Inertia::render('admin/sent-mail', [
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
            'counts' => $service->counts(null, true, $filters['scope']),
            'filters' => $filters,
            'initialSelected' => $initialSelected,
            'organizations' => $organizations,
            'categories' => CommunicationLog::ALL_CATEGORIES,
            'timezone' => 'Asia/Manila',
        ]);
    }

    public function show(CommunicationLog $communicationLog, CommunicationLogService $service): JsonResponse
    {
        return response()->json([
            'message' => $service->serializeDetail($communicationLog),
        ]);
    }

    public function resend(
        Request $request,
        CommunicationLog $communicationLog,
        CommunicationLogService $service,
    ): RedirectResponse|JsonResponse {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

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
}
