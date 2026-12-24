<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\IntakeSubmission;
use App\Support\AuditLog;
use App\Support\IntakeSubmissionPresenter;
use App\Support\WorkspaceOrganization;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;

class IntakeSubmissionPrintController extends Controller
{
    public function show(WorkspaceOrganization $workspace, IntakeSubmission $intakeSubmission): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('print', $intakeSubmission);

        $intakeSubmission->load([
            'formVersion',
            'intakeForm:id,name',
            'client:id,display_name,phone,email',
            'media',
        ]);

        $presented = IntakeSubmissionPresenter::toArray($intakeSubmission);

        AuditLog::record(
            'intake',
            'printed',
            'Opened print view for intake submission.',
            $intakeSubmission,
            [
                'version_number' => $intakeSubmission->formVersion?->version_number,
            ],
        );
        $timezone = $organization->timezone;
        $metadata = is_array($organization->metadata) ? $organization->metadata : [];
        $client = $intakeSubmission->client;

        return Inertia::render('workspace/print/intake-submission', [
            'organization' => [
                'name' => $organization->name,
                'slogan' => $organization->slogan,
                'contactEmail' => $organization->contact_email,
                'displaySettings' => $organization->resolvedDisplaySettings(),
                'logoUrl' => $organization->logoUrl(),
                'address' => $organization->resolvedAddress(),
                'phone' => $organization->resolvedPhone(),
                'labels' => WorkspaceOrganization::labelsFor($organization),
            ],
            'client' => $client !== null ? [
                'id' => $client->id,
                'displayName' => $client->display_name,
                'phone' => $client->phone,
                'email' => $client->email,
            ] : null,
            'submission' => [
                ...$presented,
                'submittedAtFormatted' => $intakeSubmission->submitted_at->setTimezone($timezone)->format('M j, Y, g:i A'),
                'consentedAtFormatted' => $intakeSubmission->consented_at?->setTimezone($timezone)->format('M j, Y, g:i A'),
                'timezone' => $timezone,
                'signatureUrl' => ($presented['hasSignatureImage'] ?? false)
                    ? route('workspace.intake-submissions.signature', $intakeSubmission)
                    : null,
            ],
            'backUrl' => $client !== null
                ? route('workspace.clients.show', $client)
                : route('workspace.clients.index'),
        ]);
    }
}
