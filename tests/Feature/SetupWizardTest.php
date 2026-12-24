<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\IntakeForm;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class SetupWizardTest extends TestCase
{
    use RefreshDatabase;

    public function test_unboarded_organization_redirects_dashboard_and_workspace_routes_to_setup(): void
    {
        $org = Organization::factory()->unboarded()->create(['name' => 'New Studio']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        $this->actingAs($owner)
            ->get(route('dashboard'))
            ->assertRedirect(route('setup.index'));

        $this->actingAs($owner)
            ->get(route('workspace.clients.index'))
            ->assertRedirect(route('setup.index'));

        $this->actingAs($owner)
            ->get(route('setup.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('setup/index')
                ->where('canManage', true)
                ->where('organization.name', 'New Studio')
                ->has('presets', 4));
    }

    public function test_owner_completing_setup_seeds_starter_catalog_and_published_intake_form_and_logs_activity(): void
    {
        $org = Organization::factory()->unboarded()->create(['name' => 'Draft Name']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        $this->actingAs($owner)
            ->post(route('setup.store'), [
                'preset' => 'salon',
                'name' => 'Kultura Hair Studio',
                'timezone' => 'Asia/Manila',
                'phone' => '+63 917 888 9900',
                'seed_catalog' => true,
                'create_intake_form' => true,
            ])
            ->assertRedirect(route('dashboard'));

        $org->refresh();
        $this->assertTrue($org->isOnboarded());
        $this->assertSame('Kultura Hair Studio', $org->name);
        $this->assertSame('Asia/Manila', $org->timezone);
        $this->assertSame('salon', $org->metadata['preset']['key'] ?? null);
        $this->assertSame('Stylist / Barber', $org->metadata['labels']['provider'] ?? null);
        $this->assertSame('+63 917 888 9900', $org->metadata['phone'] ?? null);

        app(OrganizationContext::class)->set($org->id);
        $this->assertGreaterThanOrEqual(5, ServiceCatalogItem::query()->count());

        $form = IntakeForm::query()->firstOrFail();
        $this->assertSame(IntakeForm::STATUS_PUBLISHED, $form->status);
        $this->assertNotEmpty($form->public_token);
        $this->assertSame(1, $form->versions()->count());

        $audit = Activity::query()
            ->where('log_name', 'organization')
            ->where('event', 'onboarding_completed')
            ->firstOrFail();

        $this->assertSame('salon', $audit->properties['preset']);
        $this->assertTrue($audit->properties['created_intake_form']);

        // Revisiting /setup after completion redirects cleanly to /dashboard
        $this->actingAs($owner)
            ->get(route('setup.index'))
            ->assertRedirect(route('dashboard'));
    }

    public function test_owner_can_skip_starter_catalog_and_intake_form_during_setup(): void
    {
        $org = Organization::factory()->unboarded()->create();
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        $this->actingAs($owner)
            ->post(route('setup.store'), [
                'preset' => 'general',
                'name' => 'Blank Slate Ops',
                'timezone' => 'Asia/Manila',
                'phone' => '',
                'seed_catalog' => false,
                'create_intake_form' => false,
            ])
            ->assertRedirect(route('dashboard'));

        $this->assertTrue($org->fresh()->isOnboarded());

        app(OrganizationContext::class)->set($org->id);
        $this->assertSame(0, ServiceCatalogItem::query()->count());
        $this->assertSame(0, IntakeForm::query()->count());
    }

    public function test_staff_sees_waiting_state_on_setup_and_cannot_submit_setup(): void
    {
        $org = Organization::factory()->unboarded()->create(['name' => 'Pending Clinic']);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $this->actingAs($staff)
            ->get(route('setup.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('setup/index')
                ->where('canManage', false));

        $this->actingAs($staff)
            ->post(route('setup.store'), [
                'preset' => 'dental',
                'name' => 'Hijacked Name',
                'timezone' => 'Asia/Manila',
                'phone' => '',
                'seed_catalog' => true,
                'create_intake_form' => true,
            ])
            ->assertForbidden();

        $this->assertFalse($org->fresh()->isOnboarded());
    }
}
