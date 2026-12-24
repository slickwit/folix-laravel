<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\IntakeForm;
use App\Models\Organization;
use App\Models\User;
use App\Services\OrganizationOnboardingService;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class OrganizationSettingsAndDisplayTest extends TestCase
{
    use RefreshDatabase;

    public function test_setup_persists_contact_email_address_and_third_party_payer_setting_with_preset_defaults(): void
    {
        // Preset defaults check
        $presets = collect(OrganizationOnboardingService::availablePresets())->keyBy('key');
        $this->assertTrue($presets['dental']['default_accepts_third_party_payers']);
        $this->assertFalse($presets['salon']['default_accepts_third_party_payers']);
        $this->assertFalse($presets['spa']['default_accepts_third_party_payers']);
        $this->assertFalse($presets['general']['default_accepts_third_party_payers']);

        // Salon setup with accepts_third_party_payers = false
        $salon = Organization::factory()->create([
            'name' => 'Studio Salon',
            'onboarding_completed_at' => null,
            'subscription_status' => Organization::SUBSCRIPTION_TRIALING,
            'trial_started_at' => now(),
            'trial_ends_at' => now()->addDays(30),
        ]);
        $salonOwner = User::factory()->memberOf($salon, OrganizationRole::Owner->value)->create();

        $this->actingAs($salonOwner)
            ->post(route('setup.store'), [
                'preset' => 'salon',
                'name' => 'Velvet Hair Studio',
                'slogan' => 'Style with confidence',
                'contact_email' => 'hello@velvethair.ph',
                'address' => '123 Bonifacio St., Davao City',
                'timezone' => 'Asia/Manila',
                'phone' => '09171234567',
                'accepts_third_party_payers' => false,
                'seed_catalog' => false,
                'create_intake_form' => false,
            ])
            ->assertRedirect(route('dashboard'));

        $freshSalon = $salon->fresh();
        $this->assertNotNull($freshSalon);
        $this->assertSame('hello@velvethair.ph', $freshSalon->contact_email);
        $this->assertSame('123 Bonifacio St., Davao City', $freshSalon->address);
        $this->assertFalse((bool) $freshSalon->accepts_third_party_payers);

        // Verify resolved defaults for display_settings
        $this->assertSame([
            'show_slogan_on_intake' => true,
            'show_slogan_on_qr' => true,
            'show_slogan_on_prints' => true,
            'show_slogan_in_sidebar' => false,
        ], $freshSalon->resolvedDisplaySettings());

        // Dental setup with accepts_third_party_payers omitted defaults to true
        $dental = Organization::factory()->create([
            'name' => 'Dental Draft',
            'onboarding_completed_at' => null,
            'subscription_status' => Organization::SUBSCRIPTION_TRIALING,
            'trial_started_at' => now(),
            'trial_ends_at' => now()->addDays(30),
        ]);
        $dentalOwner = User::factory()->memberOf($dental, OrganizationRole::Owner->value)->create();

        $this->actingAs($dentalOwner)
            ->post(route('setup.store'), [
                'preset' => 'dental',
                'name' => 'Bright Dental',
                'timezone' => 'Asia/Manila',
                'seed_catalog' => false,
                'create_intake_form' => false,
            ])
            ->assertRedirect(route('dashboard'));

        $this->assertTrue((bool) $dental->fresh()?->accepts_third_party_payers);
    }

    public function test_owner_can_update_profile_and_display_settings_with_audit_log_and_staff_is_forbidden(): void
    {
        $organization = Organization::factory()->create([
            'name' => 'Harbor Clinic',
            'timezone' => 'Asia/Manila',
            'accepts_third_party_payers' => true,
        ]);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create();

        // Staff is forbidden
        $this->actingAs($staff)
            ->post(route('organization.update'), [
                '_method' => 'PATCH',
                'name' => 'Hacked',
                'timezone' => 'Asia/Manila',
                'accepts_third_party_payers' => false,
            ])
            ->assertForbidden();

        // Invalid contact_email rejected
        $this->actingAs($owner)
            ->post(route('organization.update'), [
                '_method' => 'PATCH',
                'name' => 'Harbor Clinic',
                'timezone' => 'Asia/Manila',
                'contact_email' => 'not-an-email',
            ])
            ->assertSessionHasErrors('contact_email');

        // Valid update by owner
        $this->actingAs($owner)
            ->post(route('organization.update'), [
                '_method' => 'PATCH',
                'name' => 'Harbor Clinic Davao',
                'slogan' => 'Care you trust',
                'contact_email' => 'frontdesk@harborclinic.ph',
                'address' => 'J.P. Laurel Ave., Davao City',
                'timezone' => 'Asia/Manila',
                'accepts_third_party_payers' => false,
                'display_settings' => [
                    'show_slogan_on_intake' => false,
                    'show_slogan_on_qr' => true,
                    'show_slogan_on_prints' => false,
                    'show_slogan_in_sidebar' => true,
                ],
            ])
            ->assertRedirect(route('organization.edit'));

        $fresh = $organization->fresh();
        $this->assertNotNull($fresh);
        $this->assertSame('frontdesk@harborclinic.ph', $fresh->contact_email);
        $this->assertSame('J.P. Laurel Ave., Davao City', $fresh->address);
        $this->assertFalse((bool) $fresh->accepts_third_party_payers);
        $this->assertSame([
            'show_slogan_on_intake' => false,
            'show_slogan_on_qr' => true,
            'show_slogan_on_prints' => false,
            'show_slogan_in_sidebar' => true,
        ], $fresh->resolvedDisplaySettings());

        // Activity log records metadata
        $activity = Activity::withoutGlobalScopes()
            ->where('organization_id', $organization->id)
            ->where('log_name', 'organization')
            ->where('event', 'updated')
            ->latest('id')
            ->first();

        $this->assertNotNull($activity);
        $props = $activity->properties?->toArray() ?? [];
        $this->assertTrue((bool) ($props['display_settings_updated'] ?? false));
        $this->assertFalse((bool) ($props['accepts_third_party_payers'] ?? true));

        // Verify shared Inertia props & public intake expose resolved settings without lazy loading
        $form = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): IntakeForm => IntakeForm::factory()->for($organization)->published()->create([
                'expires_at' => null,
            ]),
        );

        $this->actingAs($owner)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('workspaceOrganization.contactEmail', 'frontdesk@harborclinic.ph')
                    ->where('workspaceOrganization.address', 'J.P. Laurel Ave., Davao City')
                    ->where('workspaceOrganization.acceptsThirdPartyPayers', false)
                    ->where('workspaceOrganization.displaySettings.show_slogan_in_sidebar', true)
                    ->where('workspaceOrganization.displaySettings.show_slogan_on_intake', false),
            );

        $this->get(route('intake.show', ['intakeForm' => $form->public_token]))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('intake/show')
                    ->where('organization.contactEmail', 'frontdesk@harborclinic.ph')
                    ->where('organization.address', 'J.P. Laurel Ave., Davao City')
                    ->where('organization.displaySettings.show_slogan_on_intake', false)
                    ->where('organization.displaySettings.show_slogan_on_qr', true),
            );
    }
}
