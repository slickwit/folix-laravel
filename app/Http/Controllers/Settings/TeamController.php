<?php

namespace App\Http\Controllers\Settings;

use App\Enums\OrganizationRole;
use App\Http\Controllers\Controller;
use App\Http\Requests\Settings\StoreOrganizationInvitationRequest;
use App\Http\Requests\Settings\UpdateOrganizationMemberRoleRequest;
use App\Models\OrganizationInvitation;
use App\Models\User;
use App\Notifications\OrganizationInvitationNotification;
use App\Support\AuditLog;
use App\Support\RolePermissionSync;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Relations\Pivot;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Notification;
use Inertia\Inertia;
use Inertia\Response;
use Throwable;

class TeamController extends Controller
{
    public function index(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('manageTeam', $organization);

        $currentUser = $request->user();

        $rawMembers = $organization->users()
            ->orderByRaw("case when organization_user.role = 'owner' then 0 else 1 end")
            ->orderBy('users.name')
            ->get();

        $ownerCount = 0;

        foreach ($rawMembers as $member) {
            if ($this->pivotRole($member) === OrganizationRole::Owner->value) {
                $ownerCount += 1;
            }
        }

        $members = $rawMembers->map(function (User $member) use ($currentUser, $ownerCount): array {
            $rawRole = $this->pivotRole($member);
            $isOwner = $rawRole === OrganizationRole::Owner->value;
            $role = $isOwner ? OrganizationRole::Owner->value : OrganizationRole::Staff->value;
            $joinedAt = $this->pivotCreatedAt($member);

            return [
                'id' => $member->id,
                'name' => $member->name,
                'email' => $member->email,
                'role' => $role,
                'joinedAt' => $joinedAt?->toIso8601String(),
                'isCurrentUser' => $currentUser instanceof User && $currentUser->is($member),
                'isLastOwner' => $isOwner && $ownerCount <= 1,
            ];
        })->values()->all();

        $invitations = OrganizationInvitation::query()
            ->pending()
            ->with('inviter:id,name')
            ->orderByDesc('created_at')
            ->get()
            ->map(static fn (OrganizationInvitation $invitation): array => [
                'id' => $invitation->id,
                'email' => $invitation->email,
                'role' => $invitation->role,
                'url' => route('invites.show', ['token' => $invitation->token]),
                'expiresAt' => $invitation->expires_at->toIso8601String(),
                'createdAt' => $invitation->created_at?->toIso8601String(),
                'invitedByName' => $invitation->inviter?->name,
            ])
            ->values()
            ->all();

        $availableRoles = array_map(
            static fn (OrganizationRole $role): array => [
                'value' => $role->value,
                'label' => $role->label(),
            ],
            OrganizationRole::cases(),
        );

        $highlightedMemberId = $request->integer('highlight');

        return Inertia::render('settings/team', [
            'members' => $members,
            'invitations' => $invitations,
            'ownerCount' => $ownerCount,
            'availableRoles' => $availableRoles,
            'highlightedMemberId' => $highlightedMemberId > 0 ? $highlightedMemberId : null,
        ]);
    }

    public function storeInvite(StoreOrganizationInvitationRequest $request, WorkspaceOrganization $workspace): RedirectResponse
    {
        $organization = $workspace->requireModel();
        $actor = $request->user();

        $invitation = OrganizationInvitation::query()->create([
            'invited_by' => $actor?->id,
            'email' => $request->normalizedEmail(),
            'role' => $request->role(),
        ]);

        AuditLog::record(
            'team',
            'invite_created',
            "Invited {$invitation->email} as {$invitation->role}.",
            $invitation,
            [
                'email' => $invitation->email,
                'role' => $invitation->role,
            ],
            causer: $actor instanceof User ? $actor : null,
        );

        try {
            Notification::route('mail', $invitation->email)->notify(
                new OrganizationInvitationNotification(
                    $invitation,
                    $organization,
                    $actor instanceof User ? $actor : null,
                ),
            );
        } catch (Throwable $exception) {
            // Invite link sharing works without SMTP configured in local environments.
            report($exception);
        }

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Invitation created. Copy the invite link below to share it.',
        ]);

        return to_route('team.index');
    }

    public function revokeInvite(WorkspaceOrganization $workspace, OrganizationInvitation $invitation): RedirectResponse
    {
        $organization = $workspace->requireModel();
        Gate::authorize('manageTeam', $organization);

        if ($invitation->isAccepted()) {
            return back()->withErrors([
                'invitation' => 'Accepted invitations cannot be revoked.',
            ]);
        }

        $invitation->forceFill(['revoked_at' => now()])->save();

        AuditLog::record(
            'team',
            'invite_revoked',
            "Revoked invitation for {$invitation->email}.",
            $invitation,
            ['email' => $invitation->email],
        );

        Inertia::flash('toast', [
            'type' => 'info',
            'message' => 'Invitation revoked.',
        ]);

        return to_route('team.index');
    }

    public function updateRole(
        UpdateOrganizationMemberRoleRequest $request,
        WorkspaceOrganization $workspace,
        User $member,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $currentRole = $member->roleInOrganization($organization);

        if ($currentRole === null) {
            abort(404);
        }

        $newRole = (string) $request->validated('role');

        $error = DB::transaction(function () use ($organization, $member, $currentRole, $newRole): ?string {
            $ownerIds = DB::table('organization_user')
                ->where('organization_id', $organization->id)
                ->where('role', OrganizationRole::Owner->value)
                ->lockForUpdate()
                ->pluck('user_id')
                ->all();
            $ownerCount = count($ownerIds);

            if ($currentRole === OrganizationRole::Owner->value
                && $newRole !== OrganizationRole::Owner->value
                && $ownerCount <= 1) {
                return 'Cannot demote the last remaining owner. Promote another member to owner first.';
            }

            $organization->users()->updateExistingPivot($member->id, ['role' => $newRole]);
            RolePermissionSync::assignRoleForOrganization($member, $organization, $newRole);

            return null;
        });

        if ($error !== null) {
            return back()->withErrors(['role' => $error]);
        }

        AuditLog::record(
            'team',
            'role_changed',
            "Changed role for {$member->name} from {$currentRole} to {$newRole}.",
            $member,
            [
                'member_email' => $member->email,
                'from_role' => $currentRole,
                'to_role' => $newRole,
            ],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Updated role for {$member->name}.",
        ]);

        return to_route('team.index');
    }

    public function removeMember(WorkspaceOrganization $workspace, User $member): RedirectResponse
    {
        $organization = $workspace->requireModel();
        Gate::authorize('manageTeam', $organization);

        $currentRole = $member->roleInOrganization($organization);

        if ($currentRole === null) {
            abort(404);
        }

        $error = DB::transaction(function () use ($organization, $member, $currentRole): ?string {
            $ownerIds = DB::table('organization_user')
                ->where('organization_id', $organization->id)
                ->where('role', OrganizationRole::Owner->value)
                ->lockForUpdate()
                ->pluck('user_id')
                ->all();
            $ownerCount = count($ownerIds);

            if ($currentRole === OrganizationRole::Owner->value && $ownerCount <= 1) {
                return 'Cannot remove the last remaining owner from this organization.';
            }

            $organization->users()->detach($member->id);
            RolePermissionSync::revokeRolesForOrganization($member, $organization);

            return null;
        });

        if ($error !== null) {
            return back()->withErrors(['member' => $error]);
        }

        AuditLog::record(
            'team',
            'member_removed',
            "Removed {$member->name} ({$currentRole}) from organization.",
            $member,
            [
                'member_email' => $member->email,
                'previous_role' => $currentRole,
            ],
        );

        Inertia::flash('toast', [
            'type' => 'info',
            'message' => "{$member->name} was removed from this organization.",
        ]);

        return to_route('team.index');
    }

    private function pivotRole(User $member): ?string
    {
        $pivot = $member->getAttribute('pivot');

        if (! $pivot instanceof Pivot) {
            return null;
        }

        $role = $pivot->getAttribute('role');

        return is_string($role) && $role !== '' ? $role : null;
    }

    private function pivotCreatedAt(User $member): ?CarbonInterface
    {
        $pivot = $member->getAttribute('pivot');

        if (! $pivot instanceof Pivot) {
            return null;
        }

        $createdAt = $pivot->getAttribute('created_at');

        return $createdAt instanceof CarbonInterface ? $createdAt : null;
    }
}
