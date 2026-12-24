<?php

namespace App\Http\Controllers;

use App\Enums\OrganizationRole;
use App\Http\Middleware\ResolveWorkspaceOrganization;
use App\Models\Organization;
use App\Models\OrganizationInvitation;
use App\Models\User;
use App\Services\ScheduledAlertDispatchService;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use App\Support\RolePermissionSync;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rules\Password;
use Inertia\Inertia;
use Inertia\Response;

class OrganizationInvitationController extends Controller
{
    public function show(Request $request, string $token): Response
    {
        $invitation = OrganizationInvitation::withoutGlobalScopes()
            ->with('organization:id,name,slug')
            ->where('token', $token)
            ->first();

        if ($invitation === null) {
            return Inertia::render('invites/show', [
                'status' => 'invalid',
                'token' => $token,
                'invitation' => null,
                'accountMode' => 'new',
                'signedInEmail' => $request->user()?->email,
            ]);
        }

        $status = match (true) {
            $invitation->isAccepted() => 'accepted',
            $invitation->isRevoked() => 'revoked',
            $invitation->isExpired() => 'expired',
            default => 'pending',
        };

        $signedInUser = $request->user();
        $accountMode = 'new';

        if ($status === 'pending') {
            $existingUser = User::query()
                ->whereRaw('lower(email) = ?', [strtolower($invitation->email)])
                ->first();

            if ($existingUser !== null) {
                $matchesSignedIn = $signedInUser instanceof User && $signedInUser->is($existingUser);
                $accountMode = $matchesSignedIn ? 'existing_signed_in' : 'existing_needs_login';

                if (! $matchesSignedIn) {
                    $request->session()->put('url.intended', route('invites.show', ['token' => $token]));
                }
            }
        }

        $organization = $invitation->organization;
        $roleLabel = OrganizationRole::tryFrom($invitation->role)?->label() ?? ucfirst($invitation->role);

        return Inertia::render('invites/show', [
            'status' => $status,
            'token' => $token,
            'invitation' => [
                'organizationName' => $organization instanceof Organization ? $organization->name : 'Organization',
                'email' => $invitation->email,
                'role' => $invitation->role,
                'roleLabel' => $roleLabel,
                'expiresAt' => $invitation->expires_at->toIso8601String(),
            ],
            'accountMode' => $accountMode,
            'signedInEmail' => $signedInUser?->email,
        ]);
    }

    public function accept(Request $request, string $token): RedirectResponse
    {
        $existingInvitation = OrganizationInvitation::withoutGlobalScopes()
            ->where('token', $token)
            ->first();

        if ($existingInvitation === null || ! $existingInvitation->isPending()) {
            return back()->withErrors([
                'invite' => 'This invitation link is no longer valid.',
            ]);
        }

        $existingUser = User::query()
            ->whereRaw('lower(email) = ?', [strtolower($existingInvitation->email)])
            ->first();

        $validatedNewUser = null;

        if ($existingUser === null) {
            $validatedNewUser = $request->validate([
                'name' => ['required', 'string', 'max:255'],
                'password' => ['required', 'string', 'confirmed', Password::defaults()],
            ]);
        } else {
            $signedInUser = $request->user();

            if (! $signedInUser instanceof User || ! $signedInUser->is($existingUser)) {
                abort(403, 'Sign in with the invited email address to accept this invitation.');
            }
        }

        $result = DB::transaction(function () use ($token, $existingUser, $validatedNewUser): ?array {
            $invitation = OrganizationInvitation::withoutGlobalScopes()
                ->with('organization')
                ->lockForUpdate()
                ->where('token', $token)
                ->first();

            if ($invitation === null || ! $invitation->isPending()) {
                return null;
            }

            $organization = $invitation->organization;

            if (! $organization instanceof Organization) {
                return null;
            }

            if ($existingUser !== null) {
                $user = $existingUser;
            } else {
                $user = User::query()->create([
                    'name' => trim((string) ($validatedNewUser['name'] ?? '')),
                    'email' => strtolower($invitation->email),
                    'password' => (string) ($validatedNewUser['password'] ?? ''),
                ]);
                $user->forceFill(['email_verified_at' => now()])->save();
            }

            $organization->users()->syncWithoutDetaching([
                $user->id => ['role' => $invitation->role],
            ]);

            RolePermissionSync::assignRoleForOrganization($user, $organization, $invitation->role);

            $invitation->forceFill(['accepted_at' => now()])->save();

            return [
                'user' => $user,
                'organization' => $organization,
                'invitation' => $invitation,
                'isNewUser' => $existingUser === null,
            ];
        });

        if ($result === null) {
            return back()->withErrors([
                'invite' => 'This invitation link is no longer valid.',
            ]);
        }

        app(OrganizationContext::class)->run($result['organization']->id, function () use ($result): void {
            AuditLog::record(
                'team',
                'invite_accepted',
                "{$result['user']->name} accepted invitation as {$result['invitation']->role}.",
                $result['invitation'],
                [
                    'email' => $result['user']->email,
                    'role' => $result['invitation']->role,
                ],
                causer: $result['user'],
            );
        });

        try {
            app(ScheduledAlertDispatchService::class)->notifyTeamInviteAccepted(
                $result['organization'],
                $result['invitation'],
                $result['user'],
            );
        } catch (\Throwable $exception) {
            report($exception);
        }

        if ($result['isNewUser']) {
            Auth::login($result['user']);
            $request->session()->regenerate();
        }

        $request->session()->put(ResolveWorkspaceOrganization::SESSION_KEY, $result['organization']->id);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Welcome to {$result['organization']->name}!",
        ]);

        return to_route('dashboard');
    }
}
