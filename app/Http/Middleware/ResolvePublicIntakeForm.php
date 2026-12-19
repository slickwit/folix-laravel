<?php

namespace App\Http\Middleware;

use App\Models\IntakeForm;
use App\Support\OrganizationContext;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

/**
 * Resolve a public intake form from its opaque token and establish its organization context.
 *
 * Expects an `{intakeForm}` route parameter holding the form's public token. The resolved
 * form replaces the parameter, so controllers can type-hint IntakeForm. Unknown, malformed,
 * and never-published tokens return 404. Closed or expired forms still resolve, so the
 * page can explain that the form no longer accepts submissions.
 */
class ResolvePublicIntakeForm
{
    public const ROUTE_PARAMETER = 'intakeForm';

    public function __construct(private OrganizationContext $context) {}

    public function handle(Request $request, Closure $next): Response
    {
        $route = $request->route();
        $token = $route?->parameter(self::ROUTE_PARAMETER);

        if ($route === null || ! is_string($token) || ! Str::isUlid($token)) {
            abort(404);
        }

        // The token is the only tenant credential on this public route, so look it up
        // across organizations and then scope everything after it to the form's owner.
        $intakeForm = IntakeForm::query()
            ->withoutGlobalScope('organization')
            ->where('public_token', strtoupper($token))
            ->whereNotNull('published_at')
            ->first();

        if ($intakeForm === null) {
            abort(404);
        }

        $this->context->set($intakeForm->organization_id);
        $route->setParameter(self::ROUTE_PARAMETER, $intakeForm);

        try {
            return $next($request);
        } finally {
            $this->context->clear();
        }
    }
}
