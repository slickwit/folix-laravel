<?php

namespace App\Services;

use App\Enums\OrganizationRole;
use App\Models\Organization;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Super Admin user directory service: cross-org listing, presence detection, and account activation/deactivation.
 */
final class AdminUserService
{
    public const ONLINE_WINDOW_MINUTES = 5;

    public function __construct(
        private OrganizationContext $organizationContext,
    ) {}

    /**
     * @return list<int>
     */
    public function activeSessionUserIds(): array
    {
        if (config('session.driver') !== 'database') {
            return [];
        }

        $table = (string) config('session.table', 'sessions');

        if (! Schema::hasTable($table)) {
            return [];
        }

        $threshold = now()->subMinutes(self::ONLINE_WINDOW_MINUTES)->timestamp;

        return array_values(
            DB::table($table)
                ->whereNotNull('user_id')
                ->where('last_activity', '>=', $threshold)
                ->distinct()
                ->pluck('user_id')
                ->map(static fn (mixed $id): int => is_numeric($id) ? (int) $id : 0)
                ->filter(static fn (int $id): bool => $id > 0)
                ->all(),
        );
    }

    /**
     * @param  list<int>  $activeSessionUserIds
     */
    public function isUserOnline(User $user, array $activeSessionUserIds): bool
    {
        if (! $user->isActive()) {
            return false;
        }

        if (config('session.driver') === 'database') {
            return in_array($user->id, $activeSessionUserIds, true);
        }

        return $user->last_seen_at !== null
            && $user->last_seen_at->gte(now()->subMinutes(self::ONLINE_WINDOW_MINUTES));
    }

    /**
     * @param  array{search?: string, organization_id?: string, role?: string, status?: string}  $filters
     * @return array<string, mixed>
     */
    public function listUsers(User $actor, array $filters): array
    {
        $search = trim((string) ($filters['search'] ?? ''));
        $organizationId = trim((string) ($filters['organization_id'] ?? ''));
        $role = trim((string) ($filters['role'] ?? ''));
        $status = trim((string) ($filters['status'] ?? ''));

        $activeSessionUserIds = $this->activeSessionUserIds();
        $usesDatabaseSessions = config('session.driver') === 'database';
        $onlineCutoff = now()->subMinutes(self::ONLINE_WINDOW_MINUTES);

        $query = User::query()
            ->with([
                'organizations' => static fn ($orgQuery) => $orgQuery
                    ->orderBy('organizations.name')
                    ->select(['organizations.id', 'organizations.name', 'organizations.slug']),
            ]);

        if ($search !== '') {
            $needle = '%'.mb_strtolower($search).'%';
            $query->where(static function (Builder $builder) use ($needle): void {
                $builder
                    ->whereRaw('LOWER(users.name) LIKE ?', [$needle])
                    ->orWhereRaw('LOWER(users.email) LIKE ?', [$needle]);
            });
        }

        if ($organizationId === 'none') {
            $query->whereDoesntHave('organizations');
        } elseif ($organizationId !== '') {
            $query->whereHas('organizations', static function (Builder $builder) use ($organizationId): void {
                $builder->where('organizations.id', $organizationId);
            });
        }

        if ($role === 'super_admin') {
            $query->where('users.is_super_admin', true);
        } elseif (in_array($role, [OrganizationRole::Owner->value, OrganizationRole::Staff->value], true)) {
            $query->whereHas('organizations', static function (Builder $builder) use ($role): void {
                $builder->where('organization_user.role', $role);
            });
        }

        if ($status === 'active') {
            $query->where('users.is_active', true);
        } elseif ($status === 'deactivated') {
            $query->where('users.is_active', false);
        } elseif ($status === 'online') {
            $query->where('users.is_active', true);

            if ($usesDatabaseSessions) {
                if ($activeSessionUserIds === []) {
                    $query->whereRaw('1 = 0');
                } else {
                    $query->whereIn('users.id', $activeSessionUserIds);
                }
            } else {
                $query->where('users.last_seen_at', '>=', $onlineCutoff);
            }
        }

        $paginator = $query
            ->orderByDesc('users.is_active')
            ->orderBy('users.name')
            ->orderBy('users.id')
            ->paginate(15)
            ->withQueryString();

        $rows = $paginator->getCollection()
            ->map(function (User $user) use ($actor, $activeSessionUserIds): array {
                $orgs = $user->organizations
                    ->map(static function (Organization $org): array {
                        $pivot = $org->getRelationValue('pivot');
                        $memberRole = is_object($pivot) && isset($pivot->role) && is_string($pivot->role) && $pivot->role !== ''
                            ? $pivot->role
                            : OrganizationRole::Staff->value;

                        return [
                            'id' => $org->id,
                            'name' => $org->name,
                            'slug' => $org->slug,
                            'role' => $memberRole,
                        ];
                    })
                    ->values()
                    ->all();

                $isOnline = $this->isUserOnline($user, $activeSessionUserIds);

                return [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'isSuperAdmin' => $user->isSuperAdmin(),
                    'isActive' => $user->isActive(),
                    'isOnline' => $isOnline,
                    'lastSeenAt' => $user->last_seen_at?->toIso8601String(),
                    'lastSeenHuman' => $user->last_seen_at?->diffForHumans(),
                    'deactivatedAt' => $user->deactivated_at?->toIso8601String(),
                    'mustChangePassword' => (bool) $user->must_change_password,
                    'canToggleStatus' => ! $user->isSuperAdmin() && $user->id !== $actor->id,
                    'organizations' => $orgs,
                ];
            })
            ->values()
            ->all();

        $totalUsers = User::query()->count();
        $activeUsers = User::query()->where('is_active', true)->count();
        $deactivatedUsers = User::query()->where('is_active', false)->count();

        if ($usesDatabaseSessions) {
            $onlineUsers = $activeSessionUserIds === []
                ? 0
                : User::query()
                    ->where('is_active', true)
                    ->whereIn('id', $activeSessionUserIds)
                    ->count();
        } else {
            $onlineUsers = User::query()
                ->where('is_active', true)
                ->where('last_seen_at', '>=', $onlineCutoff)
                ->count();
        }

        $organizations = Organization::query()
            ->orderBy('name')
            ->get(['id', 'name'])
            ->map(static fn (Organization $org): array => [
                'id' => $org->id,
                'name' => $org->name,
            ])
            ->values()
            ->all();

        return [
            'users' => [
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
                'total' => $totalUsers,
                'online' => $onlineUsers,
                'active' => $activeUsers,
                'deactivated' => $deactivatedUsers,
            ],
            'organizations' => $organizations,
            'filters' => [
                'search' => $search,
                'organization_id' => $organizationId,
                'role' => $role,
                'status' => $status,
            ],
        ];
    }

    public function setActiveStatus(User $target, bool $active, User $actor): void
    {
        if ($target->id === $actor->id) {
            abort(422, 'You cannot deactivate your own account.');
        }

        if ($target->isSuperAdmin()) {
            abort(422, 'Super admin accounts cannot be deactivated here.');
        }

        DB::transaction(function () use ($target, $active, $actor): void {
            $attributes = [
                'is_active' => $active,
                'deactivated_at' => $active ? null : now(),
            ];

            if (! $active) {
                $attributes['remember_token'] = null;
            }

            $target->forceFill($attributes)->save();

            if (! $active) {
                $sessionTable = (string) config('session.table', 'sessions');
                if (Schema::hasTable($sessionTable)) {
                    DB::table($sessionTable)->where('user_id', $target->id)->delete();
                }
            }

            $target->loadMissing('organizations:id,name');
            $event = $active ? 'user_activated' : 'user_deactivated';
            $description = $active
                ? "Super Admin {$actor->name} activated account {$target->email}."
                : "Super Admin {$actor->name} deactivated account {$target->email}.";

            foreach ($target->organizations as $organization) {
                $this->organizationContext->run(
                    $organization->id,
                    static function () use ($event, $description, $target, $actor, $active): void {
                        AuditLog::record(
                            'organization',
                            $event,
                            $description,
                            $target,
                            [
                                'target_user_id' => $target->id,
                                'target_user_email' => $target->email,
                                'is_active' => $active,
                            ],
                            causer: $actor,
                        );
                    },
                );
            }
        });
    }
}
