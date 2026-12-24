<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class ImpersonationTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $orgOverrides
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithOwnerAndStaff(array $orgOverrides = []): array
    {
        $name = is_string($orgOverrides['name'] ?? null) ? $orgOverrides['name'] : 'Bajada Dental';

        $org = Organization::query()->create(array_merge([
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(5)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'accepts_third_party_payers' => true,
        ], $orgOverrides));

        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create([
            'name' => 'Dr. Liza Owner',
        ]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create([
            'name' => 'Carlo Staff',
        ]);

        return [$org, $owner, $staff];
    }

    private function createSuperAdmin(string $name = 'Folix Support Admin'): User
    {
        $admin = User::factory()->create(['name' => $name]);
        $admin->forceFill(['is_super_admin' => true])->save();

        return $admin;
    }

    public function test_super_admin_dashboard_exposes_org_members_without_lazy_loading_or_including_super_admins(): void
    {
        $superAdmin = $this->createSuperAdmin();
        $secondSuperAdmin = $this->createSuperAdmin('Other Platform Admin');
        [$org, $owner, $staff] = $this->createOrgWithOwnerAndStaff();

        // Even if a super admin row existed in pivot, it must never appear in View As members.
        $org->users()->attach($secondSuperAdmin->id, ['role' => OrganizationRole::Owner->value]);

        $this->actingAs($superAdmin)
            ->get('/admin')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('admin/index')
                ->has('organizations.data', 1)
                ->has('organizations.data.0.members', 2)
                ->where('organizations.data.0.members.0.id', $owner->id)
                ->where('organizations.data.0.members.0.role', 'owner')
                ->where('organizations.data.0.members.1.id', $staff->id)
                ->where('organizations.data.0.members.1.role', 'staff')
            );
    }

    public function test_super_admin_can_impersonate_owner_and_staff_respecting_role_boundaries_and_leave_cleanly(): void
    {
        $superAdmin = $this->createSuperAdmin();
        [$org, $owner, $staff] = $this->createOrgWithOwnerAndStaff();

        // Start impersonating staff
        $this->actingAs($superAdmin)
            ->post("/admin/organizations/{$org->id}/impersonate", [
                'user_id' => $staff->id,
            ])
            ->assertRedirect('/dashboard');

        $this->assertAuthenticatedAs($staff);

        // Staff can view shared workspace pages with active impersonation prop
        $this->get('/workspace/clients')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/clients/index')
                ->where('impersonation.active', true)
                ->where('impersonation.impersonator_name', $superAdmin->name)
                ->where('impersonation.target_user_name', $staff->name)
                ->where('impersonation.target_role', 'staff')
                ->where('impersonation.organization_name', $org->name)
            );

        // Staff is still blocked from owner-only pages (403)
        $this->get('/workspace/reports')->assertForbidden();

        // Leave restores Super Admin back to /admin
        $this->post('/impersonation/leave')
            ->assertRedirect('/admin');

        $this->assertAuthenticatedAs($superAdmin);

        $this->get('/admin')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('admin/index')
                ->where('impersonation', null)
            );

        // Now impersonate owner — owner can view /workspace/reports
        $this->post("/admin/organizations/{$org->id}/impersonate", [
            'user_id' => $owner->id,
        ])->assertRedirect('/dashboard');

        $this->assertAuthenticatedAs($owner);
        $this->get('/workspace/reports')->assertOk();

        $this->post('/impersonation/leave')->assertRedirect('/admin');
        $this->assertAuthenticatedAs($superAdmin);
    }

    public function test_non_super_admins_cannot_impersonate_and_super_admin_cannot_impersonate_invalid_targets(): void
    {
        $superAdmin = $this->createSuperAdmin();
        $otherSuperAdmin = $this->createSuperAdmin('Peer Super Admin');
        [$orgA, $ownerA, $staffA] = $this->createOrgWithOwnerAndStaff(['name' => 'Org Alpha']);
        [$orgB, $ownerB] = $this->createOrgWithOwnerAndStaff(['name' => 'Org Beta']);

        // Owner & Staff receive 403 on impersonate endpoint
        $this->actingAs($ownerA)
            ->post("/admin/organizations/{$orgA->id}/impersonate", ['user_id' => $staffA->id])
            ->assertForbidden();

        $this->actingAs($staffA)
            ->post("/admin/organizations/{$orgA->id}/impersonate", ['user_id' => $ownerA->id])
            ->assertForbidden();

        // Super Admin cannot impersonate another Super Admin (403), even if linked in pivot
        $orgA->users()->attach($otherSuperAdmin->id, ['role' => OrganizationRole::Owner->value]);

        $this->actingAs($superAdmin)
            ->post("/admin/organizations/{$orgA->id}/impersonate", ['user_id' => $otherSuperAdmin->id])
            ->assertForbidden();

        // Super Admin cannot impersonate a user belonging to a different organization (403)
        $this->actingAs($superAdmin)
            ->post("/admin/organizations/{$orgA->id}/impersonate", ['user_id' => $ownerB->id])
            ->assertForbidden();

        // Non-impersonating user hitting /impersonation/leave gets 403
        $this->actingAs($ownerA)
            ->post('/impersonation/leave')
            ->assertForbidden();

        $this->assertNotNull($orgB->id);
    }

    public function test_actions_while_impersonating_record_dual_actor_attribution_and_preserve_revertability(): void
    {
        $superAdmin = $this->createSuperAdmin('Support Jane');
        [$org, $owner] = $this->createOrgWithOwnerAndStaff();

        $catalogItem = app(OrganizationContext::class)->run($org->id, static fn (): ServiceCatalogItem => ServiceCatalogItem::query()->create([
            'name' => 'Oral Prophylaxis',
            'category' => 'Preventive',
            'default_price_minor' => 120000,
            'default_duration_minutes' => 45,
            'is_active' => true,
        ]));

        $this->actingAs($superAdmin)
            ->post("/admin/organizations/{$org->id}/impersonate", ['user_id' => $owner->id])
            ->assertRedirect('/dashboard');

        // Perform a client creation and a revertable service catalog archive while impersonating
        $this->post('/workspace/clients', [
            'display_name' => 'Maria Clara',
            'phone' => '+63 917 123 4567',
        ])->assertSessionHasNoErrors();

        $this->post("/workspace/service-catalog/{$catalogItem->id}/toggle")
            ->assertRedirect();

        // Activity Log UI exposes support attribution cleanly and keeps catalog archive revertable
        $this->get('/workspace/activity-log')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/activity-log/index')
                ->where('activities.data.0.actorName', $owner->name)
                ->where('activities.data.0.impersonatedByName', 'Support Jane')
                ->where('activities.data.0.can_revert', true)
            );

        $this->post('/impersonation/leave')->assertRedirect('/admin');

        $activities = app(OrganizationContext::class)->run(
            $org->id,
            static fn () => Activity::query()->orderBy('id')->get(),
        );

        $started = $activities->firstWhere('event', 'started');
        $this->assertNotNull($started);
        $this->assertSame('impersonation', $started->log_name);
        $this->assertSame($superAdmin->id, (int) $started->causer_id);
        $this->assertSame($owner->id, $started->properties['target_user_id'] ?? null);

        $clientCreated = $activities->first(static fn (Activity $a): bool => $a->log_name === 'clients');
        $this->assertNotNull($clientCreated);
        $this->assertSame($owner->id, (int) $clientCreated->causer_id);
        $this->assertSame($superAdmin->id, $clientCreated->properties['impersonated_by_user_id'] ?? null);
        $this->assertSame('Support Jane', $clientCreated->properties['impersonated_by_name'] ?? null);

        $catalogArchived = $activities->firstWhere('event', 'catalog_archived');
        $this->assertNotNull($catalogArchived);
        $this->assertSame($owner->id, (int) $catalogArchived->causer_id);
        $this->assertSame($superAdmin->id, $catalogArchived->properties['impersonated_by_user_id'] ?? null);
        $this->assertSame('Support Jane', $catalogArchived->properties['impersonated_by_name'] ?? null);
        $this->assertFalse((bool) ($catalogArchived->properties['to_is_active'] ?? true));

        $ended = $activities->firstWhere('event', 'ended');
        $this->assertNotNull($ended);
        $this->assertSame('impersonation', $ended->log_name);
        $this->assertSame($superAdmin->id, (int) $ended->causer_id);
    }

    public function test_sensitive_account_mutations_and_direct_admin_access_are_blocked_while_impersonating(): void
    {
        $superAdmin = $this->createSuperAdmin();
        [$org, $owner] = $this->createOrgWithOwnerAndStaff();

        $this->actingAs($superAdmin)
            ->post("/admin/organizations/{$org->id}/impersonate", ['user_id' => $owner->id])
            ->assertRedirect('/dashboard');

        // Direct /admin access blocked
        $this->get('/admin')->assertForbidden();
        $this->post('/admin/organizations', [
            'organization_name' => 'Blocked Org',
            'owner_email' => 'blocked@example.com',
        ])->assertForbidden();

        // Password update blocked
        $this->put('/settings/password', [
            'current_password' => 'password',
            'password' => 'NewPassword123!',
            'password_confirmation' => 'NewPassword123!',
        ])->assertForbidden();

        // Account deletion blocked
        $this->delete('/settings/profile', [
            'password' => 'password',
        ])->assertForbidden();

        // Two-factor authentication mutation blocked
        $this->withSession(['auth.password_confirmed_at' => time()])
            ->post('/user/two-factor-authentication')
            ->assertForbidden();

        $this->assertNotNull($owner->fresh());
    }

    public function test_leave_works_on_unboarded_and_expired_organizations_and_logout_clears_impersonation(): void
    {
        $superAdmin = $this->createSuperAdmin();

        [$unboardedOrg, $unboardedOwner] = $this->createOrgWithOwnerAndStaff([
            'name' => 'Unboarded Workspace',
            'onboarding_completed_at' => null,
            'plan_tier' => Organization::PLAN_FREE_TRIAL,
            'subscription_status' => Organization::SUBSCRIPTION_PENDING_TRIAL,
        ]);

        [$expiredOrg, $expiredOwner] = $this->createOrgWithOwnerAndStaff([
            'name' => 'Expired Workspace',
            'plan_tier' => Organization::PLAN_FREE_TRIAL,
            'subscription_status' => Organization::SUBSCRIPTION_EXPIRED,
            'trial_ends_at' => now()->subDay(),
        ]);

        // Unboarded org redirects to /setup and still allows clean leave
        $this->actingAs($superAdmin)
            ->post("/admin/organizations/{$unboardedOrg->id}/impersonate", ['user_id' => $unboardedOwner->id])
            ->assertRedirect('/dashboard');

        $this->get('/dashboard')->assertRedirect('/setup');
        $this->get('/setup')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('setup/index')
                ->where('impersonation.active', true)
            );

        $this->post('/impersonation/leave')->assertRedirect('/admin');
        $this->assertAuthenticatedAs($superAdmin);

        // Expired org redirects to /subscription-expired and still allows clean leave
        $this->post("/admin/organizations/{$expiredOrg->id}/impersonate", ['user_id' => $expiredOwner->id])
            ->assertRedirect('/dashboard');

        $this->get('/dashboard')->assertRedirect('/subscription-expired');
        $this->get('/subscription-expired')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('subscription-expired')
                ->where('impersonation.active', true)
            );

        $this->post('/impersonation/leave')->assertRedirect('/admin');
        $this->assertAuthenticatedAs($superAdmin);

        // Logout while impersonating wipes impersonation session state
        $this->post("/admin/organizations/{$expiredOrg->id}/impersonate", ['user_id' => $expiredOwner->id])
            ->assertRedirect('/dashboard');

        $this->post('/logout')->assertRedirect('/');
        $this->assertGuest();
        $this->assertNull(session('impersonation.impersonator_id'));
    }
}
