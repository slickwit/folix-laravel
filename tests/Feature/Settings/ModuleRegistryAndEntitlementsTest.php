<?php

namespace Tests\Feature\Settings;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Organization;
use App\Models\User;
use App\Services\ModuleAccessService;
use App\Services\OrganizationOnboardingService;
use App\Services\OrganizationProvisioningService;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class ModuleRegistryAndEntitlementsTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $orgOverrides
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithMembers(array $orgOverrides = []): array
    {
        $name = is_string($orgOverrides['name'] ?? null) ? $orgOverrides['name'] : 'Folix Test Clinic';

        $organization = Organization::query()->create(array_merge([
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(5)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'accepts_third_party_payers' => false,
            'is_vat_registered' => false,
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_STANDARD,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'metadata' => [
                'preset' => ['key' => 'dental', 'version' => 1],
            ],
        ], $orgOverrides));

        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create([
            'password' => 'secret-pass-123',
        ]);
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create([
            'password' => 'secret-pass-123',
        ]);

        return [$organization, $owner, $staff];
    }

    public function test_app_blade_renders_clean_pwa_metadata_and_site_webmanifest(): void
    {
        $response = $this->get('/login');
        $response->assertOk();
        $response->assertSee('<meta name="application-name" content="'.config('app.name', 'Folix').'">', false);
        $response->assertSee('<meta name="apple-mobile-web-app-title" content="'.config('app.name', 'Folix').'">', false);
        $response->assertSee('<meta name="apple-mobile-web-app-capable" content="yes">', false);
        $response->assertSee('<meta name="mobile-web-app-capable" content="yes">', false);
        $response->assertSee('<meta name="theme-color" content="#0f172a">', false);
        $response->assertSee('<link rel="manifest" href="/site.webmanifest">', false);

        $manifestPath = public_path('site.webmanifest');
        $this->assertFileExists($manifestPath);

        $manifest = json_decode((string) file_get_contents($manifestPath), true);
        $this->assertIsArray($manifest);
        $this->assertSame('Folix', $manifest['name'] ?? null);
        $this->assertSame('Folix', $manifest['short_name'] ?? null);
        $this->assertSame('standalone', $manifest['display'] ?? null);
        $this->assertSame('/dashboard', $manifest['start_url'] ?? null);
        $this->assertSame('#0f172a', $manifest['background_color'] ?? null);
        $this->assertSame('#0f172a', $manifest['theme_color'] ?? null);

        foreach ($manifest['icons'] ?? [] as $icon) {
            $this->assertIsString($icon['src'] ?? null);
            $this->assertFileExists(public_path(ltrim($icon['src'], '/')));
        }
    }

    public function test_owner_can_toggle_included_modules_and_activity_log_records_changes(): void
    {
        [$organization, $owner, $staff] = $this->createOrgWithMembers([
            'accepts_third_party_payers' => false,
        ]);

        // Staff cannot access module settings or toggle modules.
        $this->actingAs($staff)->get('/settings/modules')->assertForbidden();
        $this->actingAs($staff)
            ->patch('/workspace/settings/modules/dental', ['enabled' => false])
            ->assertForbidden();

        // Owner views settings/modules and sees legacy dental default active.
        $this->actingAs($owner)
            ->get('/settings/modules')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('settings/modules')
                ->has('modules', 6)
                ->where('modules.0.key', 'dental')
                ->where('modules.0.is_active', true)
                ->where('modules.1.key', 'third_party_payers')
                ->where('modules.1.is_active', false)
            );

        // Enable third_party_payers -> syncs accepts_third_party_payers = true.
        $this->actingAs($owner)
            ->patch('/workspace/settings/modules/third_party_payers', ['enabled' => true])
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $organization->refresh();
        $this->assertTrue($organization->accepts_third_party_payers);
        $this->assertTrue(app(ModuleAccessService::class)->isActive($organization, 'third_party_payers'));
        $this->assertTrue(app(ModuleAccessService::class)->isActive($organization, 'dental'));

        // Disable dental -> dental no longer active.
        $this->actingAs($owner)
            ->patch('/workspace/settings/modules/dental', ['enabled' => false])
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $organization->refresh();
        $this->assertFalse(app(ModuleAccessService::class)->isActive($organization, 'dental'));

        $toggledCount = app(OrganizationContext::class)->run(
            $organization->id,
            static fn (): int => Activity::query()
                ->where('log_name', 'organization')
                ->where('event', 'module_toggled')
                ->count(),
        );
        $this->assertSame(2, $toggledCount);
    }

    public function test_enabling_locked_addon_returns_403_and_unknown_module_returns_422(): void
    {
        [$organization, $owner] = $this->createOrgWithMembers();

        $this->actingAs($owner)
            ->patch('/workspace/settings/modules/retail_inventory', ['enabled' => true])
            ->assertForbidden();

        $this->actingAs($owner)
            ->patch('/workspace/settings/modules/desktop_terminal', ['enabled' => true])
            ->assertForbidden();

        $this->actingAs($owner)
            ->patch('/workspace/settings/modules/nonexistent_module', ['enabled' => true])
            ->assertSessionHasErrors(['module']);

        $this->assertSame([], app(ModuleAccessService::class)->entitledAddonKeys($organization));
    }

    public function test_super_admin_grant_and_revoke_entitlements_control_addon_activation(): void
    {
        [$organization, $owner] = $this->createOrgWithMembers();
        $superAdmin = User::factory()->create(['is_super_admin' => true]);

        // Non-super-admin cannot update entitlements.
        $this->actingAs($owner)
            ->patch("/admin/organizations/{$organization->id}/entitlements", [
                'entitled_modules' => ['retail_inventory'],
            ])
            ->assertForbidden();

        // Super Admin grants retail_inventory & counter_checkout.
        $this->actingAs($superAdmin)
            ->patch("/admin/organizations/{$organization->id}/entitlements", [
                'entitled_modules' => ['retail_inventory', 'counter_checkout'],
            ])
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $organization->refresh();
        $this->assertSame(
            ['retail_inventory', 'counter_checkout'],
            app(ModuleAccessService::class)->entitledAddonKeys($organization),
        );

        // Dependency guard: counter_checkout requires retail_inventory to be active first.
        $this->actingAs($owner)
            ->patch('/workspace/settings/modules/counter_checkout', ['enabled' => true])
            ->assertSessionHasErrors(['module']);

        // Enable retail_inventory, then counter_checkout succeeds.
        $this->actingAs($owner)
            ->patch('/workspace/settings/modules/retail_inventory', ['enabled' => true])
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $this->actingAs($owner)
            ->patch('/workspace/settings/modules/counter_checkout', ['enabled' => true])
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $organization->refresh();
        $this->assertTrue(app(ModuleAccessService::class)->isActive($organization, 'retail_inventory'));
        $this->assertTrue(app(ModuleAccessService::class)->isActive($organization, 'counter_checkout'));

        // Revoking retail_inventory automatically disables both retail_inventory and dependent counter_checkout.
        $this->actingAs($superAdmin)
            ->patch("/admin/organizations/{$organization->id}/entitlements", [
                'entitled_modules' => ['counter_checkout'],
            ])
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $organization->refresh();
        $this->assertFalse(app(ModuleAccessService::class)->isActive($organization, 'retail_inventory'));
        $this->assertFalse(app(ModuleAccessService::class)->isActive($organization, 'counter_checkout'));
        $this->assertSame([], array_intersect(
            ['retail_inventory', 'counter_checkout'],
            $organization->enabled_modules ?? [],
        ));

        $entitlementLogs = app(OrganizationContext::class)->run(
            $organization->id,
            static fn (): int => Activity::query()
                ->where('log_name', 'organization')
                ->where('event', 'module_entitlements_updated')
                ->count(),
        );
        $this->assertSame(2, $entitlementLogs);
    }

    public function test_ensure_module_enabled_middleware_guards_routes(): void
    {
        Route::middleware(['web', 'auth', 'organization', 'organization.active', 'module:retail_inventory'])
            ->get('/_test/module-guard', static fn () => response()->json(['ok' => true]));

        [$organization, $owner] = $this->createOrgWithMembers();

        // Blocked when not entitled.
        $this->actingAs($owner)
            ->get('/_test/module-guard')
            ->assertForbidden();

        // Still blocked when entitled but not yet enabled.
        $organization->forceFill(['entitled_modules' => ['retail_inventory']])->save();
        $this->actingAs($owner)
            ->get('/_test/module-guard')
            ->assertForbidden();

        // Allowed when both entitled and enabled.
        $organization->forceFill(['enabled_modules' => ['retail_inventory']])->save();
        $this->actingAs($owner)
            ->get('/_test/module-guard')
            ->assertOk()
            ->assertJson(['ok' => true]);
    }

    public function test_desktop_api_remains_backwards_compatible_and_includes_entitled_modules(): void
    {
        [$organization, $owner] = $this->createOrgWithMembers([
            'accepts_third_party_payers' => true,
            'entitled_modules' => ['desktop_terminal'],
            'enabled_modules' => ['dental', 'third_party_payers', 'desktop_terminal'],
        ]);

        $login = $this->postJson('/api/v1/desktop/auth/login', [
            'email' => $owner->email,
            'password' => 'secret-pass-123',
            'device_id' => (string) Str::uuid(),
            'device_name' => 'Front Desk',
        ])->assertOk();

        $token = $login->json('token');
        $this->assertIsString($token);

        $me = $this->withToken($token)
            ->getJson('/api/v1/desktop/auth/me')
            ->assertOk()
            ->assertJsonStructure([
                'organization' => ['enabled_modules', 'entitled_modules'],
            ]);

        $enabled = $me->json('organization.enabled_modules');
        $entitled = $me->json('organization.entitled_modules');

        $this->assertContains('front_desk', $enabled);
        $this->assertContains('appointments', $enabled);
        $this->assertContains('service_catalog', $enabled);
        $this->assertContains('dental', $enabled);
        $this->assertContains('third_party_payers', $enabled);
        $this->assertContains('desktop_terminal', $enabled);
        $this->assertContains('desktop_terminal', $entitled);
    }

    public function test_newly_provisioned_trial_enables_communication_and_retail_defaults_and_stays_lockable(): void
    {
        $modules = app(ModuleAccessService::class);
        $provisioning = app(OrganizationProvisioningService::class);
        $onboarding = app(OrganizationOnboardingService::class);

        $provisioned = $provisioning->provisionWorkspace(
            organizationName: 'Trial Studio',
            ownerName: 'Maria Trial',
            ownerEmail: 'trial-defaults@example.com',
            plainPassword: 'StrongPassword123!',
            trialDurationDays: 30,
        );

        $organization = $provisioned['organization'];
        $owner = $provisioned['owner'];
        $superAdmin = User::factory()->create(['is_super_admin' => true]);

        $this->assertTrue($modules->isActive($organization, ModuleAccessService::MODULE_COMMUNICATION_LOG));
        $this->assertTrue($modules->isActive($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY));
        $this->assertTrue($modules->isActive($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT));

        // Completing onboarding with the dental preset keeps defaults and activates dental.
        $organization = $onboarding->complete($organization, [
            'preset' => OrganizationOnboardingService::PRESET_DENTAL,
            'name' => 'Trial Dental Studio',
            'timezone' => 'Asia/Manila',
            'accepts_third_party_payers' => true,
            'seed_catalog' => false,
            'create_intake_form' => false,
        ], $owner);

        $this->assertTrue($modules->isActive($organization, ModuleAccessService::MODULE_COMMUNICATION_LOG));
        $this->assertTrue($modules->isActive($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY));
        $this->assertTrue($modules->isActive($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT));
        $this->assertTrue($modules->isActive($organization, ModuleAccessService::MODULE_DENTAL));
        $this->assertTrue($modules->isActive($organization, ModuleAccessService::MODULE_THIRD_PARTY_PAYERS));

        // Super Admin revoking retail entitlements locks both retail add-ons while leaving Sent Mail active.
        $modules->updateEntitlements($organization, [], $superAdmin);
        $organization->refresh();

        $this->assertFalse($modules->isActive($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY));
        $this->assertFalse($modules->isActive($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT));
        $this->assertTrue($modules->isActive($organization, ModuleAccessService::MODULE_COMMUNICATION_LOG));
    }
}
