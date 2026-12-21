<?php

namespace Tests\Feature\Settings;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\Organization;
use App\Models\OrganizationInvitation;
use App\Models\Payment;
use App\Models\User;
use App\Notifications\OrganizationInvitationNotification;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class OrganizationAndTeamTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_update_organization_name_and_timezone_honored_by_dashboard(): void
    {
        $this->travelTo('2026-12-21 17:30:00'); // Dec 21 UTC, Dec 22 Asia/Manila

        $organization = Organization::factory()->create([
            'name' => 'Harbor Studio',
            'timezone' => 'UTC',
            'default_currency' => 'PHP',
            'metadata' => ['preset' => ['key' => 'dental', 'version' => 1]],
        ]);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $client = Client::factory()->create();
            Payment::factory()->confirmed()->for($client)->create([
                'amount_minor' => 250000,
                'currency' => 'PHP',
                'paid_at' => '2026-12-21 17:00:00',
            ]);
        });

        $this->actingAs($owner)
            ->get(route('organization.edit'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('settings/organization')
                    ->where('organizationSettings.name', 'Harbor Studio')
                    ->where('organizationSettings.timezone', 'UTC')
                    ->where('organizationSettings.presetLabel', 'Dental')
                    ->where('workspaceOrganization.permissions.manageOrganization', true),
            );

        $this->actingAs($owner)
            ->patch(route('organization.update'), [
                'name' => 'Harbor Studio Davao',
                'timezone' => 'Asia/Manila',
            ])
            ->assertRedirect(route('organization.edit'));

        $fresh = $organization->fresh();
        $this->assertNotNull($fresh);
        $this->assertSame('Harbor Studio Davao', $fresh->name);
        $this->assertSame('Asia/Manila', $fresh->timezone);

        $this->actingAs($owner)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('summary.todayLabel', 'Dec 22, 2026')
                    ->where('summary.confirmedTotalMinor', 250000),
            );
    }

    public function test_staff_members_are_forbidden_from_organization_and_team_settings(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create();

        $invitation = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): OrganizationInvitation => OrganizationInvitation::factory()->create(['invited_by' => $owner->id]),
        );

        $this->actingAs($staff)
            ->get(route('profile.edit'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('workspaceOrganization.currentRole', OrganizationRole::Staff->value)
                    ->where('workspaceOrganization.permissions.manageOrganization', false)
                    ->where('workspaceOrganization.permissions.manageTeam', false)
                    ->where('workspaceOrganization.permissions.manageIntakeForms', false)
                    ->where('workspaceOrganization.permissions.voidOrReplacePayments', false),
            );

        $this->actingAs($staff)->get(route('organization.edit'))->assertForbidden();
        $this->actingAs($staff)->patch(route('organization.update'), [
            'name' => 'Blocked',
            'timezone' => 'Asia/Manila',
        ])->assertForbidden();

        $this->actingAs($staff)->get(route('team.index'))->assertForbidden();
        $this->actingAs($staff)->post(route('team.invites.store'), [
            'email' => 'new@example.com',
            'role' => OrganizationRole::Staff->value,
        ])->assertForbidden();
        $this->actingAs($staff)->delete(route('team.invites.destroy', $invitation))->assertForbidden();
        $this->actingAs($staff)->patch(route('team.members.update', $owner), [
            'role' => OrganizationRole::Staff->value,
        ])->assertForbidden();
        $this->actingAs($staff)->delete(route('team.members.destroy', $owner))->assertForbidden();
    }

    public function test_invite_link_creation_and_acceptance_works_when_public_registration_is_disabled(): void
    {
        config()->set('folix.allow_registration', false);
        Notification::fake();

        $organization = Organization::factory()->create(['name' => 'Metro Care']);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();

        $this->actingAs($owner)
            ->post(route('team.invites.store'), [
                'email' => 'NewStaff@Example.com',
                'role' => OrganizationRole::Staff->value,
            ])
            ->assertRedirect(route('team.index'));

        $invitation = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): OrganizationInvitation => OrganizationInvitation::query()->sole(),
        );

        $this->assertSame('newstaff@example.com', $invitation->email);
        $this->assertSame(OrganizationRole::Staff->value, $invitation->role);
        Notification::assertSentOnDemand(OrganizationInvitationNotification::class);

        auth()->logout();

        $this->get(route('invites.show', $invitation->token))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('Invites/Show')
                    ->where('status', 'pending')
                    ->where('accountMode', 'new')
                    ->where('invitation.organizationName', 'Metro Care')
                    ->where('invitation.email', 'newstaff@example.com')
                    ->where('invitation.role', OrganizationRole::Staff->value),
            );

        $this->post(route('invites.accept', $invitation->token), [
            'name' => 'Pat Frontdesk',
            'password' => 'StrongPass123!',
            'password_confirmation' => 'StrongPass123!',
        ])->assertRedirect(route('dashboard'));

        $this->assertAuthenticated();
        $newUser = User::query()->where('email', 'newstaff@example.com')->firstOrFail();
        $this->assertNotNull($newUser->email_verified_at);
        $this->assertSame(OrganizationRole::Staff->value, $newUser->roleInOrganization($organization));
        $this->assertNotNull(
            app(OrganizationContext::class)->run($organization->id, fn () => $invitation->fresh()?->accepted_at),
        );

        $this->get(route('invites.show', $invitation->token))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('status', 'accepted'),
            );

        $this->post(route('invites.accept', $invitation->token), [
            'name' => 'Replay Attempt',
            'password' => 'StrongPass123!',
            'password_confirmation' => 'StrongPass123!',
        ])->assertSessionHasErrors('invite');
    }

    public function test_expired_and_revoked_invitations_cannot_be_accepted(): void
    {
        $organization = Organization::factory()->create();
        $context = app(OrganizationContext::class);

        [$expired, $revoked] = $context->run($organization->id, fn (): array => [
            OrganizationInvitation::factory()->expired()->create(['email' => 'expired@example.com']),
            OrganizationInvitation::factory()->revoked()->create(['email' => 'revoked@example.com']),
        ]);

        $this->get(route('invites.show', $expired->token))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->where('status', 'expired'));

        $this->post(route('invites.accept', $expired->token), [
            'name' => 'Expired User',
            'password' => 'StrongPass123!',
            'password_confirmation' => 'StrongPass123!',
        ])->assertSessionHasErrors('invite');

        $this->get(route('invites.show', $revoked->token))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->where('status', 'revoked'));

        $this->post(route('invites.accept', $revoked->token), [
            'name' => 'Revoked User',
            'password' => 'StrongPass123!',
            'password_confirmation' => 'StrongPass123!',
        ])->assertSessionHasErrors('invite');
    }

    public function test_manages_member_roles_revokes_invites_and_protects_last_remaining_owner(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create();

        $invite = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): OrganizationInvitation => OrganizationInvitation::factory()->create(),
        );

        // Cannot demote or remove the only owner.
        $this->actingAs($owner)
            ->patch(route('team.members.update', $owner), ['role' => OrganizationRole::Staff->value])
            ->assertSessionHasErrors('role');

        $this->actingAs($owner)
            ->delete(route('team.members.destroy', $owner))
            ->assertSessionHasErrors('member');

        $this->assertTrue($owner->isOwnerOf($organization));

        // Promote staff to owner, now demoting original owner succeeds.
        $this->actingAs($owner)
            ->patch(route('team.members.update', $staff), ['role' => OrganizationRole::Owner->value])
            ->assertRedirect(route('team.index'));

        $this->assertTrue($staff->isOwnerOf($organization));

        $this->actingAs($staff)
            ->patch(route('team.members.update', $owner), ['role' => OrganizationRole::Staff->value])
            ->assertRedirect(route('team.index'));

        $this->assertSame(OrganizationRole::Staff->value, $owner->roleInOrganization($organization));

        // Remove staff member and revoke pending invite.
        $this->actingAs($staff)
            ->delete(route('team.members.destroy', $owner))
            ->assertRedirect(route('team.index'));

        $this->assertFalse($owner->belongsToOrganization($organization));

        $this->actingAs($staff)
            ->delete(route('team.invites.destroy', $invite))
            ->assertRedirect(route('team.index'));

        $this->assertTrue(
            app(OrganizationContext::class)->run($organization->id, fn (): bool => (bool) $invite->fresh()?->isRevoked()),
        );
    }

    public function test_blocks_cross_organization_team_and_invitation_management(): void
    {
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create();
        $ownerB = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create();

        $inviteA = app(OrganizationContext::class)->run(
            $orgA->id,
            fn (): OrganizationInvitation => OrganizationInvitation::factory()->create(['invited_by' => $ownerA->id]),
        );

        $this->actingAs($ownerB)
            ->get(route('team.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('members', 1)
                    ->where('members.0.id', $ownerB->id)
                    ->has('invitations', 0),
            );

        $this->actingAs($ownerB)
            ->delete(route('team.invites.destroy', $inviteA))
            ->assertNotFound();

        $this->actingAs($ownerB)
            ->patch(route('team.members.update', $ownerA), ['role' => OrganizationRole::Staff->value])
            ->assertNotFound();

        $this->actingAs($ownerB)
            ->delete(route('team.members.destroy', $ownerA))
            ->assertNotFound();
    }
}
