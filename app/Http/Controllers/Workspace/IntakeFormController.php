<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\UpdateIntakeFormRequest;
use App\Models\IntakeForm;
use App\Models\IntakeFormVersion;
use App\Support\AuditLog;
use App\Support\IntakeQrCode;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Inertia\Response;
use LogicException;

class IntakeFormController extends Controller
{
    public function index(Request $request, WorkspaceOrganization $workspace): Response
    {
        $workspace->requireModel();
        Gate::authorize('viewAny', IntakeForm::class);

        $forms = IntakeForm::query()
            ->withCount('intakeSubmissions')
            ->with([
                'versions' => static function ($query): void {
                    $query->withCount('submissions')->orderByDesc('version_number');
                },
            ])
            ->orderByRaw("case status when 'published' then 0 when 'draft' then 1 else 2 end")
            ->orderByDesc('published_at')
            ->orderByDesc('updated_at')
            ->get();

        $requestedFormId = trim($request->string('form')->toString());
        $activeForm = $requestedFormId !== ''
            ? $forms->firstWhere('id', $requestedFormId) ?? $forms->first()
            : $forms->first();

        return Inertia::render('workspace/intake-forms/index', [
            'forms' => $forms->map(fn (IntakeForm $form): array => $this->serializeFormListItem($form))->values()->all(),
            'activeForm' => $activeForm instanceof IntakeForm ? $this->serializeFormDetail($activeForm) : null,
        ]);
    }

    public function store(WorkspaceOrganization $workspace): RedirectResponse
    {
        $organization = $workspace->requireModel();
        Gate::authorize('create', IntakeForm::class);
        $labels = WorkspaceOrganization::labelsFor($organization);

        $form = IntakeForm::query()->create([
            'name' => $labels['intakeForm'],
            'definition' => [
                'sections' => [
                    [
                        'key' => 'contact',
                        'title' => 'Contact information',
                        'fields' => [
                            [
                                'key' => 'full_name',
                                'type' => 'text',
                                'label' => 'Full name',
                                'required' => true,
                                'maps_to' => 'client.display_name',
                            ],
                            [
                                'key' => 'mobile_number',
                                'type' => 'tel',
                                'label' => 'Mobile number',
                                'required' => true,
                                'maps_to' => 'client.phone',
                            ],
                            [
                                'key' => 'email',
                                'type' => 'email',
                                'label' => 'Email',
                                'required' => false,
                                'maps_to' => 'client.email',
                            ],
                            [
                                'key' => 'notes',
                                'type' => 'textarea',
                                'label' => 'Reason for visit',
                                'required' => false,
                            ],
                        ],
                    ],
                ],
            ],
            'consent_config' => [
                'title' => UpdateIntakeFormRequest::DEFAULT_CONSENT_TITLE,
                'text' => 'In accordance with the Data Privacy Act of 2012 (Republic Act No. 10173), I consent to this organization collecting, using, and storing my personal information for my visit, service records, and appointment updates. I understand that I may access and correct my information or withdraw this consent, subject to records required by law. I certify that the information I have provided is true and complete.',
                'required' => true,
                'signature_required' => true,
            ],
        ]);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Draft intake form created.',
        ]);

        return to_route('workspace.intake-forms.index', ['form' => $form->id]);
    }

    public function update(UpdateIntakeFormRequest $request, IntakeForm $intakeForm): RedirectResponse
    {
        $publishedVersion = DB::transaction(function () use ($request, $intakeForm): ?IntakeFormVersion {
            $intakeForm->update([
                'name' => trim((string) $request->validated('name')),
                'definition' => $request->normalizedDefinition(),
                'consent_config' => $request->normalizedConsentConfig(),
            ]);

            if ($request->shouldPublish()) {
                return $intakeForm->publish();
            }

            return null;
        });

        if ($publishedVersion !== null) {
            AuditLog::record(
                'intake',
                'published',
                "Published intake form {$intakeForm->name} v{$publishedVersion->version_number}.",
                $intakeForm,
                [
                    'version_number' => $publishedVersion->version_number,
                    'version_id' => $publishedVersion->id,
                ],
            );
        }

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $publishedVersion !== null
                ? "Published version {$publishedVersion->version_number}. Your public link and QR code remain unchanged."
                : 'Draft changes saved.',
        ]);

        return to_route('workspace.intake-forms.index', ['form' => $intakeForm->id]);
    }

    public function publish(IntakeForm $intakeForm): RedirectResponse
    {
        Gate::authorize('publish', $intakeForm);

        try {
            $version = $intakeForm->publish();
        } catch (LogicException $exception) {
            return back()->withErrors(['status' => $exception->getMessage()]);
        }

        AuditLog::record(
            'intake',
            'published',
            "Published intake form {$intakeForm->name} v{$version->version_number}.",
            $intakeForm,
            [
                'version_number' => $version->version_number,
                'version_id' => $version->id,
            ],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Published version {$version->version_number}.",
        ]);

        return to_route('workspace.intake-forms.index', ['form' => $intakeForm->id]);
    }

    public function close(IntakeForm $intakeForm): RedirectResponse
    {
        Gate::authorize('close', $intakeForm);

        $intakeForm->close();

        AuditLog::record(
            'intake',
            'closed',
            "Closed intake form {$intakeForm->name}.",
            $intakeForm,
        );

        Inertia::flash('toast', [
            'type' => 'info',
            'message' => 'Form closed. New visitors will see a closed notice while past submissions remain intact.',
        ]);

        return to_route('workspace.intake-forms.index', ['form' => $intakeForm->id]);
    }

    public function reopen(IntakeForm $intakeForm): RedirectResponse
    {
        Gate::authorize('reopen', $intakeForm);

        try {
            $intakeForm->reopen();
        } catch (LogicException $exception) {
            return back()->withErrors(['status' => $exception->getMessage()]);
        }

        AuditLog::record(
            'intake',
            'reopened',
            "Reopened intake form {$intakeForm->name}.",
            $intakeForm,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Form reopened. Your existing public link and QR code are active again.',
        ]);

        return to_route('workspace.intake-forms.index', ['form' => $intakeForm->id]);
    }

    /**
     * @return array{id: string, name: string, status: string, currentVersionNumber: ?int, totalSubmissionsCount: int, isAcceptingSubmissions: bool}
     */
    private function serializeFormListItem(IntakeForm $form): array
    {
        $latestVersion = $form->versions->first();

        return [
            'id' => $form->id,
            'name' => $form->name,
            'status' => $form->status,
            'currentVersionNumber' => $latestVersion?->version_number,
            'totalSubmissionsCount' => (int) ($form->getAttribute('intake_submissions_count') ?? 0),
            'isAcceptingSubmissions' => $form->isAcceptingSubmissions(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeFormDetail(IntakeForm $form): array
    {
        $latestVersion = $form->versions->first();
        $publicIntakeUrl = route('intake.show', $form);
        $isExpired = $form->expires_at !== null && ! $form->expires_at->isFuture();

        return [
            'id' => $form->id,
            'name' => $form->name,
            'status' => $form->status,
            'publicToken' => $form->public_token,
            'publicIntakeUrl' => $publicIntakeUrl,
            'publicIntakeQrSvg' => IntakeQrCode::svg($publicIntakeUrl),
            'isAcceptingSubmissions' => $form->isAcceptingSubmissions(),
            'isExpired' => $isExpired,
            'publishedAt' => $form->published_at?->toIso8601String(),
            'expiresAt' => $form->expires_at?->toIso8601String(),
            'currentVersionNumber' => $latestVersion?->version_number,
            'totalSubmissionsCount' => (int) ($form->getAttribute('intake_submissions_count') ?? 0),
            'definition' => $this->serializeDefinition($form->definition),
            'consentConfig' => $this->serializeConsentConfig($form->consent_config),
            'versions' => $form->versions->map(fn (IntakeFormVersion $version): array => $this->serializeVersion($version))->values()->all(),
        ];
    }

    /**
     * @return array{id: string, versionNumber: int, name: string, publishedAt: ?string, submissionsCount: int, fieldCount: int, definition: array{sections: list<array<string, mixed>>}, consentConfig: ?array{title: string, text: string, required: bool, signatureRequired: bool}}
     */
    private function serializeVersion(IntakeFormVersion $version): array
    {
        $definition = $this->serializeDefinition($version->definition);
        $fieldCount = 0;

        foreach ($definition['sections'] as $section) {
            $fields = $section['fields'] ?? [];
            $fieldCount += is_array($fields) ? count($fields) : 0;
        }

        return [
            'id' => $version->id,
            'versionNumber' => $version->version_number,
            'name' => $version->name,
            'publishedAt' => $version->published_at->toIso8601String(),
            'submissionsCount' => (int) ($version->getAttribute('submissions_count') ?? 0),
            'fieldCount' => $fieldCount,
            'definition' => $definition,
            'consentConfig' => $this->serializeConsentConfig($version->consent_config),
        ];
    }

    /**
     * @param  ?array<string, mixed>  $definition
     * @return array{sections: list<array<string, mixed>>}
     */
    private function serializeDefinition(?array $definition): array
    {
        $rawSections = is_array($definition['sections'] ?? null) ? $definition['sections'] : [];
        $sections = [];

        foreach ($rawSections as $section) {
            if (! is_array($section) || ! is_string($section['key'] ?? null)) {
                continue;
            }

            $fields = [];
            $rawFields = is_array($section['fields'] ?? null) ? $section['fields'] : [];

            foreach ($rawFields as $field) {
                if (! is_array($field) || ! is_string($field['key'] ?? null)) {
                    continue;
                }

                $fields[] = $field;
            }

            $serialized = [
                'key' => $section['key'],
                'title' => is_string($section['title'] ?? null) ? $section['title'] : $section['key'],
                'fields' => $fields,
            ];

            if (is_string($section['description'] ?? null) && trim($section['description']) !== '') {
                $serialized['description'] = $section['description'];
            }

            $sections[] = $serialized;
        }

        return ['sections' => $sections];
    }

    /**
     * @param  ?array<string, mixed>  $consent
     * @return ?array{title: string, text: string, required: bool, signatureRequired: bool}
     */
    private function serializeConsentConfig(?array $consent): ?array
    {
        if ($consent === null || ! is_string($consent['text'] ?? null) || trim($consent['text']) === '') {
            return null;
        }

        $title = is_string($consent['title'] ?? null) && trim($consent['title']) !== ''
            ? trim($consent['title'])
            : UpdateIntakeFormRequest::DEFAULT_CONSENT_TITLE;

        return [
            'title' => $title,
            'text' => $consent['text'],
            'required' => (bool) ($consent['required'] ?? false),
            'signatureRequired' => (bool) ($consent['signature_required'] ?? false),
        ];
    }
}
