<?php

use App\Http\Middleware\EnsureActiveOrganization;
use App\Http\Middleware\EnsureActiveSubscription;
use App\Http\Middleware\EnsureModuleEnabled;
use App\Http\Middleware\EnsureOrganizationOnboarded;
use App\Http\Middleware\EnsureRegistrationEnabled;
use App\Http\Middleware\EnsureSuperAdmin;
use App\Http\Middleware\EnsureUserIsActive;
use App\Http\Middleware\ForbidWhileImpersonating;
use App\Http\Middleware\HandleAppearance;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\HandlePublicTrialCors;
use App\Http\Middleware\ResolveDesktopOrganization;
use App\Http\Middleware\ResolvePublicIntakeForm;
use App\Http\Middleware\ResolveWorkspaceOrganization;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\SubstituteBindings;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\Response;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->trustProxies(at: '*')->encryptCookies(except: ['appearance', 'sidebar_state']);

        $middleware->web(append: [
            EnsureRegistrationEnabled::class,
            EnsureUserIsActive::class,
            ForbidWhileImpersonating::class,
            HandleAppearance::class,
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
        ]);

        $middleware->alias([
            'organization' => ResolveWorkspaceOrganization::class,
            'organization.active' => EnsureActiveOrganization::class,
            'organization.onboarded' => EnsureOrganizationOnboarded::class,
            'subscription.active' => EnsureActiveSubscription::class,
            'module' => EnsureModuleEnabled::class,
            'super-admin' => EnsureSuperAdmin::class,
            'forbid.impersonating' => ForbidWhileImpersonating::class,
            'intake.form' => ResolvePublicIntakeForm::class,
            'desktop.organization' => ResolveDesktopOrganization::class,
            'public.trial.cors' => HandlePublicTrialCors::class,
        ]);

        // Establish the organization context before route model binding queries tenant-owned models.
        $middleware->prependToPriorityList(
            before: SubstituteBindings::class,
            prepend: EnsureActiveOrganization::class,
        );
        $middleware->prependToPriorityList(
            before: EnsureActiveOrganization::class,
            prepend: ResolveWorkspaceOrganization::class,
        );
        $middleware->prependToPriorityList(
            before: SubstituteBindings::class,
            prepend: ResolvePublicIntakeForm::class,
        );
        $middleware->prependToPriorityList(
            before: SubstituteBindings::class,
            prepend: ResolveDesktopOrganization::class,
        );
        $middleware->prependToPriorityList(
            before: ThrottleRequests::class,
            prepend: HandlePublicTrialCors::class,
        );
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        $exceptions->respond(function (Response $response, Throwable $exception, Request $request): Response {
            $status = $response->getStatusCode();

            if (! in_array($status, [403, 404, 500, 503], true)) {
                return $response;
            }

            if ($request->is('api/*') || $request->expectsJson()) {
                return $response;
            }

            $shouldRenderBranded = ! app()->hasDebugModeEnabled()
                || (app()->runningUnitTests() && in_array($status, [403, 404], true));

            if (! $shouldRenderBranded) {
                return $response;
            }

            return Inertia::render('error', ['status' => $status])
                ->toResponse($request)
                ->setStatusCode($status);
        });
    })->create();
