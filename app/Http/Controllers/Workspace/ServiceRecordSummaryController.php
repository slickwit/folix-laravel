<?php

namespace App\Http\Controllers\Workspace;

use App\Enums\WorkspacePermission;
use App\Http\Controllers\Controller;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Services\ServiceRecordSummaryService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;

class ServiceRecordSummaryController extends Controller
{
    public function send(
        Request $request,
        WorkspaceOrganization $workspace,
        ServiceRecord $serviceRecord,
        ServiceRecordSummaryService $summaryService,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $actor = $request->user();
        abort_unless(
            $actor instanceof User && $actor->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $organization),
            403,
        );

        $validated = $request->validate([
            'recipient_email' => ['required', 'email', 'max:255'],
            'include_detailed_notes' => ['nullable', 'boolean'],
            'save_email_to_client' => ['nullable', 'boolean'],
            'custom_message' => ['nullable', 'string', 'max:500'],
        ]);

        $summaryService->sendEmail(
            organization: $organization,
            record: $serviceRecord,
            recipientEmail: (string) $validated['recipient_email'],
            includeDetailedNotes: (bool) ($validated['include_detailed_notes'] ?? false),
            saveEmailToClient: (bool) ($validated['save_email_to_client'] ?? false),
            customMessage: isset($validated['custom_message']) ? (string) $validated['custom_message'] : null,
            actor: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Visit summary sent via email.',
        ]);

        return back();
    }

    public function markShared(
        Request $request,
        WorkspaceOrganization $workspace,
        ServiceRecord $serviceRecord,
        ServiceRecordSummaryService $summaryService,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $actor = $request->user();
        abort_unless(
            $actor instanceof User && $actor->hasWorkspacePermission(WorkspacePermission::ServiceRecordsManage, $organization),
            403,
        );

        $validated = $request->validate([
            'include_detailed_notes' => ['nullable', 'boolean'],
        ]);

        $summaryService->markShared(
            record: $serviceRecord,
            includeDetailedNotes: (bool) ($validated['include_detailed_notes'] ?? false),
            actor: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Summary copied and logged as shared.',
        ]);

        return back();
    }
}
