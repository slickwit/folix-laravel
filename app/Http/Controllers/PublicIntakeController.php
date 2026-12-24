<?php

namespace App\Http\Controllers;

use App\Http\Requests\SubmitPublicIntakeRequest;
use App\Models\IntakeForm;
use App\Models\IntakeFormVersion;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Services\ScheduledAlertDispatchService;
use App\Support\AuditLog;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Throwable;

class PublicIntakeController extends Controller
{
    public const CHECKED_IN_FLASH_KEY = 'intake_checked_in';

    public function show(Request $request, IntakeForm $intakeForm): Response
    {
        $organization = Organization::query()->with('media')->findOrFail($intakeForm->organization_id);
        $publishedVersion = $intakeForm->publishedVersion()->first();
        $isExpired = $intakeForm->expires_at !== null && ! $intakeForm->expires_at->isFuture();
        $subscriptionInactive = ! $organization->hasActiveAccess();
        $isOpen = ! $subscriptionInactive
            && $intakeForm->isAcceptingSubmissions()
            && $publishedVersion instanceof IntakeFormVersion;

        $checkedIn = $request->session()->get(self::CHECKED_IN_FLASH_KEY);

        return Inertia::render('intake/show', [
            'organization' => $this->serializeOrganization($organization),
            'form' => [
                'name' => $intakeForm->name,
                'publicToken' => $intakeForm->public_token,
                'isOpen' => $isOpen,
                'unavailableReason' => $isOpen
                    ? null
                    : ($subscriptionInactive ? 'subscription_inactive' : ($isExpired ? 'expired' : 'closed')),
            ],
            'version' => $isOpen
                ? $this->serializeVersion($publishedVersion)
                : null,
            'checkedIn' => is_array($checkedIn) && ($checkedIn['publicToken'] ?? null) === $intakeForm->public_token
                ? [
                    'respondentName' => is_string($checkedIn['respondentName'] ?? null) ? $checkedIn['respondentName'] : null,
                    'submittedAt' => is_string($checkedIn['submittedAt'] ?? null) ? $checkedIn['submittedAt'] : null,
                ]
                : null,
        ]);
    }

    public function store(SubmitPublicIntakeRequest $request, IntakeForm $intakeForm): RedirectResponse
    {
        $organization = Organization::query()->with('media')->findOrFail($intakeForm->organization_id);

        if (! $organization->hasActiveAccess()) {
            abort(403, 'This form is temporarily unavailable.');
        }

        $version = $request->formVersion();
        $answers = $request->validatedAnswers();
        $consented = (bool) $request->boolean('consented');
        $sanitizedPng = $request->sanitizedSignaturePng();
        $signatureDisk = $this->signatureDisk();
        $fileName = null;
        $signaturePath = null;
        $attachedMedia = null;

        if ($sanitizedPng !== null) {
            $fileName = strtolower((string) Str::ulid()).'.png';
            $signaturePath = "signatures/{$intakeForm->organization_id}/{$fileName}";
        }

        try {
            $signerName = $request->validated('signer_name');
            $signerRelationship = $request->validated('signer_relationship');

            $submission = DB::transaction(function () use (
                $intakeForm,
                $version,
                $answers,
                $consented,
                $sanitizedPng,
                $fileName,
                $signaturePath,
                $signatureDisk,
                $signerName,
                $signerRelationship,
                &$attachedMedia,
            ): IntakeSubmission {
                $created = $intakeForm->submit($version, [
                    'answers' => $answers,
                    'consented_at' => $consented ? now() : null,
                    'signature_path' => $signaturePath,
                    'signer_name' => is_string($signerName) && trim($signerName) !== '' ? trim($signerName) : null,
                    'signer_relationship' => is_string($signerRelationship) && trim($signerRelationship) !== '' ? trim($signerRelationship) : null,
                ]);

                if ($sanitizedPng !== null) {
                    $tmpDir = storage_path('app/private/tmp');
                    File::ensureDirectoryExists($tmpDir);
                    $tmpPath = $tmpDir.DIRECTORY_SEPARATOR.'sig_'.strtolower((string) Str::ulid()).'.png';
                    File::put($tmpPath, $sanitizedPng);

                    try {
                        $attachedMedia = $created
                            ->addMedia($tmpPath)
                            ->usingFileName((string) $fileName)
                            ->usingName('Signature')
                            ->withCustomProperties(['organization_id' => $intakeForm->organization_id])
                            ->toMediaCollection(IntakeSubmission::MEDIA_COLLECTION_SIGNATURES, $signatureDisk);
                    } finally {
                        if (is_file($tmpPath)) {
                            @unlink($tmpPath);
                        }
                    }
                }

                return $created;
            });
        } catch (Throwable $exception) {
            if ($attachedMedia instanceof Media) {
                $attachedMedia->delete();
            }

            throw $exception;
        }

        $respondentName = $this->resolveRespondentName($version, $answers, $submission->signer_name);

        $request->session()->flash(self::CHECKED_IN_FLASH_KEY, [
            'publicToken' => $intakeForm->public_token,
            'respondentName' => $respondentName,
            'submittedAt' => $submission->submitted_at->toIso8601String(),
        ]);

        AuditLog::record(
            'intake',
            'submitted',
            "Public intake submitted for {$intakeForm->name} (v{$version->version_number}).",
            $submission,
            [
                'intake_form_id' => $intakeForm->id,
                'version_number' => $version->version_number,
                'has_signature' => $sanitizedPng !== null,
                'consented' => $consented,
            ],
            anonymous: true,
        );

        try {
            app(ScheduledAlertDispatchService::class)->notifyIntakeSubmitted(
                $organization,
                $intakeForm,
                $submission,
                $respondentName,
            );
        } catch (Throwable $exception) {
            report($exception);
        }

        return to_route('intake.show', ['intakeForm' => $intakeForm->public_token]);
    }

    /**
     * @return array{name: string, slogan: ?string, contactEmail: ?string, displaySettings: array{show_slogan_on_intake: bool, show_slogan_on_qr: bool, show_slogan_on_prints: bool, show_slogan_in_sidebar: bool}, logoUrl: ?string, logoThumbUrl: ?string, logoHeaderUrl: ?string, address: ?string, phone: ?string, labels: array{organization: string, client: string}}
     */
    private function serializeOrganization(Organization $organization): array
    {
        $metadata = is_array($organization->metadata) ? $organization->metadata : [];
        $labels = is_array($metadata['labels'] ?? null) ? $metadata['labels'] : [];

        return [
            'name' => $organization->name,
            'slogan' => $organization->slogan,
            'contactEmail' => $organization->contact_email,
            'displaySettings' => $organization->resolvedDisplaySettings(),
            'logoUrl' => $organization->logoUrl(),
            'logoThumbUrl' => $organization->logoThumbUrl(),
            'logoHeaderUrl' => $organization->logoHeaderUrl(),
            'address' => $organization->resolvedAddress(),
            'phone' => $organization->resolvedPhone(),
            'labels' => [
                'organization' => is_string($labels['organization'] ?? null) && $labels['organization'] !== ''
                    ? $labels['organization']
                    : 'Organization',
                'client' => is_string($labels['client'] ?? null) && $labels['client'] !== ''
                    ? $labels['client']
                    : 'Client',
            ],
        ];
    }

    /**
     * @return array{id: string, versionNumber: int, name: string, sections: list<array<string, mixed>>, consent: ?array{title: string, text: string, required: bool, signatureRequired: bool}}
     */
    private function serializeVersion(IntakeFormVersion $version): array
    {
        $definition = $version->definition;
        $rawSections = is_array($definition['sections'] ?? null) ? $definition['sections'] : [];
        $sections = [];

        foreach ($rawSections as $section) {
            if (is_array($section) && is_string($section['key'] ?? null)) {
                $sections[] = $section;
            }
        }

        $consent = $version->consent_config;
        $consentTitle = is_string($consent['title'] ?? null) && trim($consent['title']) !== ''
            ? trim($consent['title'])
            : 'Consent & Authorization';
        $consentText = is_string($consent['text'] ?? null) ? trim($consent['text']) : '';

        return [
            'id' => $version->id,
            'versionNumber' => $version->version_number,
            'name' => $version->name,
            'sections' => $sections,
            'consent' => $consent !== null && $consentText !== '' ? [
                'title' => $consentTitle,
                'text' => $consentText,
                'required' => (bool) ($consent['required'] ?? false),
                'signatureRequired' => (bool) ($consent['signature_required'] ?? false),
            ] : null,
        ];
    }

    /**
     * @param  array<string, mixed>  $answers
     */
    private function resolveRespondentName(IntakeFormVersion $version, array $answers, ?string $fallbackSignerName): ?string
    {
        $definition = $version->definition;
        $sections = is_array($definition['sections'] ?? null) ? $definition['sections'] : [];

        foreach ($sections as $section) {
            if (! is_array($section) || ! is_array($section['fields'] ?? null)) {
                continue;
            }

            foreach ($section['fields'] as $field) {
                if (is_array($field) && ($field['maps_to'] ?? null) === 'client.display_name') {
                    $key = $field['key'] ?? null;
                    $candidate = is_string($key) ? ($answers[$key] ?? null) : null;

                    if (is_string($candidate) && trim($candidate) !== '') {
                        return trim($candidate);
                    }
                }
            }
        }

        return is_string($fallbackSignerName) && trim($fallbackSignerName) !== ''
            ? trim($fallbackSignerName)
            : null;
    }

    private function signatureDisk(): string
    {
        return (string) config('folix.signatures_disk', 'local');
    }
}
