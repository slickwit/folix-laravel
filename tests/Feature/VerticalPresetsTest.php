<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\IntakeForm;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Services\OrganizationOnboardingService;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class VerticalPresetsTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array{0: Organization, 1: User}
     */
    private function createUnboardedOrgWithOwner(string $name): array
    {
        $org = Organization::query()->create([
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(5)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'onboarding_completed_at' => null,
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);

        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        return [$org, $owner];
    }

    public function test_pet_care_onboarding_seeds_form_catalog_and_renders_adapted_pages(): void
    {
        [$org, $owner] = $this->createUnboardedOrgWithOwner('Happy Paws Vet');

        $this->actingAs($owner)
            ->post(route('setup.store'), [
                'preset' => OrganizationOnboardingService::PRESET_PET_CARE,
                'name' => 'Happy Paws Vet & Grooming',
                'timezone' => 'Asia/Manila',
                'phone' => '09175550101',
                'accepts_third_party_payers' => false,
                'seed_catalog' => true,
                'create_intake_form' => true,
            ])
            ->assertRedirect(route('dashboard'));

        $org->refresh();
        $this->assertTrue($org->isOnboarded());
        $this->assertFalse((bool) $org->accepts_third_party_payers);
        $this->assertSame('pet_care', data_get($org->metadata, 'preset.key'));
        $this->assertSame('Pet Owner', data_get($org->metadata, 'labels.client'));
        $this->assertSame('Visit', data_get($org->metadata, 'labels.service_record'));

        app(OrganizationContext::class)->run($org->id, function (): void {
            $catalog = ServiceCatalogItem::query()->orderBy('name')->get();
            $this->assertCount(5, $catalog);

            $grooming = $catalog->firstWhere('name', 'Full Grooming');
            $this->assertNotNull($grooming);
            $this->assertSame(65000, $grooming->default_price_minor);
            $this->assertSame(30, $grooming->default_follow_up_days);
            $this->assertNotEmpty($grooming->default_detailed_notes);

            $form = IntakeForm::query()->sole();
            $this->assertSame('Pet Care Intake, Waiver & Consent Form', $form->name);
            $this->assertSame(IntakeForm::STATUS_PUBLISHED, $form->status);
            $this->assertStringContainsString('Pet name', (string) json_encode($form->definition));
            $this->assertStringContainsString('RA 10173', (string) json_encode($form->consent_config));
        });

        $this->actingAs($owner)
            ->get(route('workspace.workflows.preview-client'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/clients/show')
                ->where('is_tour_preview', true)
                ->where('serviceRecords.0.title', 'Full Grooming & Nail Trim — Bantay')
            );

        $this->actingAs($owner)
            ->get(route('workspace.qr-studio.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/qr-studio/index')
            );

        $this->actingAs($owner)
            ->get(route('workspace.help.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/help/index')
                ->where('docs.labels.client', 'Pet Owner')
                ->where('docs.accepts_third_party_payers', false)
            );
    }

    public function test_tattoo_studio_onboarding_seeds_waiver_catalog_and_renders_adapted_pages(): void
    {
        [$org, $owner] = $this->createUnboardedOrgWithOwner('Ink Craft Studio');

        $this->actingAs($owner)
            ->post(route('setup.store'), [
                'preset' => OrganizationOnboardingService::PRESET_TATTOO_STUDIO,
                'name' => 'Ink Craft Tattoo & Piercing',
                'timezone' => 'Asia/Manila',
                'phone' => '09175550202',
                'accepts_third_party_payers' => false,
                'seed_catalog' => true,
                'create_intake_form' => true,
            ])
            ->assertRedirect(route('dashboard'));

        $org->refresh();
        $this->assertTrue($org->isOnboarded());
        $this->assertFalse((bool) $org->accepts_third_party_payers);
        $this->assertSame('tattoo_studio', data_get($org->metadata, 'preset.key'));
        $this->assertSame('Client', data_get($org->metadata, 'labels.client'));
        $this->assertSame('Session', data_get($org->metadata, 'labels.service_record'));

        app(OrganizationContext::class)->run($org->id, function (): void {
            $catalog = ServiceCatalogItem::query()->orderBy('name')->get();
            $this->assertCount(4, $catalog);

            $fineLine = $catalog->firstWhere('name', 'Minimalist / Fine Line Tattoo');
            $this->assertNotNull($fineLine);
            $this->assertSame(150000, $fineLine->default_price_minor);
            $this->assertSame(14, $fineLine->default_follow_up_days);
            $this->assertStringContainsString('aftercare', strtolower((string) $fineLine->default_detailed_notes));

            $form = IntakeForm::query()->sole();
            $this->assertSame('Tattoo & Piercing Waiver & Consent Form', $form->name);
            $this->assertSame(IntakeForm::STATUS_PUBLISHED, $form->status);
            $this->assertStringContainsString('18 years old', (string) json_encode($form->definition));
            $this->assertStringContainsString('Liability Waiver', (string) json_encode($form->consent_config));
        });

        $this->actingAs($owner)
            ->get(route('workspace.workflows.preview-client'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/clients/show')
                ->where('is_tour_preview', true)
                ->where('serviceRecords.0.title', 'Custom Forearm Piece — Session 1')
            );

        $this->actingAs($owner)
            ->get(route('workspace.qr-studio.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/qr-studio/index')
            );

        $this->actingAs($owner)
            ->get(route('workspace.help.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/help/index')
                ->where('docs.labels.serviceRecord', 'Session')
                ->where('docs.accepts_third_party_payers', false)
            );
    }

    public function test_setup_page_exposes_all_six_vertical_presets(): void
    {
        [, $owner] = $this->createUnboardedOrgWithOwner('Preset Check Org');

        $this->actingAs($owner)
            ->get(route('setup.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('setup/index')
                ->has('presets', 6)
            );
    }
}
