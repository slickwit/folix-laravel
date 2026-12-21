<?php

use App\Http\Middleware\EnsureActiveOrganization;
use App\Http\Middleware\EnsureRegistrationEnabled;
use App\Http\Middleware\HandleAppearance;
use App\Http\Middleware\HandleInertiaRequests;
use App\Http\Middleware\ResolvePublicIntakeForm;
use App\Http\Middleware\ResolveWorkspaceOrganization;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Middleware\AddLinkHeadersForPreloadedAssets;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\SubstituteBindings;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->encryptCookies(except: ['appearance', 'sidebar_state']);

        $middleware->web(append: [
            EnsureRegistrationEnabled::class,
            HandleAppearance::class,
            HandleInertiaRequests::class,
            AddLinkHeadersForPreloadedAssets::class,
        ]);

        $middleware->alias([
            'organization' => ResolveWorkspaceOrganization::class,
            'organization.active' => EnsureActiveOrganization::class,
            'intake.form' => ResolvePublicIntakeForm::class,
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
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
