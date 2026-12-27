<?php

namespace App\Http\Middleware;

use App\Services\ModuleAccessService;
use App\Support\WorkspaceOrganization;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Guard routes that require a specific Folix module to be entitled and enabled.
 * Usage: ->middleware('module:retail_inventory')
 */
class EnsureModuleEnabled
{
    public function __construct(
        private WorkspaceOrganization $workspace,
        private ModuleAccessService $modules,
    ) {}

    public function handle(Request $request, Closure $next, string $module): Response
    {
        $organization = $this->workspace->model();

        if ($organization === null || ! $this->modules->isActive($organization, $module)) {
            abort(403, 'This module is not enabled for your workspace.');
        }

        return $next($request);
    }
}
