<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Services\WorkspaceNotificationService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class NotificationController extends Controller
{
    public function index(
        Request $request,
        WorkspaceOrganization $workspace,
        WorkspaceNotificationService $notifications,
    ): Response {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_if($user === null, 403);

        $filter = $request->string('filter')->toString() === 'unread' ? 'unread' : 'all';
        $perPage = (int) $request->input('per_page', 15);
        $perPage = in_array($perPage, [10, 15, 25, 50, 100], true) ? $perPage : 15;

        return Inertia::render('workspace/notifications/index', [
            'notificationsPage' => $notifications->paginateForUser($user, $organization, $filter, $perPage),
            'filters' => [
                'filter' => $filter,
                'per_page' => $perPage,
            ],
            'unreadCount' => $notifications->unreadCountForUser($user, $organization),
        ]);
    }

    public function markRead(
        Request $request,
        string $notification,
        WorkspaceOrganization $workspace,
        WorkspaceNotificationService $notifications,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_if($user === null, 403);

        $updated = $notifications->markAsRead($user, $organization, $notification);
        abort_if($updated === null, 404);

        return back();
    }

    public function markAllRead(
        Request $request,
        WorkspaceOrganization $workspace,
        WorkspaceNotificationService $notifications,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_if($user === null, 403);

        $notifications->markAllAsRead($user, $organization);

        return back()->with('success', 'All notifications marked as read.');
    }

    public function clearRead(
        Request $request,
        WorkspaceOrganization $workspace,
        WorkspaceNotificationService $notifications,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_if($user === null, 403);

        $notifications->clearRead($user, $organization);

        return back()->with('success', 'Read notifications cleared.');
    }
}
