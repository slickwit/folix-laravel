<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Support\OrganizationContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Resolve the signed-in user's active organization for workspace routes.
 *
 * Uses the session's active organization when the user is still a member of it,
 * and otherwise falls back to the user's earliest membership. Users without a
 * membership get no context, so tenant-owned queries return no records.
 */
class ResolveWorkspaceOrganization
{
    public const SESSION_KEY = 'active_organization_id';

    public function __construct(private OrganizationContext $context) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user instanceof User) {
            $organizationId = $this->resolveOrganizationId($request, $user);

            if ($organizationId === null) {
                $request->session()->forget(self::SESSION_KEY);
                $this->context->clear();
            } else {
                $request->session()->put(self::SESSION_KEY, $organizationId);
                $this->context->set($organizationId);
            }

            $user->unsetRelation('roles')->unsetRelation('permissions');
        }

        try {
            return $next($request);
        } finally {
            $this->context->clear();

            if ($user instanceof User) {
                $user->unsetRelation('roles')->unsetRelation('permissions');
            }
        }
    }

    private function resolveOrganizationId(Request $request, User $user): ?string
    {
        $sessionOrganizationId = $request->session()->get(self::SESSION_KEY);

        if (is_string($sessionOrganizationId)
            && $user->organizations()->whereKey($sessionOrganizationId)->exists()) {
            return $sessionOrganizationId;
        }

        $fallbackOrganizationId = $user->organizations()
            ->orderBy('organization_user.created_at')
            ->orderBy('organizations.id')
            ->value('organizations.id');

        return is_string($fallbackOrganizationId) ? $fallbackOrganizationId : null;
    }
}
