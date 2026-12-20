<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\User;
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

    private function samplePngBytes(): string
    {
        $image = imagecreatetruecolor(40, 20);
        ob_start();
        imagepng($image);

        return (string) ob_get_clean();
    }
}
