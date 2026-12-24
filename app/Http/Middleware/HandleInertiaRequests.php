<?php

namespace App\Http\Middleware;

use App\Services\ImpersonationService;
use App\Services\WorkspaceNotificationService;
use App\Support\OrganizationContext;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\Request;
use Inertia\Middleware;
use Laravel\Fortify\Features;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that's loaded on the first page visit.
     *
     * @see https://inertiajs.com/server-side-setup#root-template
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determines the current asset version.
     *
     * @see https://inertiajs.com/asset-versioning
     */
    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * Define the props that are shared by default.
     *
     * @see https://inertiajs.com/shared-data
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        return [
            ...parent::share($request),
            'name' => config('app.name'),
            'auth' => [
                'user' => $request->user(),
            ],
            'canRegister' => fn (): bool => Features::enabled(Features::registration())
                && (bool) config('folix.allow_registration', true),
            'workspaceOrganization' => fn (): ?array => app(WorkspaceOrganization::class)->toInertiaProp($request->user()),
            'impersonation' => fn (): ?array => app(ImpersonationService::class)->contextForFrontend(),
            'notifications' => fn (): ?array => $this->resolveNotificationsProp($request),
            'sidebarOpen' => ! $request->hasCookie('sidebar_state') || $request->cookie('sidebar_state') === 'true',
        ];
    }

    /**
     * @return ?array{unread_count: int, recent: list<array<string, mixed>>}
     */
    private function resolveNotificationsProp(Request $request): ?array
    {
        $user = $request->user();

        if ($user === null || $request->is('intake/*', 'admin', 'admin/*')) {
            return null;
        }

        $organizationId = app(OrganizationContext::class)->id();

        if (! is_string($organizationId) || $organizationId === '') {
            return null;
        }

        $service = app(WorkspaceNotificationService::class);

        return [
            'unread_count' => $service->unreadCountForUser($user, $organizationId),
            'recent' => $service->recentForUser($user, $organizationId, 8),
        ];
    }
}
