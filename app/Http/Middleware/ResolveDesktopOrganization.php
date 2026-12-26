<?php

namespace App\Http\Middleware;

use App\Models\Organization;
use App\Models\User;
use App\Support\OrganizationContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Resolve and authorize the active organization for stateless Sanctum desktop API requests.
 */
class ResolveDesktopOrganization
{
    public function __construct(private OrganizationContext $context) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user instanceof User) {
            return response()->json(['message' => 'Unauthenticated.'], Response::HTTP_UNAUTHORIZED);
        }

        if (! $user->isActive()) {
            return response()->json(['message' => 'Your account has been deactivated.'], Response::HTTP_FORBIDDEN);
        }

        if (! $user->tokenCan('desktop:sync')) {
            return response()->json(['message' => 'This token is not authorized for desktop sync.'], Response::HTTP_FORBIDDEN);
        }

        $organizationId = $this->resolveOrganizationId($user);

        if ($organizationId === null || ! $user->belongsToOrganization($organizationId)) {
            return response()->json(['message' => 'An active organization membership is required.'], Response::HTTP_FORBIDDEN);
        }

        $organization = Organization::query()->find($organizationId);

        if ($organization === null || ! $organization->hasActiveAccess()) {
            return response()->json(['message' => 'An active organization membership is required.'], Response::HTTP_FORBIDDEN);
        }

        $this->context->set($organization->id);
        $user->unsetRelation('roles')->unsetRelation('permissions');

        try {
            return $next($request);
        } finally {
            $this->context->clear();
            $user->unsetRelation('roles')->unsetRelation('permissions');
        }
    }

    private function resolveOrganizationId(User $user): ?string
    {
        $accessToken = $user->currentAccessToken();
        $abilities = $accessToken->abilities;

        if (is_array($abilities)) {
            foreach ($abilities as $ability) {
                if (is_string($ability) && str_starts_with($ability, 'org:')) {
                    $orgId = substr($ability, 4);
                    if ($orgId !== '') {
                        return $orgId;
                    }
                }
            }
        }

        $fallbackOrganizationId = $user->organizations()
            ->orderBy('organization_user.created_at')
            ->orderBy('organizations.id')
            ->value('organizations.id');

        return is_string($fallbackOrganizationId) && $fallbackOrganizationId !== ''
            ? $fallbackOrganizationId
            : null;
    }
}
