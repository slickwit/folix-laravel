<?php

namespace Tests\Feature\Admin;

use App\Enums\OrganizationRole;
use App\Models\Organization;
use App\Models\OrganizationInvitation;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class SuperAdminDashboardTest extends TestCase
{
    use RefreshDatabase;

    public function test_guests_redirect_and_regular_users_receive_403_on_admin_routes(): void
    {
        $org = Organization::factory()->create();
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $this->get(route('admin.index'))->assertRedirect(route('login'));
        $this->post(route('admin.organizations.store'), [
            'owner_email' => 'pilot@example.com',
        ])->assertRedirect(route('login'));

        foreach ([$owner, $staff] as $user) {
            $this->actingAs($user)
                ->get(route('admin.index'))
                ->assertForbidden();

            $this->actingAs($user)
                ->post(route('admin.organizations.store'), [
                    'owner_email' => 'pilot@example.com',
                ])
                ->assertForbidden();
        }
    }

    public function test_super_admin_can_provision_unboarded_organization_and_invited_owner_lands_on_setup(): void
    {
        Notification::fake();

        $adminOrg = Organization::factory()->create(['name' => 'Folix HQ']);
        $superAdmin = User::factory()->memberOf($adminOrg, OrganizationRole::Owner->value)->create([
            'is_super_admin' => true,
        ]);

        $this->actingAs($superAdmin)
            ->get(route('admin.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('admin/index')
                ->where('stats.total', 1));

        $this->actingAs($superAdmin)
            ->post(route('admin.organizations.store'), [
                'owner_email' => 'new-owner@pilot.test',
                'organization_name' => 'Pilot Smile Clinic',
            ])
            ->assertRedirect();

        $newOrg = Organization::query()
            ->where('name', 'Pilot Smile Clinic')
            ->firstOrFail();

        $this->assertFalse($newOrg->isOnboarded());

        $invitation = OrganizationInvitation::withoutGlobalScopes()
            ->where('organization_id', $newOrg->id)
            ->where('email', 'new-owner@pilot.test')
            ->where('role', OrganizationRole::Owner->value)
            ->firstOrFail();

        // Admin dashboard now lists the pending invite with a copyable URL
        $this->actingAs($superAdmin)
            ->get(route('admin.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('stats.total', 2)
                ->where('stats.pendingSetup', 1)
                ->where('organizations.data.0.name', 'Pilot Smile Clinic')
                ->where('organizations.data.0.isOnboarded', false)
                ->where('organizations.data.0.pendingInvite.email', 'new-owner@pilot.test')
                ->where('organizations.data.0.pendingInvite.url', route('invites.show', ['token' => $invitation->token])));

        // Accept the invite as a new guest user
        $this->post('/logout');

        $this->post(route('invites.accept', ['token' => $invitation->token]), [
            'name' => 'Dr. Pilot Owner',
            'password' => 'StrongPass123!',
            'password_confirmation' => 'StrongPass123!',
        ])->assertRedirect(route('dashboard'));

        $newOwner = User::query()->where('email', 'new-owner@pilot.test')->firstOrFail();
        $this->assertTrue($newOwner->isOwnerOf($newOrg));
        $this->assertAuthenticatedAs($newOwner);

        // Following redirect to /dashboard hits EnsureOrganizationOnboarded -> /setup
        $this->actingAs($newOwner)
            ->get(route('dashboard'))
            ->assertRedirect(route('setup.index'));
    }

    public function test_make_super_admin_artisan_command_promotes_user(): void
    {
        $user = User::factory()->create([
            'email' => 'ops@folix.test',
            'is_super_admin' => false,
        ]);

        $this->artisan('folix:make-super-admin', ['email' => 'ops@folix.test'])
            ->assertSuccessful();

        $this->assertTrue($user->fresh()->isSuperAdmin());
    }
}
