<?php

namespace App\Http\Controllers;

use App\Models\Organization;
use App\Models\User;
use App\Services\ImpersonationService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;

class ImpersonationController extends Controller
{
    public function start(
        Request $request,
        Organization $organization,
        ImpersonationService $impersonation,
    ): RedirectResponse {
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'user_id' => ['required', 'integer', 'exists:users,id'],
        ]);

        $target = User::query()->findOrFail((int) $validated['user_id']);

        $impersonation->start($actor, $organization, $target);

        return to_route('dashboard');
    }

    public function leave(ImpersonationService $impersonation): RedirectResponse
    {
        $impersonation->leave();

        Inertia::flash('toast', [
            'type' => 'info',
            'message' => 'Exited View As session.',
        ]);

        return to_route('admin.index');
    }
}
