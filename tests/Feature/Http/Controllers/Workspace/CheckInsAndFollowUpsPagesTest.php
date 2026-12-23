<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Enums\WorkspacePermission;
use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class CheckInsAndFollowUpsPagesTest extends TestCase
{
    use RefreshDatabase;

    public function test_check_ins_page_filters_searches_paginates_handles_org_tz_and_isolates_orgs(): void
    {
        // 2026-12-20 18:00:00 UTC == 2026-12-21 02:00:00 Asia/Manila
        $this->travelTo('2026-12-20 18:00:00');

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $otherOrg = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $form = app(DentalPreset::class)->applyTo($org);
        $otherForm = app(DentalPreset::class)->applyTo($otherOrg);

        $createdIds = [];
        $version = null;

        $context->run($org->id, function () use ($form, $org, &$createdIds, &$version): void {
            $version = $form->publish();
            $client = Client::factory()->create(['display_name' => 'Ana Morales', 'phone' => '+63 917 555 0100']);

            $linked = $form->submit($version, [
                'answers' => [
                    'full_name' => 'Ana Morales',
                    'mobile_number' => '+63 917 555 0100',
                ],
                'consented_at' => now(),
                'signature_path' => "signatures/{$org->id}/ana.png",
                'signer_name' => 'Ana Morales',
                'signer_relationship' => 'Self',
                'submitted_at' => CarbonImmutable::parse('2026-12-20 18:00:00', 'UTC'), // 2026-12-21 Manila
            ]);
            $linked->linkClient($client, User::factory()->create());
            $createdIds['linked'] = $linked->id;

            $unlinked = $form->submit($version, [
                'answers' => [
                    'full_name' => 'Pedro Reyes',
                    'mobile_number' => '+63 918 222 3333',
                ],
                'consented_at' => now(),
                'signature_path' => "signatures/{$org->id}/pedro.png",
                'signer_name' => 'Pedro Reyes',
                'signer_relationship' => 'Self',
                'submitted_at' => CarbonImmutable::parse('2026-12-20 14:00:00', 'UTC'), // 2026-12-20 Manila
            ]);
            $createdIds['unlinked'] = $unlinked->id;
        });

        $otherSubmissionId = $context->run($otherOrg->id, function () use ($otherForm, $otherOrg): string {
            $otherVersion = $otherForm->publish();
            $otherSub = $otherForm->submit($otherVersion, [
                'answers' => [
                    'full_name' => 'Secret Other Org Respondent',
                    'mobile_number' => '+63 999 000 0000',
                ],
                'consented_at' => now(),
                'signature_path' => "signatures/{$otherOrg->id}/secret.png",
                'signer_name' => 'Secret Other Org Respondent',
                'signer_relationship' => 'Self',
            ]);

            return $otherSub->id;
        });

        // Owner & staff can access Check-Ins, with accurate counts & sidebar badge
        $this->actingAs($staff)
            ->get(route('workspace.check-ins.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/check-ins/index')
                    ->where('counts.all', 2)
                    ->where('counts.unlinked', 1)
                    ->where('counts.linked', 1)
                    ->where('workspaceOrganization.sidebarCounts.unlinkedCheckIns', 1)
                    ->has('submissions.data', 2),
            );

        // Status filter = unlinked
        $this->actingAs($owner)
            ->get(route('workspace.check-ins.index', ['status' => 'unlinked']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('filters.status', 'unlinked')
                    ->has('submissions.data', 1)
                    ->where('submissions.data.0.id', $createdIds['unlinked']),
            );

        // Search by phone digits (normalized)
        $this->actingAs($owner)
            ->get(route('workspace.check-ins.index', ['search' => '0918 222']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('submissions.data', 1)
                    ->where('submissions.data.0.id', $createdIds['unlinked']),
            );

        // Date filter in Asia/Manila (2026-12-21 includes 2026-12-20 18:00 UTC, excludes 14:00 UTC)
        $this->actingAs($owner)
            ->get(route('workspace.check-ins.index', ['date_from' => '2026-12-21', 'date_to' => '2026-12-21']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('submissions.data', 1)
                    ->where('submissions.data.0.id', $createdIds['linked']),
            );

        // ?inspect= loads own org submission, ignores cross-org submission
        $this->actingAs($owner)
            ->get(route('workspace.check-ins.index', ['inspect' => $createdIds['unlinked']]))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('inspectedSubmission.id', $createdIds['unlinked']),
            );

        $this->actingAs($owner)
            ->get(route('workspace.check-ins.index', ['inspect' => $otherSubmissionId]))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('inspectedSubmission', null),
            );

        // Pagination (> 20 items)
        $context->run($org->id, function () use ($form, $org, $version): void {
            for ($i = 1; $i <= 21; $i++) {
                $form->submit($version, [
                    'answers' => ['full_name' => "Extra Client {$i}"],
                    'consented_at' => now(),
                    'signature_path' => "signatures/{$org->id}/extra-{$i}.png",
                    'signer_name' => "Extra Client {$i}",
                    'signer_relationship' => 'Self',
                ]);
            }
        });

        $this->actingAs($owner)
            ->get(route('workspace.check-ins.index', ['page' => 2]))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('submissions.currentPage', 2)
                    ->where('submissions.total', 23)
                    ->has('submissions.data', 3),
            );
    }

    public function test_follow_ups_page_tabs_search_timezone_sidebar_counts_and_permissions(): void
    {
        // 2026-12-20 18:00:00 UTC == 2026-12-21 02:00:00 Asia/Manila
        $this->travelTo('2026-12-20 18:00:00');

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $otherOrg = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $context->run($org->id, function (): void {
            $ana = Client::factory()->create(['display_name' => 'Ana Morales', 'phone' => '+63 917 111 2222']);
            $ben = Client::factory()->create(['display_name' => 'Ben Santos', 'phone' => '+63 918 333 4444']);

            // Overdue in Manila (2026-12-20)
            ServiceRecord::factory()->create([
                'client_id' => $ana->id,
                'title' => 'Overdue Record',
                'next_follow_up_at' => '2026-12-20',
                'follow_up_note' => 'Call regarding sensitivity',
            ]);

            // Due today in Manila (2026-12-21)
            ServiceRecord::factory()->create([
                'client_id' => $ben->id,
                'title' => 'Due Today Record',
                'next_follow_up_at' => '2026-12-21',
                'follow_up_note' => 'Fitting check',
            ]);

            // Upcoming (2026-12-28)
            ServiceRecord::factory()->create([
                'client_id' => $ana->id,
                'title' => 'Upcoming Record',
                'next_follow_up_at' => '2026-12-28',
                'follow_up_note' => 'Routine recall',
            ]);

            // Completed
            ServiceRecord::factory()->create([
                'client_id' => $ben->id,
                'title' => 'Completed Record',
                'next_follow_up_at' => '2026-12-19',
                'follow_up_note' => 'All clear',
                'follow_up_completed_at' => CarbonImmutable::parse('2026-12-20 06:30:00', 'UTC'),
            ]);
        });

        // Cross-org overdue follow-up must not leak
        $context->run($otherOrg->id, function (): void {
            $otherClient = Client::factory()->create(['display_name' => 'Other Org Client']);
            ServiceRecord::factory()->create([
                'client_id' => $otherClient->id,
                'title' => 'Other Org Overdue',
                'next_follow_up_at' => '2026-12-19',
            ]);
        });

        // All open tab + counts + sidebarCounts.dueFollowUps (1 overdue + 1 due today = 2)
        $this->actingAs($staff)
            ->get(route('workspace.follow-ups.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/follow-ups/index')
                    ->where('todayDateLocal', '2026-12-21')
                    ->where('counts.overdue', 1)
                    ->where('counts.due_today', 1)
                    ->where('counts.upcoming', 1)
                    ->where('counts.all_open', 3)
                    ->where('counts.completed', 1)
                    ->where('workspaceOrganization.sidebarCounts.dueFollowUps', 2)
                    ->has('followUps.data', 3),
            );

        // Overdue tab
        $this->actingAs($staff)
            ->get(route('workspace.follow-ups.index', ['tab' => 'overdue']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('followUps.data', 1)
                    ->where('followUps.data.0.title', 'Overdue Record')
                    ->where('followUps.data.0.bucket', 'overdue'),
            );

        // Due today tab
        $this->actingAs($staff)
            ->get(route('workspace.follow-ups.index', ['tab' => 'due_today']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('followUps.data', 1)
                    ->where('followUps.data.0.title', 'Due Today Record')
                    ->where('followUps.data.0.bucket', 'due_today'),
            );

        // Search by follow-up note
        $this->actingAs($staff)
            ->get(route('workspace.follow-ups.index', ['search' => 'sensitivity']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('followUps.data', 1)
                    ->where('followUps.data.0.title', 'Overdue Record'),
            );

        // Completed tab displays Manila timestamp (14:30)
        $this->actingAs($staff)
            ->get(route('workspace.follow-ups.index', ['tab' => 'completed']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('followUps.data', 1)
                    ->where('followUps.data.0.title', 'Completed Record')
                    ->where('followUps.data.0.bucket', 'completed')
                    ->where('followUps.data.0.followUpCompletedAtLocal', 'Dec 20, 2026, 2:30 PM'),
            );

        // Permission checks (403 when missing required permission)
        $registrar = app(PermissionRegistrar::class);
        $registrar->setPermissionsTeamId($org->id);

        $noClientsRole = Role::create([
            'name' => 'no-clients',
            'guard_name' => 'web',
            'organization_id' => $org->id,
        ]);
        $noClientsRole->givePermissionTo(WorkspacePermission::ServiceRecordsManage->value);
        $staff->syncRoles([$noClientsRole]);

        $this->actingAs($staff)
            ->get(route('workspace.check-ins.index'))
            ->assertForbidden();

        $registrar->setPermissionsTeamId($org->id);
        $noServicesRole = Role::create([
            'name' => 'no-services',
            'guard_name' => 'web',
            'organization_id' => $org->id,
        ]);
        $noServicesRole->givePermissionTo(WorkspacePermission::ClientsManage->value);
        $staff->syncRoles([$noServicesRole]);

        $this->actingAs($staff)
            ->get(route('workspace.follow-ups.index'))
            ->assertForbidden();
    }
}
