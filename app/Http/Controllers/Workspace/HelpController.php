<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\WorkspaceDocumentationService;
use App\Support\WorkspaceOrganization;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;
use Illuminate\Http\Response as HttpResponse;
use Inertia\Inertia;
use Inertia\Response;

class HelpController extends Controller
{
    public function index(
        Request $request,
        WorkspaceOrganization $workspace,
        WorkspaceDocumentationService $docs,
    ): Response {
        $organization = $workspace->requireModel();
        $user = $request->user();
        $isOwner = $user instanceof User && $user->isOwnerOf($organization);

        return Inertia::render('workspace/help/index', [
            'docs' => $docs->buildForOrganization($organization, forOwner: true),
            'docs_version' => WorkspaceDocumentationService::DOCS_VERSION,
            'last_updated' => WorkspaceDocumentationService::LAST_UPDATED,
            'can_download_owner_guide' => $isOwner,
        ]);
    }

    public function staffPdf(
        WorkspaceOrganization $workspace,
        WorkspaceDocumentationService $docs,
    ): HttpResponse {
        $organization = $workspace->requireModel();
        $payload = $docs->buildForOrganization($organization, forOwner: false);

        $pdf = Pdf::loadView('pdf.staff-guidelines', [
            'docs' => $payload,
        ])->setPaper('a4');

        $versionSlug = strtolower(WorkspaceDocumentationService::DOCS_VERSION);

        return $pdf->download("folix-staff-guidelines-{$versionSlug}.pdf");
    }

    public function ownerPdf(
        Request $request,
        WorkspaceOrganization $workspace,
        WorkspaceDocumentationService $docs,
    ): HttpResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless($user instanceof User && $user->isOwnerOf($organization), 403);

        $payload = $docs->buildForOrganization($organization, forOwner: true);

        $pdf = Pdf::loadView('pdf.owner-guidelines', [
            'docs' => $payload,
        ])->setPaper('a4');

        $versionSlug = strtolower(WorkspaceDocumentationService::DOCS_VERSION);

        return $pdf->download("folix-owner-guidelines-{$versionSlug}.pdf");
    }
}
