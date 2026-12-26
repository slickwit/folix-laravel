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

    public function test_accepts_sanitized_svg_logo_and_rejects_malformed_or_oversized_logos(): void
    {
        Storage::fake('public');

        $organization = Organization::factory()->create(['name' => 'Harbor Dental']);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();

        // Valid SVG logo with unsafe script stripped
        $svg = UploadedFile::fake()->createWithContent(
            'logo.svg',
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" onload="alert(1)"><script>alert(1)</script><circle cx="12" cy="12" r="10" fill="#0f766e"/></svg>',
        );

        $this->actingAs($owner)
            ->post(route('organization.update'), [
                '_method' => 'PATCH',
                'name' => 'Harbor Dental',
                'timezone' => 'Asia/Manila',
                'logo' => $svg,
            ])
            ->assertSessionHasNoErrors()
            ->assertRedirect(route('organization.edit'));

        $fresh = $organization->fresh(['media']);
        $logoUrl = $fresh->logoUrl();
        $this->assertNotNull($logoUrl);
        $this->assertStringContainsString('/branding/logos/', $logoUrl);

        // Unauthenticated public viewer can load org SVG logo with strict headers
        auth()->logout();
        $this->get($logoUrl)
            ->assertOk()
            ->assertHeader('Content-Type', 'image/svg+xml; charset=utf-8')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
            ->assertDontSee('<script', false)
            ->assertDontSee('onload', false);

        // Malformed SVG, XXE SVG, oversized SVG, HTML file, and oversized raster are rejected
        foreach ([
            UploadedFile::fake()->createWithContent('bad.svg', '<svg><unclosed></svg>'),
            UploadedFile::fake()->createWithContent('xxe.svg', '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg>&x;</svg>'),
            UploadedFile::fake()->createWithContent('big.svg', '<svg viewBox="0 0 10 10">'.str_repeat(' ', 525000).'</svg>'),
            UploadedFile::fake()->createWithContent('page.html', '<html><body>hi</body></html>'),
            UploadedFile::fake()->image('huge.png', 100, 100)->size(2500),
        ] as $invalid) {
            $this->actingAs($owner)
                ->post(route('organization.update'), [
                    '_method' => 'PATCH',
                    'name' => 'Harbor Dental',
                    'timezone' => 'Asia/Manila',
                    'logo' => $invalid,
                ])
                ->assertSessionHasErrors('logo');
        }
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

    public function test_logo_conversions_preserve_aspect_ratio_format_and_disk_with_fallbacks(): void
    {
        Storage::fake('public');

        $organization = Organization::factory()->create([
            'name' => 'Aspect Clinic',
            'timezone' => 'Asia/Manila',
        ]);
        $superAdmin = User::factory()->create(['is_super_admin' => true]);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();

        // Wide horizontal PNG wordmark (1200x400 -> aspect 3:1)
        $wideLogo = UploadedFile::fake()->image('wordmark.png', 1200, 400);
        $media = $organization
            ->addMedia($wideLogo)
            ->toMediaCollection(Organization::MEDIA_COLLECTION_LOGO, 'public');

        $fresh = $organization->fresh(['media']);
        $this->assertNotNull($fresh);
        $media = $fresh->getFirstMedia(Organization::MEDIA_COLLECTION_LOGO);
        $this->assertNotNull($media);

        // Both conversions generated synchronously on the same public disk
        $this->assertSame('public', $media->disk);
        $this->assertTrue($media->hasGeneratedConversion(Organization::MEDIA_CONVERSION_LOGO_THUMB));
        $this->assertTrue($media->hasGeneratedConversion(Organization::MEDIA_CONVERSION_LOGO_HEADER));

        $thumbPath = $media->getPathRelativeToRoot(Organization::MEDIA_CONVERSION_LOGO_THUMB);
        $headerPath = $media->getPathRelativeToRoot(Organization::MEDIA_CONVERSION_LOGO_HEADER);
        $originalPath = $media->getPathRelativeToRoot();

        Storage::disk('public')->assertExists($originalPath);
        Storage::disk('public')->assertExists($thumbPath);
        Storage::disk('public')->assertExists($headerPath);

        // Verify original format preserved (PNG)
        $this->assertStringEndsWith('.png', $thumbPath);
        $this->assertStringEndsWith('.png', $headerPath);

        // Verify Fit::Max bounds and non-cropped aspect ratio
        $originalSize = getimagesize(Storage::disk('public')->path($originalPath));
        $thumbSize = getimagesize(Storage::disk('public')->path($thumbPath));
        $headerSize = getimagesize(Storage::disk('public')->path($headerPath));

        $this->assertIsArray($originalSize);
        $this->assertIsArray($thumbSize);
        $this->assertIsArray($headerSize);

        // Original untouched
        $this->assertSame(1200, $originalSize[0]);
        $this->assertSame(400, $originalSize[1]);

        // Thumb fits inside 128x128 preserving 3:1 aspect (128x43)
        $this->assertLessThanOrEqual(128, $thumbSize[0]);
        $this->assertLessThanOrEqual(128, $thumbSize[1]);
        $this->assertGreaterThan($thumbSize[1], $thumbSize[0]);

        // Header fits inside 600x300 preserving 3:1 aspect (600x200)
        $this->assertLessThanOrEqual(600, $headerSize[0]);
        $this->assertLessThanOrEqual(300, $headerSize[1]);
        $this->assertGreaterThan($headerSize[1], $headerSize[0]);

        // Expose distinct URLs
        $thumbUrl = $fresh->logoThumbUrl();
        $headerUrl = $fresh->logoHeaderUrl();
        $originalUrl = $fresh->logoUrl();

        $this->assertNotNull($thumbUrl);
        $this->assertNotNull($headerUrl);
        $this->assertNotNull($originalUrl);
        $this->assertNotSame($originalUrl, $thumbUrl);
        $this->assertNotSame($originalUrl, $headerUrl);

        // Verify /settings/organization and /admin expose conversion URLs without lazy loading
        $this->actingAs($owner)
            ->get(route('organization.edit'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('settings/organization')
                    ->where('organizationSettings.logoUrl', $originalUrl)
                    ->where('organizationSettings.logoThumbUrl', $thumbUrl)
                    ->where('organizationSettings.logoHeaderUrl', $headerUrl)
                    ->where('workspaceOrganization.logoThumbUrl', $thumbUrl)
                    ->where('workspaceOrganization.logoHeaderUrl', $headerUrl),
            );

        $this->actingAs($superAdmin)
            ->get(route('admin.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('admin/index')
                    ->where('organizations.data.0.logoThumbUrl', $thumbUrl),
            );

        // Verify fallback when conversion flag is false
        $media->generated_conversions = [];
        $media->save();
        $reloaded = $organization->fresh(['media']);
        $this->assertNotNull($reloaded);
        $this->assertSame($originalUrl, $reloaded->logoThumbUrl());
        $this->assertSame($originalUrl, $reloaded->logoHeaderUrl());
    }
}
