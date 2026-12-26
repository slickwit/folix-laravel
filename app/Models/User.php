<?php

namespace App\Models;

use App\Enums\OrganizationRole;
use App\Enums\WorkspacePermission;
use App\Support\RolePermissionSync;
use Database\Factories\UserFactory;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Support\Carbon;
use Laravel\Fortify\Contracts\PasskeyUser;
use Laravel\Fortify\PasskeyAuthenticatable;
use Laravel\Fortify\TwoFactorAuthenticatable;
use Laravel\Sanctum\HasApiTokens;
use Spatie\Permission\Exceptions\PermissionDoesNotExist;
use Spatie\Permission\PermissionRegistrar;
use Spatie\Permission\Traits\HasRoles;

/**
 * @property int $id
 * @property string $name
 * @property string $email
 * @property Carbon|null $email_verified_at
 * @property bool $is_super_admin
 * @property bool $is_active
 * @property Carbon|null $deactivated_at
 * @property Carbon|null $last_seen_at
 * @property bool $must_change_password
 * @property array<string, bool>|null $notification_preferences
 * @property string $password
 * @property string|null $two_factor_secret
 * @property string|null $two_factor_recovery_codes
 * @property Carbon|null $two_factor_confirmed_at
 * @property string|null $remember_token
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['name', 'email', 'password'])]
#[Hidden(['password', 'two_factor_secret', 'two_factor_recovery_codes', 'remember_token'])]
class User extends Authenticatable implements MustVerifyEmail, PasskeyUser
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, HasRoles, Notifiable, PasskeyAuthenticatable, TwoFactorAuthenticatable;

    protected string $guard_name = 'web';

    /**
     * @var array<string, mixed>
     */
    protected $attributes = [
        'is_active' => true,
    ];

    /**
     * @var array<string, bool>
     */
    public const DEFAULT_NOTIFICATION_PREFERENCES = [
        'email_monthly_report' => true,
        'email_trial_reminders' => true,
        'email_aged_receivables' => true,
        'in_app_intake_submissions' => true,
        'in_app_follow_up_digest' => true,
        'in_app_team_invites' => true,
    ];

    /**
     * @var list<string>
     */
    public const OWNER_NOTIFICATION_PREFERENCE_KEYS = [
        'email_monthly_report',
        'email_trial_reminders',
        'email_aged_receivables',
    ];

    /**
     * @var list<string>
     */
    public const STAFF_NOTIFICATION_PREFERENCE_KEYS = [
        'in_app_intake_submissions',
        'in_app_follow_up_digest',
        'in_app_team_invites',
    ];

    /**
     * @return array{email_monthly_report: bool, email_trial_reminders: bool, email_aged_receivables: bool, in_app_intake_submissions: bool, in_app_follow_up_digest: bool, in_app_team_invites: bool}
     */
    public function resolvedNotificationPreferences(): array
    {
        $raw = is_array($this->notification_preferences) ? $this->notification_preferences : [];

        return [
            'email_monthly_report' => array_key_exists('email_monthly_report', $raw)
                ? (bool) $raw['email_monthly_report']
                : self::DEFAULT_NOTIFICATION_PREFERENCES['email_monthly_report'],
            'email_trial_reminders' => array_key_exists('email_trial_reminders', $raw)
                ? (bool) $raw['email_trial_reminders']
                : self::DEFAULT_NOTIFICATION_PREFERENCES['email_trial_reminders'],
            'email_aged_receivables' => array_key_exists('email_aged_receivables', $raw)
                ? (bool) $raw['email_aged_receivables']
                : self::DEFAULT_NOTIFICATION_PREFERENCES['email_aged_receivables'],
            'in_app_intake_submissions' => array_key_exists('in_app_intake_submissions', $raw)
                ? (bool) $raw['in_app_intake_submissions']
                : self::DEFAULT_NOTIFICATION_PREFERENCES['in_app_intake_submissions'],
            'in_app_follow_up_digest' => array_key_exists('in_app_follow_up_digest', $raw)
                ? (bool) $raw['in_app_follow_up_digest']
                : self::DEFAULT_NOTIFICATION_PREFERENCES['in_app_follow_up_digest'],
            'in_app_team_invites' => array_key_exists('in_app_team_invites', $raw)
                ? (bool) $raw['in_app_team_invites']
                : self::DEFAULT_NOTIFICATION_PREFERENCES['in_app_team_invites'],
        ];
    }

    /**
     * @return BelongsToMany<Organization, $this>
     */
    public function organizations(): BelongsToMany
    {
        return $this->belongsToMany(Organization::class)
            ->withPivot('role')
            ->withTimestamps();
    }

    public function roleInOrganization(Organization|string $organization): ?string
    {
        $organizationId = $organization instanceof Organization
            ? $organization->id
            : $organization;

        if ($organizationId === '') {
            return null;
        }

        $role = $this->organizations()
            ->whereKey($organizationId)
            ->value('organization_user.role');

        return is_string($role) && $role !== '' ? $role : null;
    }

    public function belongsToOrganization(Organization|string $organization): bool
    {
        return $this->roleInOrganization($organization) !== null;
    }

    public function hasWorkspacePermission(WorkspacePermission $permission, Organization|string $organization): bool
    {
        $organizationId = $organization instanceof Organization
            ? $organization->id
            : $organization;

        if ($organizationId === '' || ! $this->belongsToOrganization($organizationId)) {
            return false;
        }

        return $this->runWithPermissionTeam($organizationId, function () use ($permission): bool {
            try {
                return $this->hasPermissionTo($permission->value, RolePermissionSync::GUARD);
            } catch (PermissionDoesNotExist) {
                return false;
            }
        });
    }

    public function hasWorkspaceRole(OrganizationRole $role, Organization|string $organization): bool
    {
        $organizationId = $organization instanceof Organization
            ? $organization->id
            : $organization;

        if ($organizationId === '' || ! $this->belongsToOrganization($organizationId)) {
            return false;
        }

        return $this->runWithPermissionTeam(
            $organizationId,
            fn (): bool => $this->hasRole($role->value, RolePermissionSync::GUARD),
        );
    }

    public function isSuperAdmin(): bool
    {
        return (bool) $this->is_super_admin;
    }

    public function isActive(): bool
    {
        return (bool) ($this->is_active ?? true);
    }

    public function isOwnerOf(Organization|string $organization): bool
    {
        return $this->hasWorkspaceRole(OrganizationRole::Owner, $organization);
    }

    private function runWithPermissionTeam(string $organizationId, callable $callback): bool
    {
        $registrar = app(PermissionRegistrar::class);
        $previousTeamId = $registrar->getPermissionsTeamId();
        $switching = (string) ($previousTeamId ?? '') !== $organizationId;

        if ($switching) {
            $registrar->setPermissionsTeamId($organizationId);
            $this->unsetRelation('roles')->unsetRelation('permissions');
        }

        try {
            return (bool) $callback();
        } finally {
            if ($switching) {
                $registrar->setPermissionsTeamId($previousTeamId);
                $this->unsetRelation('roles')->unsetRelation('permissions');
            }
        }
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'is_super_admin' => 'boolean',
            'is_active' => 'boolean',
            'deactivated_at' => 'datetime',
            'last_seen_at' => 'datetime',
            'must_change_password' => 'boolean',
            'notification_preferences' => 'array',
            'password' => 'hashed',
            /* @chisel-2fa */
            'two_factor_confirmed_at' => 'datetime',
            /* @end-chisel-2fa */
        ];
    }
}
