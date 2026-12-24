<?php

namespace App\Http\Middleware;

use App\Support\WorkspaceOrganization;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureOrganizationOnboarded
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->routeIs('setup.*', 'admin.*', 'impersonation.*', 'logout', 'intake.*')) {
            return $next($request);
        }

        $organization = app(WorkspaceOrganization::class)->model();

        if ($organization !== null && ! $organization->isOnboarded()) {
            return to_route('setup.index');
        }

        return $next($request);
    }
}
