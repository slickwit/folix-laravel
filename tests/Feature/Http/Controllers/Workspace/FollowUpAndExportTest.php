<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\WorkspacePermission;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class FollowUpAndExportTest extends TestCase
{
    use RefreshDatabase;

    public function test_creating_and_revising_service_record_persists_follow_up_and_revision_history(): void
    {
        $this->travelTo('2026-12-20 06:00:00'); // 14:00 Asia/Manila

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $staff = User::factory()->memberOf($org)->create();
        $client = $context->run($org->id, fn (): Client => Client::factory()->create());

        $this->actingAs($staff)
            ->post(route('workspace.clients.service-records.store', $client), [
                'title' => 'Initial Consultation',
                'occurred_at' => '2026-12-20 14:00',
                'summary' => 'Exam complete.',
                'next_follow_up_at' => '2026-12-23',
                'follow_up_note' => 'Review lab results',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $record = $context->run(
            $org->id,
            fn (): ServiceRecord => ServiceRecord::query()->where('client_id', $client->id)->sole(),
        );

        $this->assertSame('2026-12-23', $record->next_follow_up_at?->format('Y-m-d'));
        $this->assertSame('Review lab results', $record->follow_up_note);

        $this->actingAs($staff)
            ->patch(route('workspace.clients.service-records.update', [$client, $record]), [
                'title' => 'Initial Consultation',
                'occurred_at' => '2026-12-20 14:00',
                'summary' => 'Exam complete; updated plan.',
                'next_follow_up_at' => '2026-12-27',
                'follow_up_note' => 'Crown prep check',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $revision = $context->run($org->id, function () use ($record) {
            $record->refresh();

            return $record->revisions()->sole();
        });

        $this->assertSame('2026-12-27', $record->next_follow_up_at?->format('Y-m-d'));
        $this->assertSame('Crown prep check', $record->follow_up_note);
        $this->assertStringStartsWith('2026-12-23', (string) $revision->previous_values['next_follow_up_at']);
        $this->assertSame('Review lab results', $revision->previous_values['follow_up_note']);
    }

    public function test_dashboard_groups_follow_ups_by_organization_timezone_and_excludes_done_or_far_future(): void
    {
        // 2026-12-20 18:00:00 UTC == 2026-12-21 02:00:00 Asia/Manila
        $this->travelTo('2026-12-20 18:00:00');

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $otherOrg = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $staff = User::factory()->memberOf($org)->create();

        $context->run($org->id, function (): void {
            $client = Client::factory()->create(['display_name' => 'Ana Morales', 'phone' => '+63 917 111 2222']);

            // Overdue (2026-12-20 in Asia/Manila even though UTC is still 2026-12-20!)
            ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'title' => 'Overdue Visit',
                'next_follow_up_at' => '2026-12-20',
                'follow_up_note' => 'Call patient',
            ]);

            // Due today in Asia/Manila (2026-12-21)
            ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'title' => 'Today Visit',
                'next_follow_up_at' => '2026-12-21',
                'follow_up_note' => 'Check healing',
            ]);

            // Upcoming within 14 days
            ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'title' => 'Upcoming Visit',
                'next_follow_up_at' => '2026-12-28',
                'follow_up_note' => 'Adjust appliance',
            ]);

            // Beyond 14 days (excluded from queue)
            ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'title' => 'Far Future Visit',
                'next_follow_up_at' => '2027-01-20',
            ]);

            // Already completed (excluded)
            ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'title' => 'Completed Visit',
                'next_follow_up_at' => '2026-12-21',
                'follow_up_completed_at' => now(),
            ]);
        });

        $context->run($otherOrg->id, function (): void {
            $otherClient = Client::factory()->create(['display_name' => 'Other Org Client']);
            ServiceRecord::factory()->create([
                'client_id' => $otherClient->id,
                'title' => 'Other Org Visit',
                'next_follow_up_at' => '2026-12-21',
            ]);
        });

        $this->actingAs($staff)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('summary.todayDateLocal', '2026-12-21')
                    ->where('summary.needsAttention.dueFollowUps.count', 2)
                    ->where('summary.needsAttention.dueFollowUps.overdueCount', 1)
                    ->where('summary.needsAttention.dueFollowUps.dueTodayCount', 1)
                    ->has('summary.needsAttention.dueFollowUps.items', 2)
                    ->where('summary.needsAttention.dueFollowUps.items.0.title', 'Overdue Visit')
                    ->where('summary.needsAttention.dueFollowUps.items.0.bucket', 'overdue')
                    ->where('summary.needsAttention.dueFollowUps.items.1.title', 'Today Visit')
                    ->where('summary.needsAttention.dueFollowUps.items.1.bucket', 'due_today'),
            );
    }

    public function test_staff_can_reschedule_and_complete_follow_up_with_permission_and_org_isolation(): void
    {
        $this->travelTo('2026-12-20 06:00:00');

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $otherOrg = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $staff = User::factory()->memberOf($org)->create();

        $record = $context->run($org->id, function (): ServiceRecord {
            $client = Client::factory()->create();

            return ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'next_follow_up_at' => '2026-12-21',
                'follow_up_note' => 'Initial note',
            ]);
        });

        $otherRecord = $context->run($otherOrg->id, function (): ServiceRecord {
            $client = Client::factory()->create();

            return ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'next_follow_up_at' => '2026-12-21',
            ]);
        });

        // Reschedule
        $this->actingAs($staff)
            ->patch(route('workspace.service-records.follow-up.reschedule', $record), [
                'next_follow_up_at' => '2026-12-24',
                'follow_up_note' => 'Moved to Thursday',
            ])
            ->assertRedirect();

        $record->refresh();
        $this->assertSame('2026-12-24', $record->next_follow_up_at?->format('Y-m-d'));
        $this->assertSame('Moved to Thursday', $record->follow_up_note);

        // Complete
        $this->actingAs($staff)
            ->post(route('workspace.service-records.follow-up.complete', $record))
            ->assertRedirect();

        $record->refresh();
        $this->assertNotNull($record->follow_up_completed_at);

        // Undo completion
        $this->actingAs($staff)
            ->post(route('workspace.service-records.follow-up.undo', $record))
            ->assertRedirect();

        $record->refresh();
        $this->assertNull($record->follow_up_completed_at);

        // Cross-org blocked (404 via BelongsToOrganization)
        $this->actingAs($staff)
            ->post(route('workspace.service-records.follow-up.complete', $otherRecord))
            ->assertNotFound();

        $this->actingAs($staff)
            ->post(route('workspace.service-records.follow-up.undo', $otherRecord))
            ->assertNotFound();

        // Missing permission blocked (403)
        $registrar = app(PermissionRegistrar::class);
        $registrar->setPermissionsTeamId($org->id);
        $restrictedRole = Role::create([
            'name' => 'readonly',
            'guard_name' => 'web',
            'organization_id' => $org->id,
        ]);
        $staff->syncRoles([$restrictedRole]);

        $this->actingAs($staff)
            ->post(route('workspace.service-records.follow-up.complete', $record))
            ->assertForbidden();
    }

    public function test_payments_csv_export_streams_bom_sanitizes_formulas_filters_and_isolates_orgs(): void
    {
        $this->travelTo('2026-12-20 06:00:00'); // 14:00 Asia/Manila

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $otherOrg = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $staff = User::factory()->memberOf($org)->create();

        $context->run($org->id, function (): void {
            $formulaClient = Client::factory()->create(['display_name' => '=CMD("calc")']);
            $normalClient = Client::factory()->create(['display_name' => 'Maria Dela Cruz']);

            $record = ServiceRecord::factory()->create([
                'client_id' => $formulaClient->id,
                'title' => '+SUM(A1:A2)',
            ]);

            Payment::factory()->confirmed()->create([
                'client_id' => $formulaClient->id,
                'service_record_id' => $record->id,
                'amount_minor' => 150000,
                'currency' => 'PHP',
                'method' => 'gcash',
                'provider_reference' => '@REF123',
                'paid_at' => now(),
            ]);

            Payment::factory()->create([
                'client_id' => $normalClient->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
                'method' => 'cash',
                'status' => Payment::STATUS_PENDING,
                'created_at' => now(),
            ]);
        });

        $context->run($otherOrg->id, function (): void {
            $otherClient = Client::factory()->create(['display_name' => 'Secret Other Org Client']);
            Payment::factory()->confirmed()->create([
                'client_id' => $otherClient->id,
                'amount_minor' => 999900,
                'paid_at' => now(),
            ]);
        });

        $response = $this->actingAs($staff)
            ->get(route('workspace.payments.export', [
                'date_from' => '2026-12-20',
                'date_to' => '2026-12-20',
                'status' => 'confirmed',
            ]));

        $response->assertOk();
        $this->assertStringStartsWith('text/csv', (string) $response->headers->get('Content-Type'));

        $content = $response->streamedContent();
        $this->assertStringStartsWith("\xEF\xBB\xBF", $content);
        $this->assertStringContainsString('Date/Time (Asia/Manila)', $content);
        $this->assertStringContainsString("'=CMD(\"\"calc\"\")", $content);
        $this->assertStringContainsString("'+SUM(A1:A2)", $content);
        $this->assertStringContainsString("'@REF123", $content);
        $this->assertStringContainsString('₱1500.00', $content);
        $this->assertStringNotContainsString('Maria Dela Cruz', $content); // pending excluded by status=confirmed
        $this->assertStringNotContainsString('Secret Other Org Client', $content); // cross-org isolated

        // Missing permission blocked (403)
        $registrar = app(PermissionRegistrar::class);
        $registrar->setPermissionsTeamId($org->id);
        $noExportRole = Role::create([
            'name' => 'no-export',
            'guard_name' => 'web',
            'organization_id' => $org->id,
        ]);
        $noExportRole->givePermissionTo(WorkspacePermission::ServiceRecordsManage->value);
        $staff->syncRoles([$noExportRole]);

        $this->actingAs($staff)
            ->get(route('workspace.payments.export'))
            ->assertForbidden();
    }
}
