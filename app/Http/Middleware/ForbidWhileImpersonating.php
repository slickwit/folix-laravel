<?php

namespace App\Http\Middleware;

use App\Services\ImpersonationService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Blocks high-risk account security mutations and direct /admin access while viewing as another user.
 */
class ForbidWhileImpersonating
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! app(ImpersonationService::class)->isImpersonating()) {
            return $next($request);
        }

        if ($request->is('admin', 'admin/*') || $request->routeIs('admin.*')) {
            abort(403, 'Exit View As before accessing Super Admin.');
        }

        if ($this->isForbiddenAccountMutation($request)) {
            abort(403, 'Sensitive account security changes are disabled while viewing as another user.');
        }

        return $next($request);
    }

    private function isForbiddenAccountMutation(Request $request): bool
    {
        if ($request->routeIs(
            'user-password.update',
            'profile.destroy',
            'two-factor.enable',
            'two-factor.disable',
            'two-factor.confirm',
            'two-factor.regenerate-recovery-codes',
            'passkey.store',
            'passkey.destroy',
        )) {
            return true;
        }

        if ($request->is('settings/password') && in_array($request->method(), ['PUT', 'PATCH', 'POST'], true)) {
            return true;
        }

        if ($request->is('settings/profile') && $request->isMethod('DELETE')) {
            return true;
        }

        if (! $request->isMethodSafe() && $request->is(
            'user/two-factor-authentication',
            'user/confirmed-two-factor-authentication',
            'user/two-factor-recovery-codes',
            'user/passkeys',
            'user/passkeys/*',
        )) {
            return true;
        }

        return false;
    }
}
