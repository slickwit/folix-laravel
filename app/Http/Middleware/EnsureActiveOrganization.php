<?php

namespace App\Http\Middleware;

use App\Support\OrganizationContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Require a resolved organization context before entering workspace routes.
 */
class EnsureActiveOrganization
{
    public function __construct(private OrganizationContext $context) {}

    public function handle(Request $request, Closure $next): Response
    {
        if ($this->context->id() === null) {
            abort(403, 'An active organization membership is required.');
        }

        return $next($request);
    }
}
