<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AdminUserService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class AdminUserController extends Controller
{
    public function index(Request $request, AdminUserService $adminUsers): Response
    {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $filters = [
            'search' => (string) $request->query('search', ''),
            'organization_id' => (string) $request->query('organization_id', ''),
            'role' => (string) $request->query('role', ''),
            'status' => (string) $request->query('status', ''),
        ];

        return Inertia::render('admin/users', $adminUsers->listUsers($actor, $filters));
    }

    public function updateStatus(
        Request $request,
        User $user,
        AdminUserService $adminUsers,
    ): RedirectResponse {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'is_active' => ['required', 'boolean'],
        ]);

        $active = (bool) $validated['is_active'];

        $adminUsers->setActiveStatus($user, $active, $actor);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $active
                ? "Activated account for {$user->name}."
                : "Deactivated account for {$user->name}. Any active sessions have been signed out.",
        ]);

        return back();
    }
}
