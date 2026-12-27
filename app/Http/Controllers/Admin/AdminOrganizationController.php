<?php

namespace App\Http\Controllers\Admin;

use App\Enums\OrganizationRole;
use App\Http\Controllers\Controller;
use App\Mail\OwnerWorkspaceInvitationMail;
use App\Models\Organization;
use App\Models\User;
use App\Services\ModuleAccessService;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use App\Support\RolePermissionSync;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Spatie\Permission\PermissionRegistrar;

class AdminOrganizationController extends Controller
{
    public function index(Request $request, ModuleAccessService $moduleAccess): Response
    {
        $paginator = Organization::query()
            ->with([
                'media',
                'users' => static fn ($query) => $query
                    ->where('users.is_super_admin', false)
                    ->orderBy('users.id')
                    ->select([
                        'users.id',
                        'users.name',
                        'users.email',
                        'users.must_change_password',
                        'users.is_super_admin',
                        'users.is_active',
                    ]),
            ])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(15)
            ->withQueryString();

        $rows = $paginator->getCollection()->map(static function (Organization $org) use ($moduleAccess): array {
            $primaryOwner = $org->users->first(static function (User $user): bool {
                $pivot = $user->getRelationValue('pivot');

                return is_object($pivot)
                    && isset($pivot->role)
                    && $pivot->role === OrganizationRole::Owner->value;
            });

            $members = $org->users
                ->map(static function (User $user): array {
                    $pivot = $user->getRelationValue('pivot');
                    $role = is_object($pivot) && isset($pivot->role) && is_string($pivot->role) && $pivot->role !== ''
                        ? $pivot->role
                        : OrganizationRole::Staff->value;

                    return [
                        'id' => $user->id,
                        'name' => $user->name,
                        'email' => $user->email,
                        'role' => $role,
                        'isActive' => $user->isActive(),
                    ];
                })
                ->sortBy(static fn (array $member): string => ($member['role'] === OrganizationRole::Owner->value ? '0:' : '1:').strtolower($member['name']))
                ->values()
                ->all();

            $effectiveStatus = $org->effectiveSubscriptionStatus();

            return [
                'id' => $org->id,
                'name' => $org->name,
                'slug' => $org->slug,
                'logoThumbUrl' => $org->logoThumbUrl(),
                'presetKey' => WorkspaceOrganization::presetKeyFor($org),
                'isOnboarded' => $org->isOnboarded(),
                'onboardedAt' => $org->onboarding_completed_at?->toIso8601String(),
                'planTier' => $org->plan_tier,
                'subscriptionStatus' => $org->subscription_status,
                'effectiveStatus' => $effectiveStatus,
                'trialDurationDays' => $org->trial_duration_days,
                'trialStartedAt' => $org->trial_started_at?->toIso8601String(),
                'trialEndsAt' => $org->trial_ends_at?->toIso8601String(),
                'trialEndsDate' => $org->trial_ends_at?->setTimezone($org->timezone ?: 'Asia/Manila')->format('Y-m-d'),
                'subscriptionEndsAt' => $org->subscription_ends_at?->toIso8601String(),
                'subscriptionEndsDate' => $org->subscription_ends_at?->setTimezone($org->timezone ?: 'Asia/Manila')->format('Y-m-d'),
                'trialDaysRemaining' => $org->trialDaysRemaining(),
                'owner' => $primaryOwner instanceof User ? [
                    'id' => $primaryOwner->id,
                    'name' => $primaryOwner->name,
                    'email' => $primaryOwner->email,
                    'mustChangePassword' => (bool) $primaryOwner->must_change_password,
                ] : null,
                'members' => $members,
                'canResendCredentials' => $primaryOwner instanceof User
                    && (! $org->isOnboarded() || (bool) $primaryOwner->must_change_password),
                'entitledModules' => $moduleAccess->entitledAddonKeys($org),
                'activeModules' => $moduleAccess->activeModuleKeys($org),
                'createdAt' => $org->created_at?->toIso8601String(),
            ];
        })->values()->all();

        $allOrgs = Organization::query()->get([
            'id',
            'subscription_status',
            'trial_ends_at',
            'subscription_ends_at',
        ]);

        $trialingCount = 0;
        $activeCount = 0;
        $pendingOrExpiredCount = 0;

        foreach ($allOrgs as $org) {
            $status = $org->effectiveSubscriptionStatus();
            if ($status === Organization::SUBSCRIPTION_TRIALING) {
                $trialingCount++;
            } elseif ($status === Organization::SUBSCRIPTION_ACTIVE) {
                $activeCount++;
            } else {
                $pendingOrExpiredCount++;
            }
        }

        $credentials = $request->session()->get('provisionedCredentials');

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
                'total' => $allOrgs->count(),
                'trialing' => $trialingCount,
                'active' => $activeCount,
                'pendingOrExpired' => $pendingOrExpiredCount,
            ],
            'provisionedCredentials' => is_array($credentials) ? $credentials : null,
            'addonModules' => $moduleAccess->addonCatalog(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'organization_name' => ['required', 'string', 'max:255'],
            'owner_name' => ['nullable', 'string', 'max:255'],
            'owner_email' => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'trial_duration_days' => ['nullable', 'integer', 'min:7', 'max:365'],
        ]);

        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $organizationName = trim((string) $validated['organization_name']);
        $ownerEmail = strtolower(trim((string) $validated['owner_email']));
        $rawOwnerName = trim((string) ($validated['owner_name'] ?? ''));
        $ownerName = $rawOwnerName !== ''
            ? $rawOwnerName
            : Str::title(str_replace(['.', '_', '-'], ' ', Str::before($ownerEmail, '@')));
        $trialDays = isset($validated['trial_duration_days'])
            ? (int) $validated['trial_duration_days']
            : 30;
        $tempPassword = Str::password(12, symbols: false);

        [$organization, $owner] = DB::transaction(function () use (
            $organizationName,
            $ownerName,
            $ownerEmail,
            $trialDays,
            $tempPassword,
            $actor,
        ): array {
            $slugBase = Str::slug($organizationName) ?: 'workspace';

            $organization = Organization::query()->create([
                'name' => $organizationName,
                'slug' => $slugBase.'-'.Str::lower(Str::random(6)),
                'timezone' => 'Asia/Manila',
                'default_currency' => 'PHP',
                'onboarding_completed_at' => null,
                'plan_tier' => Organization::PLAN_FREE_TRIAL,
                'subscription_status' => Organization::SUBSCRIPTION_PENDING_TRIAL,
                'trial_duration_days' => $trialDays,
                'metadata' => null,
            ]);

            $owner = User::query()->create([
                'name' => $ownerName,
                'email' => $ownerEmail,
                'password' => Hash::make($tempPassword),
            ]);

            $owner->forceFill([
                'email_verified_at' => now(),
                'must_change_password' => true,
            ])->save();

            $organization->users()->attach($owner->id, ['role' => OrganizationRole::Owner->value]);

            $registrar = app(PermissionRegistrar::class);
            $previousTeamId = $registrar->getPermissionsTeamId();
            try {
                RolePermissionSync::syncCatalog();
                $registrar->setPermissionsTeamId($organization->id);
                $owner->unsetRelation('roles')->unsetRelation('permissions');
                $owner->assignRole(OrganizationRole::Owner->value);
            } finally {
                $registrar->setPermissionsTeamId($previousTeamId);
                $owner->unsetRelation('roles')->unsetRelation('permissions');
            }

            app(OrganizationContext::class)->run($organization->id, static function () use ($organization, $owner, $trialDays, $actor): void {
                AuditLog::record(
                    'organization',
                    'provisioned',
                    "Provisioned workspace {$organization->name} for {$owner->email}.",
                    $organization,
                    [
                        'owner_email' => $owner->email,
                        'trial_duration_days' => $trialDays,
                        'plan_tier' => Organization::PLAN_FREE_TRIAL,
                    ],
                    causer: $actor,
                );
            });

            return [$organization, $owner];
        });

        $loginUrl = route('login');

        Mail::to($owner->email)->send(new OwnerWorkspaceInvitationMail(
            organizationName: $organization->name,
            ownerName: $owner->name,
            ownerEmail: $owner->email,
            temporaryPassword: $tempPassword,
            loginUrl: $loginUrl,
            trialDurationDays: $trialDays,
        ));

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Provisioned {$organization->name} and emailed owner credentials to {$owner->email}.",
        ]);

        return back()->with('provisionedCredentials', [
            'organizationName' => $organization->name,
            'ownerName' => $owner->name,
            'ownerEmail' => $owner->email,
            'temporaryPassword' => $tempPassword,
            'loginUrl' => $loginUrl,
            'trialDurationDays' => $trialDays,
        ]);
    }

    public function resendCredentials(Request $request, Organization $organization): RedirectResponse
    {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $owner = $organization->users()
            ->wherePivot('role', OrganizationRole::Owner->value)
            ->orderBy('users.id')
            ->first();

        if (! $owner instanceof User) {
            abort(422, 'This organization has no owner account to resend credentials to.');
        }

        if ($organization->isOnboarded() && ! $owner->must_change_password) {
            abort(422, 'Credentials can only be resent before the owner completes setup and changes their password.');
        }

        $tempPassword = Str::password(12, symbols: false);

        DB::transaction(function () use ($owner, $tempPassword, $organization, $actor): void {
            $owner->forceFill([
                'password' => Hash::make($tempPassword),
                'must_change_password' => true,
            ])->save();

            app(OrganizationContext::class)->run($organization->id, static function () use ($organization, $owner, $actor): void {
                AuditLog::record(
                    'organization',
                    'credentials_resent',
                    "Resent temporary owner credentials for {$organization->name} to {$owner->email}.",
                    $organization,
                    ['owner_email' => $owner->email],
                    causer: $actor,
                );
            });
        });

        $loginUrl = route('login');

        Mail::to($owner->email)->send(new OwnerWorkspaceInvitationMail(
            organizationName: $organization->name,
            ownerName: $owner->name,
            ownerEmail: $owner->email,
            temporaryPassword: $tempPassword,
            loginUrl: $loginUrl,
            trialDurationDays: $organization->trial_duration_days,
        ));

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Rotated and resent credentials to {$owner->email}.",
        ]);

        return back()->with('provisionedCredentials', [
            'organizationName' => $organization->name,
            'ownerName' => $owner->name,
            'ownerEmail' => $owner->email,
            'temporaryPassword' => $tempPassword,
            'loginUrl' => $loginUrl,
            'trialDurationDays' => $organization->trial_duration_days,
        ]);
    }

    public function updateSubscription(Request $request, Organization $organization): RedirectResponse
    {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'plan_tier' => ['required', 'string', Rule::in(Organization::PLAN_TIERS)],
            'subscription_status' => ['required', 'string', Rule::in(Organization::SUBSCRIPTION_STATUSES)],
            'trial_ends_at' => ['nullable', 'date'],
            'subscription_ends_at' => ['nullable', 'date'],
        ]);

        $timezone = $organization->timezone ?: 'Asia/Manila';

        $trialEndsAt = isset($validated['trial_ends_at']) && trim((string) $validated['trial_ends_at']) !== ''
            ? CarbonImmutable::parse((string) $validated['trial_ends_at'], $timezone)->endOfDay()->utc()
            : null;

        $subscriptionEndsAt = isset($validated['subscription_ends_at']) && trim((string) $validated['subscription_ends_at']) !== ''
            ? CarbonImmutable::parse((string) $validated['subscription_ends_at'], $timezone)->endOfDay()->utc()
            : null;

        $previous = [
            'plan_tier' => $organization->plan_tier,
            'subscription_status' => $organization->subscription_status,
            'trial_ends_at' => $organization->trial_ends_at?->toIso8601String(),
            'subscription_ends_at' => $organization->subscription_ends_at?->toIso8601String(),
        ];

        $organization->forceFill([
            'plan_tier' => (string) $validated['plan_tier'],
            'subscription_status' => (string) $validated['subscription_status'],
            'trial_ends_at' => $trialEndsAt,
            'subscription_ends_at' => $subscriptionEndsAt,
        ])->save();

        app(OrganizationContext::class)->run($organization->id, static function () use ($organization, $previous, $actor): void {
            AuditLog::record(
                'organization',
                'subscription_updated',
                "Updated subscription for {$organization->name}.",
                $organization,
                [
                    'previous' => $previous,
                    'plan_tier' => $organization->plan_tier,
                    'subscription_status' => $organization->subscription_status,
                    'trial_ends_at' => $organization->trial_ends_at?->toIso8601String(),
                    'subscription_ends_at' => $organization->subscription_ends_at?->toIso8601String(),
                ],
                causer: $actor,
            );
        });

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Subscription updated for {$organization->name}.",
        ]);

        return back();
    }

    public function updateEntitlements(
        Request $request,
        Organization $organization,
        ModuleAccessService $moduleAccess,
    ): RedirectResponse {
        $actor = $request->user();
        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'entitled_modules' => ['present', 'array'],
            'entitled_modules.*' => ['string'],
        ]);

        /** @var list<string> $addonKeys */
        $addonKeys = array_values(array_map('strval', (array) $validated['entitled_modules']));
        $moduleAccess->updateEntitlements($organization, $addonKeys, $actor);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Pro module entitlements updated for {$organization->name}.",
        ]);

        return back();
    }
}
