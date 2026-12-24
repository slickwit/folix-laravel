<?php

namespace App\Http\Middleware;

use App\Services\ImpersonationService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureSuperAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user === null) {
            return redirect()->guest(route('login'));
        }

        if (app(ImpersonationService::class)->isImpersonating()) {
            abort(403, 'Exit View As before accessing Super Admin.');
        }

        if (! $user->isSuperAdmin()) {
            abort(403, 'Super admin access is required.');
        }

        return $next($request);
    }
}
