<?php

namespace Tests\Feature\Admin;

use App\Enums\OrganizationRole;
use App\Mail\OwnerWorkspaceInvitationMail;
use App\Models\Activity;
use App\Models\Organization;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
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
            'organization_name' => 'Pilot',
            'owner_email' => 'pilot@example.com',
        ])->assertRedirect(route('login'));

        foreach ([$owner, $staff] as $user) {
            $this->actingAs($user)
                ->get(route('admin.index'))
                ->assertForbidden();

            $this->actingAs($user)
                ->post(route('admin.organizations.store'), [
                    'organization_name' => 'Pilot',
                    'owner_email' => 'pilot@example.com',
                ])
                ->assertForbidden();

            $this->actingAs($user)
                ->patch(route('admin.organizations.update-subscription', $org), [
                    'plan_tier' => 'standard',
                    'subscription_status' => 'active',
                ])
                ->assertForbidden();
        }
    }

    public function test_super_admin_provisions_org_with_temp_password_email_rejects_duplicate_and_never_logs_password(): void
    {
        Mail::fake();

        $adminOrg = Organization::factory()->create(['name' => 'Folix HQ']);
        $superAdmin = User::factory()->memberOf($adminOrg, OrganizationRole::Owner->value)->create([
            'is_super_admin' => true,
        ]);

        $this->actingAs($superAdmin)
            ->post(route('admin.organizations.store'), [
                'organization_name' => 'Pilot Smile Clinic',
                'owner_name' => 'Dr. Pilot',
                'owner_email' => 'new-owner@pilot.test',
                'trial_duration_days' => 14,
            ])
            ->assertRedirect();

        $newOrg = Organization::query()
            ->where('name', 'Pilot Smile Clinic')
            ->firstOrFail();

        $this->assertFalse($newOrg->isOnboarded());
        $this->assertSame(Organization::PLAN_FREE_TRIAL, $newOrg->plan_tier);
        $this->assertSame(Organization::SUBSCRIPTION_PENDING_TRIAL, $newOrg->subscription_status);
        $this->assertSame(14, $newOrg->trial_duration_days);

        $newOwner = User::query()->where('email', 'new-owner@pilot.test')->firstOrFail();
        $this->assertTrue($newOwner->isOwnerOf($newOrg));
        $this->assertTrue($newOwner->must_change_password);
        $this->assertNotNull($newOwner->email_verified_at);

        $sentTempPassword = null;
        Mail::assertQueued(OwnerWorkspaceInvitationMail::class, function (OwnerWorkspaceInvitationMail $mail) use (&$sentTempPassword): bool {
            $sentTempPassword = $mail->temporaryPassword;

            return $mail->hasTo('new-owner@pilot.test')
                && $mail->organizationName === 'Pilot Smile Clinic'
                && $mail->trialDurationDays === 14
                && strlen($mail->temporaryPassword) === 12;
        });

        $this->assertNotNull($sentTempPassword);
        $this->assertTrue(Hash::check((string) $sentTempPassword, $newOwner->password));

        // Plaintext temp password must never appear in activity_log
        app(OrganizationContext::class)->set($newOrg->id);
        $audit = Activity::query()
            ->where('log_name', 'organization')
            ->where('event', 'provisioned')
            ->firstOrFail();
        $this->assertStringNotContainsString((string) $sentTempPassword, json_encode($audit->properties));

        // Duplicate email must return 422
        $this->actingAs($superAdmin)
            ->postJson(route('admin.organizations.store'), [
                'organization_name' => 'Duplicate Clinic',
                'owner_email' => 'new-owner@pilot.test',
                'trial_duration_days' => 30,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['owner_email']);

        // Resend credentials rotates password hash & resends mail
        $oldHash = $newOwner->password;
        $this->actingAs($superAdmin)
            ->post(route('admin.organizations.resend-credentials', $newOrg))
            ->assertRedirect();

        $newOwner->refresh();
        $this->assertNotSame($oldHash, $newOwner->password);
        $this->assertTrue($newOwner->must_change_password);
        Mail::assertQueued(OwnerWorkspaceInvitationMail::class, 2);
    }

    public function test_owner_starts_trial_and_clears_must_change_password_during_setup(): void
    {
        $org = Organization::factory()->unboarded()->create([
            'name' => 'Trial Clinic',
            'trial_duration_days' => 21,
        ]);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create([
            'must_change_password' => true,
        ]);

        $this->actingAs($owner)
            ->get(route('setup.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('setup/index')
                ->where('needsTrialStart', true)
                ->where('mustChangePassword', true));

        $this->actingAs($owner)
            ->post(route('setup.start-trial'))
            ->assertRedirect();

        $org->refresh();
        $this->assertSame(Organization::SUBSCRIPTION_TRIALING, $org->subscription_status);
        $this->assertNotNull($org->trial_started_at);
        $this->assertNotNull($org->trial_ends_at);
        $this->assertSame(21, $org->trialDaysRemaining());

        // Weak passwords must be rejected even outside production.
        $this->actingAs($owner)
            ->post(route('setup.store'), [
                'preset' => 'general',
                'name' => 'Trial Clinic Final',
                'timezone' => 'Asia/Manila',
                'phone' => '',
                'new_password' => 'weak1234',
                'new_password_confirmation' => 'weak1234',
                'seed_catalog' => false,
                'create_intake_form' => false,
            ])
            ->assertSessionHasErrors('new_password');

        $this->assertTrue($owner->fresh()->must_change_password);

        $this->actingAs($owner)
            ->post(route('setup.store'), [
                'preset' => 'general',
                'name' => 'Trial Clinic Final',
                'timezone' => 'Asia/Manila',
                'phone' => '',
                'new_password' => 'BrandNewPass123!',
                'new_password_confirmation' => 'BrandNewPass123!',
                'seed_catalog' => false,
                'create_intake_form' => false,
            ])
            ->assertRedirect(route('dashboard'));

        $this->assertTrue($org->fresh()->isOnboarded());
        $this->assertFalse($owner->fresh()->must_change_password);
        $this->assertTrue(Hash::check('BrandNewPass123!', $owner->fresh()->password));
    }

    public function test_subscription_gate_blocks_expired_and_suspended_orgs_and_public_intake(): void
    {
        $expiredOrg = Organization::factory()->create([
            'plan_tier' => Organization::PLAN_FREE_TRIAL,
            'subscription_status' => Organization::SUBSCRIPTION_TRIALING,
            'trial_started_at' => now()->subDays(31),
            'trial_ends_at' => now()->subDay(),
        ]);
        $owner = User::factory()->memberOf($expiredOrg, OrganizationRole::Owner->value)->create();

        $form = app(DentalPreset::class)->applyTo($expiredOrg);
        app(OrganizationContext::class)->run($expiredOrg->id, fn () => $form->publish());

        $this->actingAs($owner)
            ->get(route('dashboard'))
            ->assertRedirect(route('subscription.expired'));

        $this->actingAs($owner)
            ->get(route('workspace.clients.index'))
            ->assertRedirect(route('subscription.expired'));

        $this->actingAs($owner)
            ->getJson(route('workspace.clients.search', ['q' => 'a']))
            ->assertStatus(402);

        $this->actingAs($owner)
            ->get(route('subscription.expired'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('subscription-expired')
                ->where('status', 'expired'));

        // Public intake shows polite unavailable state
        $this->get(route('intake.show', $form))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('intake/show')
                ->where('form.isOpen', false)
                ->where('form.unavailableReason', 'subscription_inactive'));

        // Super admin can reactivate subscription
        $adminOrg = Organization::factory()->create();
        $superAdmin = User::factory()->memberOf($adminOrg, OrganizationRole::Owner->value)->create([
            'is_super_admin' => true,
        ]);

        $this->actingAs($superAdmin)
            ->patch(route('admin.organizations.update-subscription', $expiredOrg), [
                'plan_tier' => Organization::PLAN_STANDARD,
                'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
                'trial_ends_at' => null,
                'subscription_ends_at' => now()->addDays(30)->format('Y-m-d'),
            ])
            ->assertRedirect();

        $expiredOrg->refresh();
        $this->assertTrue($expiredOrg->hasActiveAccess());
        $this->assertSame(Organization::PLAN_STANDARD, $expiredOrg->plan_tier);

        $this->actingAs($owner)
            ->withSession(['active_organization_id' => $expiredOrg->id])
            ->get(route('dashboard'))
            ->assertOk();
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
