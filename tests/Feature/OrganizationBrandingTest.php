<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class OrganizationBrandingTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_complete_setup_with_logo_and_slogan(): void
    {
        Storage::fake('public');

        $organization = Organization::factory()->create([
            'name' => 'New Clinic',
            'onboarding_completed_at' => null,
            'subscription_status' => Organization::SUBSCRIPTION_TRIALING,
            'trial_started_at' => now(),
            'trial_ends_at' => now()->addDays(30),
        ]);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();

        $logo = UploadedFile::fake()->image('clinic-logo.png', 200, 200);

        $this->actingAs($owner)
            ->post(route('setup.store'), [
                'preset' => 'dental',
                'name' => 'Bright Smile Dental',
                'slogan' => 'Gentle care for every smile',
                'timezone' => 'Asia/Manila',
                'phone' => '09171234567',
                'logo' => $logo,
                'seed_catalog' => false,
                'create_intake_form' => false,
            ])
            ->assertRedirect(route('dashboard'));

        $fresh = $organization->fresh(['media']);
        $this->assertNotNull($fresh);
        $this->assertSame('Gentle care for every smile', $fresh->slogan);

        $media = $fresh->getFirstMedia(Organization::MEDIA_COLLECTION_LOGO);
        $this->assertNotNull($media);
        $this->assertSame('public', $media->disk);
        $this->assertNotNull($fresh->logoUrl());
        Storage::disk('public')->assertExists($media->getPathRelativeToRoot());
    }

    public function test_owner_can_complete_setup_without_logo_or_slogan(): void
    {
        Storage::fake('public');

        $organization = Organization::factory()->create([
            'name' => 'Minimal Clinic',
            'onboarding_completed_at' => null,
            'subscription_status' => Organization::SUBSCRIPTION_TRIALING,
            'trial_started_at' => now(),
            'trial_ends_at' => now()->addDays(30),
        ]);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();

        $this->actingAs($owner)
            ->post(route('setup.store'), [
                'preset' => 'dental',
                'name' => 'Minimal Clinic',
                'timezone' => 'Asia/Manila',
                'seed_catalog' => false,
                'create_intake_form' => false,
            ])
            ->assertRedirect(route('dashboard'));

        $fresh = $organization->fresh(['media']);
        $this->assertNotNull($fresh);
        $this->assertNull($fresh->slogan);
        $this->assertNull($fresh->logoUrl());
    }

    public function test_owner_can_update_replace_and_remove_logo_and_slogan(): void
    {
        Storage::fake('public');

        $organization = Organization::factory()->create([
            'name' => 'Harbor Dental',
            'timezone' => 'Asia/Manila',
        ]);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();

        // Upload initial logo + slogan
        $firstLogo = UploadedFile::fake()->image('first.png', 200, 200);

        $this->actingAs($owner)
            ->post(route('organization.update'), [
                '_method' => 'PATCH',
                'name' => 'Harbor Dental',
                'timezone' => 'Asia/Manila',
                'slogan' => 'First Slogan',
                'logo' => $firstLogo,
            ])
            ->assertRedirect(route('organization.edit'));

        $firstMedia = $organization->fresh(['media'])->getFirstMedia(Organization::MEDIA_COLLECTION_LOGO);
        $this->assertNotNull($firstMedia);
        $firstPath = $firstMedia->getPathRelativeToRoot();
        Storage::disk('public')->assertExists($firstPath);

        // Replace logo + update slogan
        $secondLogo = UploadedFile::fake()->image('second.webp', 240, 240);

        $this->actingAs($owner)
            ->post(route('organization.update'), [
                '_method' => 'PATCH',
                'name' => 'Harbor Dental',
                'timezone' => 'Asia/Manila',
                'slogan' => 'Second Slogan',
                'logo' => $secondLogo,
            ])
            ->assertRedirect(route('organization.edit'));

        $fresh = $organization->fresh(['media']);
        $this->assertSame('Second Slogan', $fresh->slogan);
        $this->assertSame(1, $fresh->getMedia(Organization::MEDIA_COLLECTION_LOGO)->count());

        $secondMedia = $fresh->getFirstMedia(Organization::MEDIA_COLLECTION_LOGO);
        $this->assertNotNull($secondMedia);
        Storage::disk('public')->assertMissing($firstPath);
        Storage::disk('public')->assertExists($secondMedia->getPathRelativeToRoot());

        // Remove logo + clear slogan
        $this->actingAs($owner)
            ->post(route('organization.update'), [
                '_method' => 'PATCH',
                'name' => 'Harbor Dental',
                'timezone' => 'Asia/Manila',
                'slogan' => '',
                'remove_logo' => true,
            ])
            ->assertRedirect(route('organization.edit'));

        $removed = $organization->fresh(['media']);
        $this->assertNull($removed->slogan);
        $this->assertNull($removed->logoUrl());
        $this->assertSame(0, $removed->getMedia(Organization::MEDIA_COLLECTION_LOGO)->count());
    }

    public function test_staff_cannot_update_organization_branding(): void
    {
        Storage::fake('public');

        $organization = Organization::factory()->create(['name' => 'Harbor Dental']);
        User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create();

        $this->actingAs($staff)
            ->post(route('organization.update'), [
                '_method' => 'PATCH',
                'name' => 'Unauthorized Rename',
                'timezone' => 'Asia/Manila',
                'slogan' => 'Nope',
                'logo' => UploadedFile::fake()->image('logo.png', 100, 100),
            ])
            ->assertForbidden();

        $fresh = $organization->fresh(['media']);
        $this->assertSame('Harbor Dental', $fresh->name);
        $this->assertNull($fresh->logoUrl());
    }

    public function test_rejects_svg_and_oversized_logo_uploads(): void
    {
        Storage::fake('public');

        $organization = Organization::factory()->create(['name' => 'Harbor Dental']);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();

        $svg = UploadedFile::fake()->create('evil.svg', 10, 'image/svg+xml');

        $this->actingAs($owner)
            ->post(route('organization.update'), [
                '_method' => 'PATCH',
                'name' => 'Harbor Dental',
                'timezone' => 'Asia/Manila',
                'logo' => $svg,
            ])
            ->assertSessionHasErrors('logo');

        $oversized = UploadedFile::fake()->image('huge.png', 100, 100)->size(2500);

        $this->actingAs($owner)
            ->post(route('organization.update'), [
                '_method' => 'PATCH',
                'name' => 'Harbor Dental',
                'timezone' => 'Asia/Manila',
                'logo' => $oversized,
            ])
            ->assertSessionHasErrors('logo');

        $this->assertNull($organization->fresh(['media'])->logoUrl());
    }

    public function test_branding_appears_on_public_intake_and_print_views_without_lazy_loading(): void
    {
        Storage::fake('public');

        $organization = Organization::factory()->create([
            'name' => 'Pearl Dental Studio',
            'slogan' => 'Precision meets comfort',
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'metadata' => ['preset' => ['key' => 'dental', 'version' => 1]],
        ]);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();

        $logo = UploadedFile::fake()->image('pearl.png', 200, 200);
        $organization->addMedia($logo)->toMediaCollection(Organization::MEDIA_COLLECTION_LOGO, 'public');
        $expectedLogoUrl = $organization->fresh(['media'])->logoUrl();
        $this->assertNotNull($expectedLogoUrl);

        [$form, $submission, $serviceRecord] = app(OrganizationContext::class)->run(
            $organization->id,
            function () use ($organization, $owner): array {
                $form = IntakeForm::factory()->for($organization)->published()->create([
                    'expires_at' => null,
                ]);
                $version = $form->versions()->firstOrFail();
                $client = Client::factory()->create(['display_name' => 'Juan Dela Cruz']);
                $submission = IntakeSubmission::factory()->for($form, 'intakeForm')->create([
                    'organization_id' => $organization->id,
                    'form_version_id' => $version->id,
                    'client_id' => null,
                ]);
                $submission->linkClient($client, $owner);
                $serviceRecord = ServiceRecord::factory()->for($client)->create([
                    'recorded_by' => $owner->id,
                    'title' => 'Consultation',
                ]);

                return [$form, $submission, $serviceRecord];
            },
        );

        // Public intake form
        $this->get(route('intake.show', ['intakeForm' => $form->public_token]))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('intake/show')
                    ->where('organization.name', 'Pearl Dental Studio')
                    ->where('organization.slogan', 'Precision meets comfort')
                    ->where('organization.logoUrl', $expectedLogoUrl),
            );

        // Signed consent sheet print view
        $this->actingAs($owner)
            ->get(route('workspace.intake-submissions.print', ['intakeSubmission' => $submission->id]))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/print/intake-submission')
                    ->where('organization.slogan', 'Precision meets comfort')
                    ->where('organization.logoUrl', $expectedLogoUrl),
            );

        // Visit summary print view
        $this->actingAs($owner)
            ->get(route('workspace.service-records.print', ['serviceRecord' => $serviceRecord->id]))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/print/visit-summary')
                    ->where('organization.slogan', 'Precision meets comfort')
                    ->where('organization.logoUrl', $expectedLogoUrl),
            );
    }
}
