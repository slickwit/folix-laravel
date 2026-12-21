<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Tests\TestCase;

class ClientAttachmentControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_staff_can_upload_and_stream_private_image_and_pdf_attachments_never_using_public_disk(): void
    {
        Storage::fake('local');
        Storage::fake('public');

        $organization = Organization::factory()->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create(['name' => 'Joy Pacaña']);
        $client = app(OrganizationContext::class)->run($organization->id, fn (): Client => Client::factory()->create());

        $imageFile = UploadedFile::fake()->image('xray.png', 120, 80);
        $pdfFile = UploadedFile::fake()->createWithContent('lab-result.pdf', "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");

        $this->actingAs($staff)
            ->post(route('workspace.clients.attachments.store', $client), [
                'file' => $imageFile,
                'label' => 'Front X-Ray',
            ])
            ->assertRedirect(route('workspace.clients.show', $client));

        $this->actingAs($staff)
            ->post(route('workspace.clients.attachments.store', $client), [
                'file' => $pdfFile,
                'label' => 'Blood Panel',
            ])
            ->assertRedirect(route('workspace.clients.show', $client));

        $this->assertSame([], Storage::disk('public')->allFiles());

        $attachments = $client->fresh()?->getMedia(Client::MEDIA_COLLECTION_ATTACHMENTS) ?? collect();
        $this->assertCount(2, $attachments);

        $imageMedia = $attachments->firstWhere('name', 'Front X-Ray');
        $pdfMedia = $attachments->firstWhere('name', 'Blood Panel');
        $this->assertInstanceOf(Media::class, $imageMedia);
        $this->assertInstanceOf(Media::class, $pdfMedia);
        $this->assertSame('local', $imageMedia->disk);
        $this->assertSame('local', $pdfMedia->disk);
        $this->assertStringStartsWith("attachments/{$organization->id}/", $imageMedia->getPathRelativeToRoot());
        Storage::disk('local')->assertExists($imageMedia->getPathRelativeToRoot());
        Storage::disk('local')->assertExists($pdfMedia->getPathRelativeToRoot());

        $viewResponse = $this->actingAs($staff)
            ->get(route('workspace.clients.attachments.show', [$client, $imageMedia]));

        $viewResponse->assertOk();
        $viewResponse->assertHeader('Content-Type', 'image/png');
        $this->assertStringContainsString('no-store', (string) $viewResponse->headers->get('Cache-Control'));
        $this->assertStringContainsString('inline;', (string) $viewResponse->headers->get('Content-Disposition'));

        $downloadResponse = $this->actingAs($staff)
            ->get(route('workspace.clients.attachments.show', [$client, $pdfMedia, 'download' => 1]));

        $downloadResponse->assertOk();
        $downloadResponse->assertHeader('Content-Type', 'application/pdf');
        $this->assertStringContainsString('attachment;', (string) $downloadResponse->headers->get('Content-Disposition'));
    }

    public function test_rejects_disallowed_mime_types_and_oversized_files(): void
    {
        Storage::fake('local');

        $organization = Organization::factory()->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create();
        $client = app(OrganizationContext::class)->run($organization->id, fn (): Client => Client::factory()->create());

        $invalidFile = UploadedFile::fake()->create('notes.txt', 10, 'text/plain');
        $oversizedFile = UploadedFile::fake()->create('huge.pdf', 10241, 'application/pdf');

        $this->actingAs($staff)
            ->from(route('workspace.clients.show', $client))
            ->post(route('workspace.clients.attachments.store', $client), ['file' => $invalidFile])
            ->assertRedirect(route('workspace.clients.show', $client))
            ->assertSessionHasErrors('file');

        $this->actingAs($staff)
            ->from(route('workspace.clients.show', $client))
            ->post(route('workspace.clients.attachments.store', $client), ['file' => $oversizedFile])
            ->assertRedirect(route('workspace.clients.show', $client))
            ->assertSessionHasErrors('file');

        $this->assertSame(0, Media::query()->count());
    }

    public function test_owner_can_delete_attachment_while_staff_receives_forbidden(): void
    {
        Storage::fake('local');

        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create();
        $client = app(OrganizationContext::class)->run($organization->id, fn (): Client => Client::factory()->create());

        $this->actingAs($staff)
            ->post(route('workspace.clients.attachments.store', $client), [
                'file' => UploadedFile::fake()->image('id-card.png'),
            ])
            ->assertRedirect();

        $media = $client->fresh()?->getFirstMedia(Client::MEDIA_COLLECTION_ATTACHMENTS);
        $this->assertInstanceOf(Media::class, $media);
        $relativePath = $media->getPathRelativeToRoot();

        $this->actingAs($staff)
            ->delete(route('workspace.clients.attachments.destroy', [$client, $media]))
            ->assertForbidden();

        Storage::disk('local')->assertExists($relativePath);

        $this->actingAs($owner)
            ->delete(route('workspace.clients.attachments.destroy', [$client, $media]))
            ->assertRedirect(route('workspace.clients.show', $client));

        $this->assertSame(0, Media::query()->count());
        Storage::disk('local')->assertMissing($relativePath);
    }

    public function test_blocks_guests_cross_organization_and_cross_client_or_signature_media_access(): void
    {
        Storage::fake('local');

        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();
        $ownerB = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create();

        [$clientA1, $clientA2, $signatureMedia] = app(OrganizationContext::class)->run(
            $orgA->id,
            function () use ($orgA): array {
                $first = Client::factory()->create();
                $second = Client::factory()->create();
                $form = IntakeForm::factory()->requiringSignature()->create();
                $version = $form->publish();
                $submission = $form->submit($version, [
                    'answers' => [
                        'full_name' => 'Ana Lim',
                        'mobile_number' => '+63 917 555 1234',
                        'reason_for_visit' => 'Check-up',
                    ],
                    'consented_at' => now(),
                    'signer_name' => 'Ana Lim',
                    'signer_relationship' => 'self',
                    'signature_path' => "signatures/{$orgA->id}/waiver.png",
                ]);
                $png = UploadedFile::fake()->image('sig.png', 80, 30);
                $sigMedia = $submission
                    ->addMedia($png)
                    ->withCustomProperties(['organization_id' => $orgA->id])
                    ->toMediaCollection(IntakeSubmission::MEDIA_COLLECTION_SIGNATURES, 'local');

                return [$first, $second, $sigMedia];
            },
        );

        $this->actingAs($staffA)
            ->post(route('workspace.clients.attachments.store', $clientA1), [
                'file' => UploadedFile::fake()->image('doc.png'),
            ])
            ->assertRedirect();

        $mediaA1 = $clientA1->fresh()?->getFirstMedia(Client::MEDIA_COLLECTION_ATTACHMENTS);
        $this->assertInstanceOf(Media::class, $mediaA1);

        // Guests redirected to login.
        auth()->logout();
        $this->get(route('workspace.clients.attachments.show', [$clientA1, $mediaA1]))
            ->assertRedirect(route('login'));
        $this->post(route('workspace.clients.attachments.store', $clientA1), [
            'file' => UploadedFile::fake()->image('guest.png'),
        ])->assertRedirect(route('login'));
        $this->delete(route('workspace.clients.attachments.destroy', [$clientA1, $mediaA1]))
            ->assertRedirect(route('login'));

        // Cross-org owner gets 404.
        $this->actingAs($ownerB)
            ->post(route('workspace.clients.attachments.store', $clientA1), [
                'file' => UploadedFile::fake()->image('xorg.png'),
            ])
            ->assertNotFound();
        $this->actingAs($ownerB)
            ->get(route('workspace.clients.attachments.show', [$clientA1, $mediaA1]))
            ->assertNotFound();
        $this->actingAs($ownerB)
            ->delete(route('workspace.clients.attachments.destroy', [$clientA1, $mediaA1]))
            ->assertNotFound();

        // Same-org cross-client gets 404.
        $this->actingAs($staffA)
            ->get(route('workspace.clients.attachments.show', [$clientA2, $mediaA1]))
            ->assertNotFound();

        // Accessing a signature Media ID via the client attachment route returns 404.
        $this->actingAs($staffA)
            ->get(route('workspace.clients.attachments.show', [$clientA1, $signatureMedia]))
            ->assertNotFound();
    }
}
