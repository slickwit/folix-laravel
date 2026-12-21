<?php

namespace Tests\Feature\Http\Controllers;

use App\Models\IntakeForm;
use App\Models\IntakeFormVersion;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class PublicIntakeControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_renders_published_intake_form_with_dynamic_preset_labels_and_consent_config(): void
    {
        $organization = Organization::factory()->create(['name' => 'Ngiti Dental Clinic']);
        $form = app(DentalPreset::class)->applyTo($organization);
        $version = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): IntakeFormVersion => $form->publish(),
        );

        $response = $this->get(route('intake.show', $form));

        $response->assertOk()->assertInertia(
            fn (AssertableInertia $page) => $page
                ->component('Intake/Show')
                ->where('organization.name', 'Ngiti Dental Clinic')
                ->where('organization.labels.client', 'Patient')
                ->where('form.isOpen', true)
                ->where('form.unavailableReason', null)
                ->where('version.id', $version->id)
                ->where('version.consent.required', true)
                ->where('version.consent.signatureRequired', true)
                ->where('checkedIn', null),
        );
        $this->assertNull(app(OrganizationContext::class)->id());
    }

    public function test_valid_submission_stores_private_signature_snapshots_consent_and_shows_confirmation(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        $organization = Organization::factory()->create(['name' => 'Ngiti Dental Clinic']);
        $form = app(DentalPreset::class)->applyTo($organization);
        $version = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): IntakeFormVersion => $form->publish(),
        );

        $postResponse = $this->post(route('intake.store', $form), [
            'form_version_id' => $version->id,
            'answers' => $this->validDentalAnswers(),
            'consented' => true,
            'signer_name' => 'Elena Morales',
            'signer_relationship' => 'self',
            'signature_data' => $this->sampleSignatureDataUrl(),
        ]);

        $postResponse->assertRedirect(route('intake.show', $form));

        $submission = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): IntakeSubmission => IntakeSubmission::query()->sole(),
        );

        $this->assertNull($submission->client_id);
        $this->assertSame($version->id, $submission->form_version_id);
        $this->assertSame('Elena Morales', $submission->signer_name);
        $this->assertSame('self', $submission->signer_relationship);
        $this->assertNotNull($submission->consented_at);
        $this->assertStringContainsString('Republic Act No. 10173', $submission->consent_snapshot['text'] ?? '');
        $this->assertNotNull($submission->signature_path);
        $this->assertStringStartsWith("signatures/{$organization->id}/", $submission->signature_path);

        $signatureMedia = $submission->getFirstMedia(IntakeSubmission::MEDIA_COLLECTION_SIGNATURES);
        $this->assertNotNull($signatureMedia);
        $this->assertSame('local', $signatureMedia->disk);
        Storage::disk('local')->assertExists($signatureMedia->getPathRelativeToRoot());
        $this->assertSame([], Storage::disk('public')->allFiles());

        $followUpResponse = $this->get(route('intake.show', $form));
        $followUpResponse->assertOk()->assertInertia(
            fn (AssertableInertia $page) => $page
                ->component('Intake/Show')
                ->where('checkedIn.respondentName', 'Elena Morales'),
        );
    }

    public function test_accepts_submission_for_earlier_version_while_form_remains_open_and_snapshots_that_version(): void
    {
        $organization = Organization::factory()->create();
        [$form, $versionOne] = app(OrganizationContext::class)->run($organization->id, function (): array {
            $form = IntakeForm::factory()->create([
                'consent_config' => [
                    'text' => 'Original version 1 consent wording.',
                    'required' => true,
                    'signature_required' => false,
                ],
            ]);
            $v1 = $form->publish();

            $form->update([
                'consent_config' => [
                    'text' => 'Updated version 2 consent wording.',
                    'required' => true,
                    'signature_required' => false,
                ],
            ]);
            $form->publish();

            return [$form, $v1];
        });

        $response = $this->post(route('intake.store', $form), [
            'form_version_id' => $versionOne->id,
            'answers' => [
                'full_name' => 'Marco Reyes',
                'mobile_number' => '+63 917 555 0101',
                'email' => 'marco@example.com',
                'reason_for_visit' => 'Initial consultation',
            ],
            'consented' => true,
        ]);

        $response->assertRedirect(route('intake.show', $form));

        $submission = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): IntakeSubmission => IntakeSubmission::query()->sole(),
        );
        $this->assertSame($versionOne->id, $submission->form_version_id);
        $this->assertSame('Original version 1 consent wording.', $submission->consent_snapshot['text'] ?? null);
    }

    public function test_rejects_submission_when_consent_checkbox_is_missing(): void
    {
        Storage::fake('local');

        $organization = Organization::factory()->create();
        $form = app(DentalPreset::class)->applyTo($organization);
        $version = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): IntakeFormVersion => $form->publish(),
        );

        $response = $this->from(route('intake.show', $form))->post(route('intake.store', $form), [
            'form_version_id' => $version->id,
            'answers' => $this->validDentalAnswers(),
            'consented' => false,
            'signer_name' => 'Elena Morales',
            'signer_relationship' => 'self',
            'signature_data' => $this->sampleSignatureDataUrl(),
        ]);

        $response->assertRedirect(route('intake.show', $form));
        $response->assertSessionHasErrors([
            'consented' => 'Please confirm that you agree to the consent terms before checking in.',
        ]);
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->assertSame(
            0,
            app(OrganizationContext::class)->run($organization->id, fn (): int => IntakeSubmission::query()->count()),
        );
    }

    public function test_rejects_submission_when_required_signature_is_missing_or_corrupted(): void
    {
        Storage::fake('local');

        $organization = Organization::factory()->create();
        $form = app(DentalPreset::class)->applyTo($organization);
        $version = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): IntakeFormVersion => $form->publish(),
        );

        $missingResponse = $this->from(route('intake.show', $form))->post(route('intake.store', $form), [
            'form_version_id' => $version->id,
            'answers' => $this->validDentalAnswers(),
            'consented' => true,
            'signer_name' => 'Elena Morales',
            'signer_relationship' => 'self',
            'signature_data' => '',
        ]);

        $missingResponse->assertRedirect(route('intake.show', $form));
        $missingResponse->assertSessionHasErrors([
            'signature_data' => 'Please sign inside the signature box before checking in.',
        ]);

        $corruptResponse = $this->from(route('intake.show', $form))->post(route('intake.store', $form), [
            'form_version_id' => $version->id,
            'answers' => $this->validDentalAnswers(),
            'consented' => true,
            'signer_name' => 'Elena Morales',
            'signer_relationship' => 'self',
            'signature_data' => 'data:image/png;base64,bm90LWEtcG5n',
        ]);

        $corruptResponse->assertRedirect(route('intake.show', $form));
        $corruptResponse->assertSessionHasErrors([
            'signature_data' => 'The signature image could not be read. Please clear and sign again.',
        ]);
        $this->assertSame([], Storage::disk('local')->allFiles());
    }

    public function test_rejects_unexpected_keys_in_answers_payload(): void
    {
        $organization = Organization::factory()->create();
        [$form, $version] = app(OrganizationContext::class)->run($organization->id, function (): array {
            $form = IntakeForm::factory()->create();

            return [$form, $form->publish()];
        });

        $response = $this->from(route('intake.show', $form))->post(route('intake.store', $form), [
            'form_version_id' => $version->id,
            'answers' => [
                'full_name' => 'Elena Morales',
                'mobile_number' => '+63 917 444 2211',
                'reason_for_visit' => 'Check-up',
                'injected_admin_flag' => 'true',
            ],
            'consented' => true,
        ]);

        $response->assertRedirect(route('intake.show', $form));
        $response->assertSessionHasErrors([
            'answers' => 'Unexpected fields were included in the form response.',
        ]);
    }

    public function test_renders_unavailable_state_and_rejects_submissions_for_closed_or_expired_forms(): void
    {
        Storage::fake('local');

        $organization = Organization::factory()->create();
        [$closedForm, $closedVersion, $expiredForm] = app(OrganizationContext::class)->run($organization->id, function (): array {
            $closed = IntakeForm::factory()->requiringSignature()->create();
            $version = $closed->publish();
            $closed->close();

            $expired = IntakeForm::factory()->published()->create([
                'expires_at' => now()->subMinute(),
            ]);

            return [$closed, $version, $expired];
        });

        $this->get(route('intake.show', $closedForm))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('Intake/Show')
                    ->where('form.isOpen', false)
                    ->where('form.unavailableReason', 'closed')
                    ->where('version', null),
            );

        $this->get(route('intake.show', $expiredForm))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('Intake/Show')
                    ->where('form.isOpen', false)
                    ->where('form.unavailableReason', 'expired')
                    ->where('version', null),
            );

        $postClosed = $this->from(route('intake.show', $closedForm))->post(route('intake.store', $closedForm), [
            'form_version_id' => $closedVersion->id,
            'answers' => [
                'full_name' => 'Elena Morales',
                'mobile_number' => '+63 917 444 2211',
                'reason_for_visit' => 'Check-up',
            ],
            'consented' => true,
            'signer_name' => 'Elena Morales',
            'signer_relationship' => 'self',
            'signature_data' => $this->sampleSignatureDataUrl(),
        ]);

        $postClosed->assertRedirect(route('intake.show', $closedForm));
        $postClosed->assertSessionHasErrors([
            'form' => 'This intake form is no longer accepting responses.',
        ]);
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->assertSame(
            0,
            app(OrganizationContext::class)->run($organization->id, fn (): int => IntakeSubmission::query()->count()),
        );
    }

    public function test_rejects_cross_organization_form_version_injection_and_isolates_tenant_records(): void
    {
        $firstOrg = Organization::factory()->create();
        $secondOrg = Organization::factory()->create();
        $context = app(OrganizationContext::class);

        $firstForm = $context->run($firstOrg->id, fn (): IntakeForm => IntakeForm::factory()->published()->create());
        $secondVersion = $context->run($secondOrg->id, fn (): IntakeFormVersion => IntakeForm::factory()->create()->publish());

        $response = $this->from(route('intake.show', $firstForm))->post(route('intake.store', $firstForm), [
            'form_version_id' => $secondVersion->id,
            'answers' => [
                'full_name' => 'Elena Morales',
                'mobile_number' => '+63 917 444 2211',
                'reason_for_visit' => 'Check-up',
            ],
            'consented' => true,
        ]);

        $response->assertRedirect(route('intake.show', $firstForm));
        $response->assertSessionHasErrors('form_version_id');
        $this->assertSame(0, $context->run($firstOrg->id, fn (): int => IntakeSubmission::query()->count()));
        $this->assertSame(0, $context->run($secondOrg->id, fn (): int => IntakeSubmission::query()->count()));
        $this->assertNull($context->id());
    }

    /**
     * @return array<string, mixed>
     */
    private function validDentalAnswers(): array
    {
        return [
            'full_name' => 'Elena Morales',
            'birthdate' => '1992-06-15',
            'sex' => 'female',
            'mobile_number' => '+63 917 444 2211',
            'email' => 'elena.morales@example.com',
            'home_address' => '14 Acacia Street, Juna Subdivision, Matina, Davao City',
            'occupation' => 'Accountant',
            'emergency_contact_name' => 'Daniel Morales',
            'emergency_contact_phone' => '+63 917 444 2212',
            'emergency_contact_relationship' => 'Spouse',
            'reason_for_visit' => 'Check-up or cleaning',
            'last_dental_visit' => '2025-11-10',
            'previous_dentist' => '',
            'in_good_health' => true,
            'under_medical_treatment' => false,
            'medical_conditions' => [],
            'allergies' => ['Latex'],
            'other_allergies' => '',
            'current_medications' => '',
            'pregnant_or_nursing' => false,
            'smoker' => false,
            'hmo_provider' => 'Maxicare',
            'hmo_member_id' => 'MX-99110022',
        ];
    }

    private function sampleSignatureDataUrl(): string
    {
        $image = imagecreatetruecolor(120, 40);
        imagealphablending($image, false);
        imagesavealpha($image, true);
        $transparent = imagecolorallocatealpha($image, 0, 0, 0, 127);
        imagefill($image, 0, 0, (int) $transparent);
        $ink = imagecolorallocate($image, 16, 32, 30);
        imageline($image, 10, 25, 110, 18, (int) $ink);

        ob_start();
        imagepng($image);
        $binary = (string) ob_get_clean();

        return 'data:image/png;base64,'.base64_encode($binary);
    }
}
