<?php

namespace Tests\Feature\Auth;

use App\Enums\OrganizationRole;
use App\Enums\WorkspacePermission;
use App\Http\Middleware\ResolveWorkspaceOrganization;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\User;
use App\Support\OrganizationContext;
use App\Support\RolePermissionSync;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Inertia\Testing\AssertableInertia;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class OrganizationPermissionsTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_in_org_a_and_staff_in_org_b_only_has_owner_abilities_inside_org_a(): void
    {
        $context = app(OrganizationContext::class);
        $orgA = Organization::factory()->create(['name' => 'Alpha Org']);
        $orgB = Organization::factory()->create(['name' => 'Beta Org']);

        $user = User::factory()
            ->memberOf($orgA, OrganizationRole::Owner->value)
            ->memberOf($orgB, OrganizationRole::Staff->value)
            ->create();

        [$paymentA, $clientB, $pendingB, $confirmedB] = [
            $context->run($orgA->id, fn (): Payment => Payment::factory()->confirmed()->for(Client::factory()->create())->create()),
            ...$context->run($orgB->id, function (): array {
                $client = Client::factory()->create();

                return [
                    $client,
                    Payment::factory()->for($client)->create(),
                    Payment::factory()->confirmed()->for($client)->create(),
                ];
            }),
        ];

        // Inside Org A: user is owner.
        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgA->id])
            ->get(route('organization.edit'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('workspaceOrganization.id', $orgA->id)
                    ->where('workspaceOrganization.currentRole', OrganizationRole::Owner->value)
                    ->where('workspaceOrganization.permissions.manageOrganization', true)
                    ->where('workspaceOrganization.permissions.manageTeam', true)
                    ->where('workspaceOrganization.permissions.manageIntakeForms', true)
                    ->where('workspaceOrganization.permissions.voidOrReplacePayments', true),
            );

        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgA->id])
            ->get(route('team.index'))
            ->assertOk();

        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgA->id])
            ->get(route('workspace.intake-forms.index'))
            ->assertOk();

        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgA->id])
            ->post(route('workspace.payments.void', $paymentA), ['reason' => 'Owner correction'])
            ->assertRedirect();

        // Switch SAME user instance to Org B: user is staff only — zero bleed from Org A.
        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgB->id])
            ->get(route('profile.edit'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('workspaceOrganization.id', $orgB->id)
                    ->where('workspaceOrganization.currentRole', OrganizationRole::Staff->value)
                    ->where('workspaceOrganization.permissions.manageOrganization', false)
                    ->where('workspaceOrganization.permissions.manageTeam', false)
                    ->where('workspaceOrganization.permissions.manageIntakeForms', false)
                    ->where('workspaceOrganization.permissions.voidOrReplacePayments', false),
            );

        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgB->id])
            ->get(route('organization.edit'))
            ->assertForbidden();

        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgB->id])
            ->get(route('team.index'))
            ->assertForbidden();

        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgB->id])
            ->get(route('workspace.intake-forms.index'))
            ->assertForbidden();

        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgB->id])
            ->post(route('workspace.payments.void', $confirmedB), ['reason' => 'Blocked'])
            ->assertForbidden();

        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgB->id])
            ->post(route('workspace.payments.replace', $confirmedB), [
                'amount' => '100',
                'method' => 'cash',
                'payer_type' => 'client',
                'paid_at' => '2026-12-22T10:00',
                'reason' => 'Blocked',
            ])
            ->assertForbidden();

        // Staff CAN create and confirm payments in Org B.
        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgB->id])
            ->post(route('workspace.payments.store'), [
                'client_id' => $clientB->id,
                'amount' => '500',
                'method' => 'cash',
                'status' => 'confirmed',
                'payer_type' => 'client',
                'paid_at' => '2026-12-22T10:00',
            ])
            ->assertRedirect();

        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgB->id])
            ->post(route('workspace.payments.confirm', $pendingB), [
                'paid_at' => '2026-12-22T10:05',
            ])
            ->assertRedirect();

        // Switch back to Org A: owner abilities remain intact.
        $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $orgA->id])
            ->get(route('organization.edit'))
            ->assertOk();
    }

    public function test_updating_and_removing_member_keeps_spatie_team_roles_in_sync(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $member = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create();

        $this->actingAs($member)->get(route('organization.edit'))->assertForbidden();

        $this->actingAs($owner)
            ->patch(route('team.members.update', $member), ['role' => OrganizationRole::Owner->value])
            ->assertRedirect(route('team.index'));

        $this->assertTrue($member->hasWorkspaceRole(OrganizationRole::Owner, $organization));
        $this->actingAs($member)->get(route('organization.edit'))->assertOk();

        $this->actingAs($owner)
            ->patch(route('team.members.update', $member), ['role' => OrganizationRole::Staff->value])
            ->assertRedirect(route('team.index'));

        $this->assertTrue($member->hasWorkspaceRole(OrganizationRole::Staff, $organization));
        $this->assertFalse($member->hasWorkspacePermission(WorkspacePermission::OrganizationManage, $organization));
        $this->actingAs($member)->get(route('organization.edit'))->assertForbidden();

        $this->actingAs($owner)
            ->delete(route('team.members.destroy', $member))
            ->assertRedirect(route('team.index'));

        $remainingRoleRows = DB::table(config('permission.table_names.model_has_roles'))
            ->where('organization_id', $organization->id)
            ->where('model_id', $member->id)
            ->count();

        $this->assertSame(0, $remainingRoleRows);
    }

    public function test_role_permission_seeder_is_deterministic_and_idempotent(): void
    {
        RolePermissionSync::syncCatalog();
        RolePermissionSync::syncCatalog();

        $this->assertSame(count(WorkspacePermission::cases()), Permission::query()->count());
        $this->assertSame(2, Role::query()->whereNull('organization_id')->count());

        $ownerRole = Role::query()->where('name', OrganizationRole::Owner->value)->whereNull('organization_id')->firstOrFail();
        $staffRole = Role::query()->where('name', OrganizationRole::Staff->value)->whereNull('organization_id')->firstOrFail();

        $this->assertCount(count(WorkspacePermission::cases()), $ownerRole->permissions);
        $this->assertCount(count(RolePermissionSync::permissionsForRole(OrganizationRole::Staff)), $staffRole->permissions);
        $this->assertTrue($ownerRole->hasPermissionTo(WorkspacePermission::AttachmentsDelete->value));
        $this->assertFalse($staffRole->hasPermissionTo(WorkspacePermission::AttachmentsDelete->value));
        $this->assertTrue($staffRole->hasPermissionTo(WorkspacePermission::PaymentsConfirm->value));
        $this->assertTrue($staffRole->hasPermissionTo(WorkspacePermission::AppointmentsManage->value));
        $this->assertFalse($staffRole->hasPermissionTo(WorkspacePermission::PaymentsVoid->value));
    }
}
