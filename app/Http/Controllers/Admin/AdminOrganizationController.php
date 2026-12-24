<?php

namespace App\Http\Controllers\Admin;

use App\Enums\OrganizationRole;
use App\Http\Controllers\Controller;
use App\Models\Organization;
use App\Models\OrganizationInvitation;
use App\Models\User;
use App\Notifications\OrganizationInvitationNotification;
use App\Support\OrganizationContext;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

class AdminOrganizationController extends Controller
{
    public function index(Request $request): Response
    {
        $paginator = Organization::query()
            ->with([
                'users' => static fn ($query) => $query
                    ->wherePivot('role', OrganizationRole::Owner->value)
                    ->select(['users.id', 'users.name', 'users.email']),
            ])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(15)
            ->withQueryString();

        $orgIds = $paginator->getCollection()->pluck('id')->all();

        /** @var array<string, OrganizationInvitation> $pendingOwnerInvites */
        $pendingOwnerInvites = [];
        if ($orgIds !== []) {
            $invites = OrganizationInvitation::withoutGlobalScopes()
                ->whereIn('organization_id', $orgIds)
                ->where('role', OrganizationRole::Owner->value)
                ->pending()
                ->orderByDesc('created_at')
                ->get();

            foreach ($invites as $invite) {
                if (! isset($pendingOwnerInvites[$invite->organization_id])) {
                    $pendingOwnerInvites[$invite->organization_id] = $invite;
                }
            }
        }

        $rows = $paginator->getCollection()->map(static function (Organization $org) use ($pendingOwnerInvites): array {
            $owners = $org->users->map(static fn (User $u): string => $u->email)->values()->all();
            $pendingInvite = $pendingOwnerInvites[$org->id] ?? null;

            return [
                'id' => $org->id,
                'name' => $org->name,
                'slug' => $org->slug,
                'presetKey' => WorkspaceOrganization::presetKeyFor($org),
                'isOnboarded' => $org->isOnboarded(),
                'onboardedAt' => $org->onboarding_completed_at?->toIso8601String(),
                'ownerEmails' => $owners,
                'pendingInvite' => $pendingInvite !== null ? [
                    'email' => $pendingInvite->email,
                    'url' => route('invites.show', ['token' => $pendingInvite->token]),
                    'expiresAt' => $pendingInvite->expires_at->toIso8601String(),
                ] : null,
                'createdAt' => $org->created_at?->toIso8601String(),
            ];
        })->values()->all();

        return Inertia::render('admin/index', [
            'organizations' => [
                'data' => $rows,
                'currentPage' => $paginator->currentPage(),
                'lastPage' => $paginator->lastPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem(),
                'to' => $paginator->lastItem(),
                'prevPageUrl' => $paginator->previousPageUrl(),
                'nextPageUrl' => $paginator->nextPageUrl(),
            ],
            'stats' => [
                'total' => Organization::query()->count(),
                'active' => Organization::query()->whereNotNull('onboarding_completed_at')->count(),
                'pendingSetup' => Organization::query()->whereNull('onboarding_completed_at')->count(),
            ],
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'owner_email' => ['required', 'string', 'email', 'max:255'],
            'organization_name' => ['nullable', 'string', 'max:255'],
        ]);

        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $ownerEmail = strtolower(trim((string) $validated['owner_email']));
        $rawName = trim((string) ($validated['organization_name'] ?? ''));
        $organizationName = $rawName !== '' ? $rawName : 'New Workspace';

        [$organization, $invitation] = DB::transaction(function () use ($organizationName, $ownerEmail, $actor): array {
            $slugBase = Str::slug($organizationName) ?: 'workspace';

            $organization = Organization::query()->create([
                'name' => $organizationName,
                'slug' => $slugBase.'-'.Str::lower(Str::random(6)),
                'timezone' => 'Asia/Manila',
                'default_currency' => 'PHP',
                'onboarding_completed_at' => null,
                'metadata' => null,
            ]);

            $invitation = app(OrganizationContext::class)->run(
                $organization->id,
                static fn (): OrganizationInvitation => OrganizationInvitation::query()->create([
                    'invited_by' => $actor->id,
                    'email' => $ownerEmail,
                    'role' => OrganizationRole::Owner->value,
                ]),
            );

            return [$organization, $invitation];
        });

        $inviteUrl = route('invites.show', ['token' => $invitation->token]);

        if (class_exists(OrganizationInvitationNotification::class)) {
            try {
                Notification::route('mail', $ownerEmail)
                    ->notify(new OrganizationInvitationNotification($invitation, $organization, $actor));
            } catch (\Throwable) {
                // Local environments without SMTP can copy the invite link directly.
            }
        }

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Provisioned {$organization->name} and created owner invite for {$ownerEmail}.",
        ]);

        return back()->with('createdInviteUrl', $inviteUrl);
    }
}
