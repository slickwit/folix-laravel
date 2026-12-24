<?php

namespace App\Http\Middleware;

use App\Support\WorkspaceOrganization;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureActiveSubscription
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->routeIs(
            'admin.*',
            'impersonation.*',
            'setup.*',
            'subscription.expired',
            'profile.*',
            'user-password.*',
            'logout',
            'intake.*',
        )) {
            return $next($request);
        }

        $organization = app(WorkspaceOrganization::class)->model();

        if ($organization === null) {
            return $next($request);
        }

        if ($organization->hasActiveAccess()) {
            return $next($request);
        }

        if ($request->expectsJson() || $request->is('workspace/clients/search')) {
            return response()->json([
                'message' => 'Your workspace trial or subscription has expired.',
                'status' => $organization->effectiveSubscriptionStatus(),
            ], 402);
        }

        return to_route('subscription.expired');
    }
}
