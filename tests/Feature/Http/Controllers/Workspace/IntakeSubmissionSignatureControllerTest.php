<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Models\IntakeForm;
use App\Models\IntakeFormVersion;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class IntakeSubmissionSignatureControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_streams_private_signature_image_for_authenticated_organization_member(): void
    {
        Storage::fake('local');

        $organization = Organization::factory()->create();
        $staff = User::factory()->memberOf($organization)->create();
        $pngBytes = $this->samplePngBytes();
        $path = "signatures/{$organization->id}/waiver.png";
        Storage::disk('local')->put($path, $pngBytes);

        $submission = app(OrganizationContext::class)->run($organization->id, function () use ($path): IntakeSubmission {
            $form = IntakeForm::factory()->requiringSignature()->create();
            $version = $form->publish();

            return $form->submit($version, [
                'answers' => [
                    'full_name' => 'Ana Lim',
                    'mobile_number' => '+63 917 555 1234',
                    'reason_for_visit' => 'Check-up',
                ],
                'consented_at' => now(),
                'signer_name' => 'Ana Lim',
                'signer_relationship' => 'self',
                'signature_path' => $path,
            ]);
        });

        $response = $this->actingAs($staff)
            ->get(route('workspace.intake-submissions.signature', $submission));

        $response->assertOk();
        $response->assertHeader('Content-Type', 'image/png');
        $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
        $this->assertSame($pngBytes, $response->getContent());
    }

    public function test_blocks_guests_cross_organization_members_and_out_of_scope_paths(): void
    {
        Storage::fake('local');

        $ownerOrg = Organization::factory()->create();
        $otherOrg = Organization::factory()->create();
        $ownerStaff = User::factory()->memberOf($ownerOrg)->create();
        $otherStaff = User::factory()->memberOf($otherOrg)->create();

        $validPath = "signatures/{$ownerOrg->id}/waiver.png";
        $escapedPath = "signatures/{$otherOrg->id}/escaped.png";
        Storage::disk('local')->put($validPath, $this->samplePngBytes());
        Storage::disk('local')->put($escapedPath, $this->samplePngBytes());

        [$validSubmission, $escapedSubmission] = app(OrganizationContext::class)->run(
            $ownerOrg->id,
            function () use ($validPath, $escapedPath): array {
                $form = IntakeForm::factory()->requiringSignature()->create();
                $version = $form->publish();

                $first = $form->submit($version, [
                    'answers' => [
                        'full_name' => 'Ana Lim',
                        'mobile_number' => '+63 917 555 1234',
                        'reason_for_visit' => 'Check-up',
                    ],
                    'consented_at' => now(),
                    'signer_name' => 'Ana Lim',
                    'signer_relationship' => 'self',
                    'signature_path' => $validPath,
                ]);

                $second = $form->submit($version, [
                    'answers' => [
                        'full_name' => 'Ben Lim',
                        'mobile_number' => '+63 917 555 1235',
                        'reason_for_visit' => 'Check-up',
                    ],
                    'consented_at' => now(),
                    'signer_name' => 'Ben Lim',
                    'signer_relationship' => 'self',
                    'signature_path' => $escapedPath,
                ]);

                return [$first, $second];
            },
        );

        $this->get(route('workspace.intake-submissions.signature', $validSubmission))
            ->assertRedirect(route('login'));

        $this->actingAs($otherStaff)
            ->get(route('workspace.intake-submissions.signature', $validSubmission))
            ->assertNotFound();

        $this->actingAs($ownerStaff)
            ->get(route('workspace.intake-submissions.signature', $escapedSubmission))
            ->assertNotFound();
    }

    public function test_stores_and_streams_signature_using_configured_signatures_disk(): void
    {
        config(['folix.signatures_disk' => 's3']);
        Storage::fake('local');
        Storage::fake('s3');

        $organization = Organization::factory()->create();
        $staff = User::factory()->memberOf($organization)->create();
        $form = app(DentalPreset::class)->applyTo($organization);
        $version = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): IntakeFormVersion => $form->publish(),
        );

        $image = imagecreatetruecolor(80, 30);
        ob_start();
        imagepng($image);
        $dataUrl = 'data:image/png;base64,'.base64_encode((string) ob_get_clean());

        $this->post(route('intake.store', $form), [
            'form_version_id' => $version->id,
            'answers' => [
                'full_name' => 'Elena Morales',
                'birthdate' => '1992-06-15',
                'mobile_number' => '+63 917 444 2211',
                'home_address' => 'Matina, Davao City',
                'emergency_contact_name' => 'Daniel Morales',
                'emergency_contact_phone' => '+63 917 444 2212',
                'reason_for_visit' => 'Check-up or cleaning',
                'in_good_health' => true,
                'under_medical_treatment' => false,
            ],
            'consented' => true,
            'signer_name' => 'Elena Morales',
            'signer_relationship' => 'self',
            'signature_data' => $dataUrl,
        ])->assertRedirect(route('intake.show', $form));

        $submission = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): IntakeSubmission => IntakeSubmission::query()->sole(),
        );

        $this->assertNotNull($submission->signature_path);
        $signatureMedia = $submission->getFirstMedia(IntakeSubmission::MEDIA_COLLECTION_SIGNATURES);
        $this->assertNotNull($signatureMedia);
        $this->assertSame('s3', $signatureMedia->disk);
        Storage::disk('s3')->assertExists($signatureMedia->getPathRelativeToRoot());
        $this->assertSame([], Storage::disk('local')->allFiles());

        $this->actingAs($staff)
            ->get(route('workspace.intake-submissions.signature', $submission))
            ->assertOk()
            ->assertHeader('Content-Type', 'image/png');
    }

    private function samplePngBytes(): string
    {
        $image = imagecreatetruecolor(40, 20);
        ob_start();
        imagepng($image);

        return (string) ob_get_clean();
    }
}
