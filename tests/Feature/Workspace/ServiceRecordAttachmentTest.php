<?php

namespace Tests\Feature\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Tests\TestCase;

class ServiceRecordAttachmentTest extends TestCase
{
    use RefreshDatabase;

    public function test_can_upload_private_image_and_pdf_stream_and_delete_with_activity_log(): void
    {
        Storage::fake('local');
        Storage::fake('public');
        config()->set('folix.media_disk', 'local');

        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        [$client, $record] = app(OrganizationContext::class)->run($org->id, function () use ($staff): array {
            $client = Client::factory()->create();
            $record = ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'recorded_by' => $staff->id,
                'title' => 'Before & After Check',
            ]);

            return [$client, $record];
        });

        $photo = UploadedFile::fake()->image('xray.jpg', 800, 600);
        $pdf = UploadedFile::fake()->createWithContent('lab-result.pdf', "%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");

        $this->actingAs($staff)
            ->post(route('workspace.service-records.attachments.store', $record), [
                'files' => [$photo, $pdf],
                'caption' => 'Baseline X-Ray',
            ])
            ->assertRedirect();

        $mediaItems = $record->refresh()->getMedia(ServiceRecord::MEDIA_COLLECTION_ATTACHMENTS);
        $this->assertCount(2, $mediaItems);

        // Stored strictly on private 'local' disk, never on 'public'.
        $this->assertSame([], Storage::disk('public')->allFiles());
        foreach ($mediaItems as $media) {
            $this->assertSame('local', $media->disk);
            $this->assertTrue(Storage::disk('local')->exists($media->getPathRelativeToRoot()));
        }

        // Stream inline returns private cache + nosniff.
        $photoMedia = $mediaItems->first(fn (Media $m): bool => str_starts_with((string) $m->mime_type, 'image/'));
        $this->assertInstanceOf(Media::class, $photoMedia);

        $response = $this->actingAs($staff)
            ->get(route('workspace.service-records.attachments.show', [$record, $photoMedia, 'variant' => 'thumb']));

        $response->assertOk();
        $this->assertSame('nosniff', $response->headers->get('X-Content-Type-Options'));
        $this->assertStringContainsString('private', (string) $response->headers->get('Cache-Control'));

        // Guest redirected.
        auth()->logout();
        $this->get(route('workspace.service-records.attachments.show', [$record, $photoMedia]))
            ->assertRedirect();

        // Client profile and service records pages load cleanly without lazy loading.
        $this->actingAs($staff)
            ->get(route('workspace.clients.show', $client))
            ->assertOk();
        $this->actingAs($staff)
            ->get(route('workspace.service-records.index'))
            ->assertOk();

        // Delete attachment removes DB record and file.
        $this->actingAs($staff)
            ->delete(route('workspace.service-records.attachments.destroy', [$record, $photoMedia]))
            ->assertRedirect();

        $this->assertDatabaseMissing('media', ['id' => $photoMedia->id]);

        app(OrganizationContext::class)->run($org->id, function (): void {
            $this->assertSame(
                2,
                Activity::query()->where('log_name', 'service_records')->where('event', 'attachment_uploaded')->count(),
            );
            $this->assertSame(
                1,
                Activity::query()->where('log_name', 'service_records')->where('event', 'attachment_deleted')->count(),
            );
        });
    }

    public function test_enforces_max_5_cap_allowed_mimes_and_tenant_isolation(): void
    {
        Storage::fake('local');
        config()->set('folix.media_disk', 'local');

        $orgA = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $orgB = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();
        $staffB = User::factory()->memberOf($orgB, OrganizationRole::Staff->value)->create();

        $recordA = app(OrganizationContext::class)->run($orgA->id, function () use ($staffA): ServiceRecord {
            $client = Client::factory()->create();

            return ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'recorded_by' => $staffA->id,
            ]);
        });

        $recordB = app(OrganizationContext::class)->run($orgB->id, function () use ($staffB): ServiceRecord {
            $client = Client::factory()->create();

            return ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'recorded_by' => $staffB->id,
            ]);
        });

        // Reject SVG.
        $svg = UploadedFile::fake()->create('bad.svg', 10, 'image/svg+xml');
        $this->actingAs($staffA)
            ->postJson(route('workspace.service-records.attachments.store', $recordA), [
                'files' => [$svg],
            ])
            ->assertUnprocessable();

        // Reject 6th file across batches.
        $five = array_map(
            static fn (int $i): UploadedFile => UploadedFile::fake()->image("p{$i}.png", 200, 200),
            range(1, 5),
        );
        $this->actingAs($staffA)
            ->post(route('workspace.service-records.attachments.store', $recordA), [
                'files' => $five,
            ])
            ->assertRedirect();

        $this->actingAs($staffA)
            ->postJson(route('workspace.service-records.attachments.store', $recordA), [
                'files' => [UploadedFile::fake()->image('p6.png', 200, 200)],
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('files');

        // Cross-org access returns 404.
        $mediaA = $recordA->refresh()->getFirstMedia(ServiceRecord::MEDIA_COLLECTION_ATTACHMENTS);
        $this->assertInstanceOf(Media::class, $mediaA);

        $this->actingAs($staffB)
            ->get(route('workspace.service-records.attachments.show', [$recordA, $mediaA]))
            ->assertNotFound();

        $this->actingAs($staffB)
            ->delete(route('workspace.service-records.attachments.destroy', [$recordA, $mediaA]))
            ->assertNotFound();

        // Mismatched record/media returns 404.
        $this->actingAs($staffB)
            ->get(route('workspace.service-records.attachments.show', [$recordB, $mediaA]))
            ->assertNotFound();
    }
}
