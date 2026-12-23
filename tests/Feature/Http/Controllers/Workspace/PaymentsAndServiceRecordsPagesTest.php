<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Enums\WorkspacePermission;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class PaymentsAndServiceRecordsPagesTest extends TestCase
{
    use RefreshDatabase;

    public function test_payments_page_filters_totals_presets_search_tz_pagination_and_all_time_export(): void
    {
        // 2026-12-20 18:00:00 UTC == 2026-12-21 02:00:00 Asia/Manila
        $this->travelTo('2026-12-20 18:00:00');

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $otherOrg = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $context->run($org->id, function () use ($owner): void {
            $ana = Client::factory()->create(['display_name' => 'Ana Morales', 'phone' => '+63 917 111 2222']);
            $ben = Client::factory()->create(['display_name' => 'Ben Santos', 'phone' => '+63 918 333 4444']);

            // Today in Manila (2026-12-21 02:00)
            Payment::factory()->confirmed()->create([
                'client_id' => $ana->id,
                'amount_minor' => 150000,
                'currency' => 'PHP',
                'method' => 'gcash',
                'provider_reference' => 'GC-TODAY-01',
                'paid_at' => CarbonImmutable::parse('2026-12-20 18:00:00', 'UTC'),
            ]);

            // Yesterday in Manila (2026-12-20 22:00)
            Payment::factory()->create([
                'client_id' => $ben->id,
                'amount_minor' => 80000,
                'currency' => 'PHP',
                'method' => 'cash',
                'status' => Payment::STATUS_PENDING,
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => 'Maxicare',
                'created_at' => CarbonImmutable::parse('2026-12-20 14:00:00', 'UTC'),
            ]);

            // Earlier this month (2026-12-05) - voided
            $voided = Payment::factory()->confirmed()->create([
                'client_id' => $ana->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
                'method' => 'cash',
                'paid_at' => CarbonImmutable::parse('2026-12-05 03:00:00', 'UTC'),
            ]);
            $voided->voidEntry($owner, 'Duplicate entry');

            // Last month (2026-11-15) - confirmed
            Payment::factory()->confirmed()->create([
                'client_id' => $ben->id,
                'amount_minor' => 200000,
                'currency' => 'PHP',
                'method' => 'bank_transfer',
                'provider_reference' => 'BPI-NOV-99',
                'paid_at' => CarbonImmutable::parse('2026-11-15 03:00:00', 'UTC'),
            ]);
        });

        // Cross-org payment must never leak
        $context->run($otherOrg->id, function (): void {
            $otherClient = Client::factory()->create(['display_name' => 'Secret Other Org Client']);
            Payment::factory()->confirmed()->create([
                'client_id' => $otherClient->id,
                'amount_minor' => 999900,
                'paid_at' => now(),
            ]);
        });

        // All time summary totals & role permission flags
        $this->actingAs($owner)
            ->get(route('workspace.payments.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/payments/index')
                    ->where('filters.preset', 'all_time')
                    ->where('summary.confirmedTotalMinor', 350000)
                    ->where('summary.confirmedCount', 2)
                    ->where('summary.pendingTotalMinor', 80000)
                    ->where('summary.pendingCount', 1)
                    ->where('summary.voidedTotalMinor', 50000)
                    ->where('summary.voidedCount', 1)
                    ->where('workspaceOrganization.permissions.voidOrReplacePayments', true)
                    ->has('payments.data', 4),
            );

        // Staff sees page, but voidOrReplacePayments = false
        $this->actingAs($staff)
            ->get(route('workspace.payments.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('workspaceOrganization.permissions.voidOrReplacePayments', false)
                    ->where('workspaceOrganization.permissions.confirmPayments', true),
            );

        // Today preset in Asia/Manila (includes 2026-12-20 18:00 UTC, excludes 14:00 UTC)
        $this->actingAs($owner)
            ->get(route('workspace.payments.index', ['preset' => 'today']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('summary.confirmedTotalMinor', 150000)
                    ->where('summary.pendingCount', 0)
                    ->has('payments.data', 1)
                    ->where('payments.data.0.providerReference', 'GC-TODAY-01'),
            );

        // This month preset (includes Dec 21, Dec 20, Dec 5; excludes Nov 15)
        $this->actingAs($owner)
            ->get(route('workspace.payments.index', ['preset' => 'this_month']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('summary.confirmedTotalMinor', 150000)
                    ->where('summary.pendingTotalMinor', 80000)
                    ->where('summary.voidedCount', 1)
                    ->has('payments.data', 3),
            );

        // Method + search by payer name
        $this->actingAs($owner)
            ->get(route('workspace.payments.index', ['method' => 'cash', 'search' => 'Maxicare']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('payments.data', 1)
                    ->where('payments.data.0.payerName', 'Maxicare'),
            );

        // All-time CSV export includes Nov + Dec rows and excludes other org
        $csvResponse = $this->actingAs($owner)
            ->get(route('workspace.payments.export', ['all_time' => 1]));
        $csvResponse->assertOk();
        $csv = $csvResponse->streamedContent();
        $this->assertStringContainsString('GC-TODAY-01', $csv);
        $this->assertStringContainsString('BPI-NOV-99', $csv);
        $this->assertStringNotContainsString('Secret Other Org Client', $csv);

        // Pagination (> 20 items)
        $context->run($org->id, function (): void {
            $client = Client::factory()->create();
            Payment::factory()->confirmed()->count(20)->create([
                'client_id' => $client->id,
                'paid_at' => CarbonImmutable::parse('2026-11-01 03:00:00', 'UTC'),
            ]);
        });

        $this->actingAs($owner)
            ->get(route('workspace.payments.index', ['page' => 2]))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('payments.currentPage', 2)
                    ->where('payments.total', 24)
                    ->has('payments.data', 4),
            );

        // Missing payment permissions -> 403
        $registrar = app(PermissionRegistrar::class);
        $registrar->setPermissionsTeamId($org->id);
        $noPaymentsRole = Role::create([
            'name' => 'no-payments',
            'guard_name' => 'web',
            'organization_id' => $org->id,
        ]);
        $noPaymentsRole->givePermissionTo(WorkspacePermission::ClientsManage->value);
        $staff->syncRoles([$noPaymentsRole]);

        $this->actingAs($staff)
            ->get(route('workspace.payments.index'))
            ->assertForbidden();
    }

    public function test_service_records_page_filters_search_payment_summary_pagination_permissions_and_isolation(): void
    {
        // 2026-12-20 18:00:00 UTC == 2026-12-21 02:00:00 Asia/Manila
        $this->travelTo('2026-12-20 18:00:00');

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $otherOrg = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $context->run($org->id, function (): void {
            $ana = Client::factory()->create(['display_name' => 'Ana Morales', 'phone' => '+63 917 111 2222']);
            $ben = Client::factory()->create(['display_name' => 'Ben Santos', 'phone' => '+63 918 333 4444']);

            // Open overdue follow-up + paid payment, occurred 2026-12-21 Manila
            $sr1 = ServiceRecord::factory()->create([
                'client_id' => $ana->id,
                'title' => 'Cleaning & Polish',
                'summary' => 'Routine scaling completed.',
                'occurred_at' => CarbonImmutable::parse('2026-12-20 18:00:00', 'UTC'),
                'next_follow_up_at' => '2026-12-20',
                'follow_up_note' => 'Check sensitivity',
            ]);
            Payment::factory()->confirmed()->create([
                'client_id' => $ana->id,
                'service_record_id' => $sr1->id,
                'amount_minor' => 120000,
                'currency' => 'PHP',
                'paid_at' => now(),
            ]);

            // Completed follow-up + pending payment, occurred 2026-12-20 Manila
            $sr2 = ServiceRecord::factory()->create([
                'client_id' => $ben->id,
                'title' => 'Deep Consultation',
                'summary' => 'Detailed review done.',
                'occurred_at' => CarbonImmutable::parse('2026-12-20 14:00:00', 'UTC'),
                'next_follow_up_at' => '2026-12-22',
                'follow_up_completed_at' => now(),
            ]);
            Payment::factory()->create([
                'client_id' => $ben->id,
                'service_record_id' => $sr2->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
                'status' => Payment::STATUS_PENDING,
            ]);

            // No follow-up, unbilled
            ServiceRecord::factory()->create([
                'client_id' => $ana->id,
                'title' => 'Quick Check',
                'occurred_at' => CarbonImmutable::parse('2026-12-10 04:00:00', 'UTC'),
            ]);
        });

        // Cross-org record must not leak
        $context->run($otherOrg->id, function (): void {
            $otherClient = Client::factory()->create(['display_name' => 'Other Org Client']);
            ServiceRecord::factory()->create([
                'client_id' => $otherClient->id,
                'title' => 'Secret Other Org Record',
                'occurred_at' => now(),
            ]);
        });

        // All records + counts + paymentSummary
        $this->actingAs($staff)
            ->get(route('workspace.service-records.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/service-records/index')
                    ->where('counts.all', 3)
                    ->where('counts.open', 1)
                    ->where('counts.completed', 1)
                    ->where('counts.none', 1)
                    ->has('records.data', 3)
                    ->where('records.data.0.title', 'Cleaning & Polish')
                    ->where('records.data.0.followUpBucket', 'overdue')
                    ->where('records.data.0.paymentSummary.status', 'paid')
                    ->where('records.data.0.paymentSummary.confirmedMinor', 120000)
                    ->where('records.data.1.paymentSummary.status', 'pending')
                    ->where('records.data.2.paymentSummary.status', 'unpaid'),
            );

        // Follow-up filter = open
        $this->actingAs($staff)
            ->get(route('workspace.service-records.index', ['follow_up' => 'open']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('records.data', 1)
                    ->where('records.data.0.title', 'Cleaning & Polish'),
            );

        // Org-timezone date filter (2026-12-21 Manila only includes sr1)
        $this->actingAs($staff)
            ->get(route('workspace.service-records.index', ['date_from' => '2026-12-21', 'date_to' => '2026-12-21']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('records.data', 1)
                    ->where('records.data.0.title', 'Cleaning & Polish'),
            );

        // Search by summary
        $this->actingAs($staff)
            ->get(route('workspace.service-records.index', ['search' => 'Detailed review']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('records.data', 1)
                    ->where('records.data.0.title', 'Deep Consultation'),
            );

        // Pagination (> 20 items)
        $context->run($org->id, function (): void {
            $client = Client::factory()->create();
            ServiceRecord::factory()->count(20)->create([
                'client_id' => $client->id,
                'occurred_at' => CarbonImmutable::parse('2026-11-01 03:00:00', 'UTC'),
            ]);
        });

        $this->actingAs($staff)
            ->get(route('workspace.service-records.index', ['page' => 2]))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('records.currentPage', 2)
                    ->where('records.total', 23)
                    ->has('records.data', 3),
            );

        // Missing service-records.manage -> 403
        $registrar = app(PermissionRegistrar::class);
        $registrar->setPermissionsTeamId($org->id);
        $noServicesRole = Role::create([
            'name' => 'no-services-log',
            'guard_name' => 'web',
            'organization_id' => $org->id,
        ]);
        $noServicesRole->givePermissionTo(WorkspacePermission::ClientsManage->value);
        $staff->syncRoles([$noServicesRole]);

        $this->actingAs($staff)
            ->get(route('workspace.service-records.index'))
            ->assertForbidden();
    }
}
