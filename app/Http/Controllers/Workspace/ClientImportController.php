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

class ClientImportController extends Controller
{
    public function template(Request $request, WorkspaceOrganization $workspace, CsvImportService $service): StreamedResponse
    {
        $organization = $workspace->requireModel();
        $actor = $request->user();
        abort_unless($actor instanceof User && $actor->hasWorkspacePermission(WorkspacePermission::ClientsManage, $organization), 403);

        return $service->streamTemplate(
            'clients-import-template.csv',
            ['display_name', 'phone', 'email', 'notes'],
            [
                ['Juan Dela Cruz', '09171234567', 'juan@example.com', 'Walk-in referral'],
                ['Maria Clara Santos', '+63 918 555 0102', '', 'Prefers morning slots'],
            ],
        );
    }

    public function preview(Request $request, WorkspaceOrganization $workspace, CsvImportService $service): JsonResponse
    {
        $organization = $workspace->requireModel();
        $actor = $request->user();
        abort_unless($actor instanceof User && $actor->hasWorkspacePermission(WorkspacePermission::ClientsManage, $organization), 403);

        $validated = $request->validate([
            'file' => ['required', 'file', 'mimes:csv,txt', 'max:'.CsvImportService::MAX_FILE_KB],
        ]);

        return response()->json(
            $service->previewClients($validated['file'], $organization),
        );
    }

    public function store(Request $request, WorkspaceOrganization $workspace, CsvImportService $service): RedirectResponse
    {
        $organization = $workspace->requireModel();
        $actor = $request->user();
        abort_unless($actor instanceof User && $actor->hasWorkspacePermission(WorkspacePermission::ClientsManage, $organization), 403);

        $validated = $request->validate([
            'file' => ['required', 'file', 'mimes:csv,txt', 'max:'.CsvImportService::MAX_FILE_KB],
            'skip_duplicates' => ['nullable', 'boolean'],
        ]);

        $skipDuplicates = $request->has('skip_duplicates')
            ? $request->boolean('skip_duplicates')
            : true;

        $result = $service->importClients($validated['file'], $organization, $skipDuplicates, $actor);
        $labels = WorkspaceOrganization::labelsFor($organization);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Imported {$result['imported_count']} {$labels['clients']} ({$result['skipped_count']} skipped).",
        ]);

        return back();
    }
}
