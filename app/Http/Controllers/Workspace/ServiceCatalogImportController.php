<?php

namespace App\Http\Controllers\Workspace;

use App\Enums\WorkspacePermission;
use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\CsvImportService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ServiceCatalogImportController extends Controller
{
    public function template(Request $request, WorkspaceOrganization $workspace, CsvImportService $service): StreamedResponse
    {
        $organization = $workspace->requireModel();
        $actor = $request->user();
        abort_unless($actor instanceof User && $actor->hasWorkspacePermission(WorkspacePermission::ServiceCatalogManage, $organization), 403);

        return $service->streamTemplate(
            'service-catalog-import-template.csv',
            ['name', 'category', 'default_price', 'default_duration_minutes', 'description'],
            [
                ['Oral Prophylaxis', 'Preventive', '1200.00', '45', 'Standard cleaning and polishing'],
                ['Composite Restoration', 'Restorative', '1500.00', '60', 'Tooth-colored filling'],
            ],
        );
    }

    public function preview(Request $request, WorkspaceOrganization $workspace, CsvImportService $service): JsonResponse
    {
        $organization = $workspace->requireModel();
        $actor = $request->user();
        abort_unless($actor instanceof User && $actor->hasWorkspacePermission(WorkspacePermission::ServiceCatalogManage, $organization), 403);

        $validated = $request->validate([
            'file' => ['required', 'file', 'mimes:csv,txt', 'max:'.CsvImportService::MAX_FILE_KB],
        ]);

        return response()->json(
            $service->previewServiceCatalog($validated['file'], $organization),
        );
    }

    public function store(Request $request, WorkspaceOrganization $workspace, CsvImportService $service): RedirectResponse
    {
        $organization = $workspace->requireModel();
        $actor = $request->user();
        abort_unless($actor instanceof User && $actor->hasWorkspacePermission(WorkspacePermission::ServiceCatalogManage, $organization), 403);

        $validated = $request->validate([
            'file' => ['required', 'file', 'mimes:csv,txt', 'max:'.CsvImportService::MAX_FILE_KB],
            'skip_duplicates' => ['nullable', 'boolean'],
        ]);

        $skipDuplicates = $request->has('skip_duplicates')
            ? $request->boolean('skip_duplicates')
            : true;

        $result = $service->importServiceCatalog($validated['file'], $organization, $skipDuplicates, $actor);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Imported {$result['imported_count']} catalog service(s) ({$result['skipped_count']} skipped).",
        ]);

        return back();
    }
}
