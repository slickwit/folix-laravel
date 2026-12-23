<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class Phase4HardeningTest extends TestCase
{
    use RefreshDatabase;

    public function test_brand_new_empty_organization_loads_all_workspace_pages_without_lazy_loading_or_zero_division_errors(): void
    {
        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
        ]);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        // Dashboard shows onboarding checklist for 0 clients and 0 service records
        $this->actingAs($owner)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->component('dashboard')
                ->where('hasOrganization', true)
                ->where('summary.showOnboarding', true)
                ->where('summary.confirmedTotalMinor', 0)
                ->where('summary.revenueDeltaPercent', null),
            );

        $routes = [
            route('workspace.check-ins.index'),
            route('workspace.appointments.index'),
            route('workspace.follow-ups.index'),
            route('workspace.clients.index'),
            route('workspace.service-records.index'),
            route('workspace.payments.index'),
            route('workspace.service-catalog.index'),
            route('workspace.receivables.index'),
            route('workspace.reports.index'),
            route('workspace.activity-log.index'),
        ];

        foreach ($routes as $url) {
            $this->actingAs($owner)->get($url)->assertOk();
        }
    }

    public function test_custom_branded_inertia_error_pages_render_for_403_and_404(): void
    {
        $org = Organization::factory()->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        // 403 on owner-only route
        $this->actingAs($staff)
            ->get(route('workspace.reports.index'))
            ->assertForbidden()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->component('error')
                ->where('status', 403),
            );

        // 404 on unknown route
        $this->actingAs($staff)
            ->get('/workspace/this-route-does-not-exist-404')
            ->assertNotFound()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->component('error')
                ->where('status', 404),
            );
    }
}
