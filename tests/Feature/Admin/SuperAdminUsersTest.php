<?php

namespace Tests\Feature\Admin;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Organization;
use App\Models\User;
use App\Services\ImpersonationService;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class SuperAdminUsersTest extends TestCase
{
    use RefreshDatabase;

    public function test_guests_redirect_and_regular_users_get_403_on_admin_user_routes(): void
    {
        $org = Organization::factory()->create();
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $this->get(route('admin.users.index'))->assertRedirect(route('login'));
        $this->patch(route('admin.users.update-status', $staff), ['is_active' => false])
            ->assertRedirect(route('login'));

        foreach ([$owner, $staff] as $user) {
            $this->actingAs($user)
                ->get(route('admin.users.index'))
                ->assertForbidden();

            $this->actingAs($user)
                ->patch(route('admin.users.update-status', $owner), ['is_active' => false])
                ->assertForbidden();
        }
    }

    public function test_super_admin_lists_all_users_with_orgs_roles_presence_and_filters(): void
    {
        $orgAlpha = Organization::factory()->create(['name' => 'Alpha Clinic']);
        $orgBeta = Organization::factory()->create(['name' => 'Beta Studio']);

        $superAdmin = User::factory()->create([
            'name' => 'Platform Admin',
            'email' => 'admin@folix.test',
            'is_super_admin' => true,
            'last_seen_at' => now(),
        ]);

        $ownerAlpha = User::factory()->memberOf($orgAlpha, OrganizationRole::Owner->value)->create([
            'name' => 'Alice Owner',
            'email' => 'alice@alpha.test',
            'last_seen_at' => now()->subMinutes(2),
        ]);

        $staffAlpha = User::factory()->memberOf($orgAlpha, OrganizationRole::Staff->value)->create([
            'name' => 'Ben Staff',
            'email' => 'ben@alpha.test',
            'last_seen_at' => now()->subHour(),
        ]);

        $deactivatedBeta = User::factory()
            ->deactivated()
            ->memberOf($orgBeta, OrganizationRole::Staff->value)
            ->create([
                'name' => 'Cara Inactive',
                'email' => 'cara@beta.test',
                'last_seen_at' => now(),
            ]);

        // Test fallback presence via last_seen_at
        config(['session.driver' => 'array']);

        $this->actingAs($superAdmin)
            ->get(route('admin.users.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('admin/users')
                ->where('stats.total', 4)
                ->where('stats.online', 2)
                ->where('stats.active', 3)
                ->where('stats.deactivated', 1)
                ->has('users.data', 4)
                ->has('organizations', 2));

        // Search filter
        $this->actingAs($superAdmin)
            ->get(route('admin.users.index', ['search' => 'ben@alpha']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('users.data', 1)
                ->where('users.data.0.email', $staffAlpha->email)
                ->where('users.data.0.organizations.0.name', 'Alpha Clinic')
                ->where('users.data.0.organizations.0.role', 'staff'));

        // Organization filter
        $this->actingAs($superAdmin)
            ->get(route('admin.users.index', ['organization_id' => $orgBeta->id]))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('users.data', 1)
                ->where('users.data.0.id', $deactivatedBeta->id));

        // Role filter
        $this->actingAs($superAdmin)
            ->get(route('admin.users.index', ['role' => 'owner']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('users.data', 1)
                ->where('users.data.0.id', $ownerAlpha->id));

        // Status filters
        $this->actingAs($superAdmin)
            ->get(route('admin.users.index', ['status' => 'deactivated']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('users.data', 1)
                ->where('users.data.0.id', $deactivatedBeta->id));

        $this->actingAs($superAdmin)
            ->get(route('admin.users.index', ['status' => 'online']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('users.data', 2));

        // Database session driver presence check
        if (Schema::hasTable('sessions')) {
            config(['session.driver' => 'database']);
            DB::table('sessions')->insert([
                'id' => Str::random(40),
                'user_id' => $staffAlpha->id,
                'ip_address' => '127.0.0.1',
                'user_agent' => 'PHPUnit',
                'payload' => '',
                'last_activity' => now()->timestamp,
            ]);

            $this->actingAs($superAdmin)
                ->get(route('admin.users.index', ['status' => 'online']))
                ->assertOk()
                ->assertInertia(fn (AssertableInertia $page) => $page
                    ->where('stats.online', 1)
                    ->has('users.data', 1)
                    ->where('users.data.0.id', $staffAlpha->id)
                    ->where('users.data.0.isOnline', true));
        }
    }

    public function test_super_admin_can_deactivate_and_reactivate_user_blocking_login_sessions_and_impersonation(): void
    {
        $org = Organization::factory()->create(['name' => 'Harbor Dental']);
        $superAdmin = User::factory()->create(['is_super_admin' => true]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create([
            'password' => Hash::make('ValidPass123!'),
            'remember_token' => Str::random(20),
        ]);

        if (Schema::hasTable('sessions')) {
            DB::table('sessions')->insert([
                'id' => Str::random(40),
                'user_id' => $staff->id,
                'ip_address' => '127.0.0.1',
                'user_agent' => 'PHPUnit',
                'payload' => '',
                'last_activity' => now()->timestamp,
            ]);
        }

        $this->actingAs($superAdmin)
            ->patch(route('admin.users.update-status', $staff), ['is_active' => false])
            ->assertRedirect();

        $staff->refresh();
        $this->assertFalse($staff->isActive());
        $this->assertNotNull($staff->deactivated_at);
        $this->assertNull($staff->remember_token);

        if (Schema::hasTable('sessions')) {
            $this->assertSame(0, DB::table('sessions')->where('user_id', $staff->id)->count());
        }

        // Org activity log entry recorded
        $log = app(OrganizationContext::class)->run(
            $org->id,
            static fn (): Activity => Activity::query()->where('event', 'user_deactivated')->latest('id')->firstOrFail(),
        );
        $this->assertSame($staff->email, $log->properties['target_user_email'] ?? null);

        // Impersonation blocked for deactivated user
        $this->actingAs($superAdmin)
            ->post(route('admin.organizations.impersonate', $org), ['user_id' => $staff->id])
            ->assertStatus(422);

        // Login blocked for deactivated user
        auth()->logout();
        $this->post(route('login.store'), [
            'email' => $staff->email,
            'password' => 'ValidPass123!',
        ])->assertSessionHasErrors('email');
        $this->assertGuest();

        // Active session middleware logs out deactivated user on web and returns 403 on JSON
        $this->actingAs($staff)
            ->get(route('dashboard'))
            ->assertRedirect(route('login'))
            ->assertSessionHasErrors('account');
        $this->assertGuest();

        $this->actingAs($staff)
            ->getJson(route('dashboard'))
            ->assertForbidden();

        // Reactivate restores login and workspace access
        $this->actingAs($superAdmin)
            ->patch(route('admin.users.update-status', $staff), ['is_active' => true])
            ->assertRedirect();

        $staff->refresh();
        $this->assertTrue($staff->isActive());
        $this->assertNull($staff->deactivated_at);

        auth()->logout();
        $this->post(route('login.store'), [
            'email' => $staff->email,
            'password' => 'ValidPass123!',
        ])->assertRedirect(route('dashboard'));
        $this->assertAuthenticatedAs($staff);

        // Super admin still cannot deactivate self or another super admin
        $otherSuperAdmin = User::factory()->create(['is_super_admin' => true]);

        $this->actingAs($superAdmin)
            ->patch(route('admin.users.update-status', $superAdmin), ['is_active' => false])
            ->assertStatus(422);

        $this->actingAs($superAdmin)
            ->patch(route('admin.users.update-status', $otherSuperAdmin), ['is_active' => false])
            ->assertStatus(422);

        // Ensure impersonation service helper remains clean
        $this->assertFalse(app(ImpersonationService::class)->isImpersonating());
    }
}
