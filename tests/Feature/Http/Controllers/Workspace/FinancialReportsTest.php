<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class FinancialReportsTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_reports_reconciliation_timezones_payers_print_export_and_audit_logs(): void
    {
        // 2026-12-20 18:00:00 UTC == 2026-12-21 02:00:00 Asia/Manila
        $this->travelTo('2026-12-20 18:00:00');

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create([
            'name' => 'Harbor Dental Davao',
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
        ]);
        $otherOrg = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
        ]);

        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create(['name' => 'Dr. Liza']);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create(['name' => 'Joy Desk']);

        $context->run($org->id, function () use ($owner): void {
            $client = Client::factory()->create(['display_name' => 'Ana Morales']);

            // Today in Manila (2026-12-21): 1 visit, ₱1,000 cash confirmed + ₱2,000 Maxicare confirmed
            ServiceRecord::factory()->for($client)->create([
                'occurred_at' => CarbonImmutable::parse('2026-12-20 18:00:00', 'UTC'),
            ]);
            Payment::factory()->confirmed()->for($client)->create([
                'amount_minor' => 100000,
                'method' => 'cash',
                'paid_at' => CarbonImmutable::parse('2026-12-20 18:00:00', 'UTC'),
            ]);
            Payment::factory()->confirmed()->fromThirdParty('Maxicare')->for($client)->create([
                'amount_minor' => 200000,
                'method' => 'hmo',
                'paid_at' => CarbonImmutable::parse('2026-12-20 19:00:00', 'UTC'),
            ]);

            // Pending today in Manila with formula-like payer name for CSV sanitization test
            Payment::factory()->for($client)->create([
                'amount_minor' => 50000,
                'method' => 'hmo',
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => '=EvilPayer',
                'status' => Payment::STATUS_PENDING,
                'created_at' => CarbonImmutable::parse('2026-12-20 18:30:00', 'UTC'),
            ]);

            // Voided today in Manila (must be excluded from confirmed collections)
            $voided = Payment::factory()->confirmed()->for($client)->create([
                'amount_minor' => 99000,
                'method' => 'cash',
                'paid_at' => CarbonImmutable::parse('2026-12-20 18:10:00', 'UTC'),
            ]);
            $voided->voidEntry($owner, 'Mistake');

            // Earlier this month (2026-12-10 Manila): ₱1,500 gcash confirmed
            Payment::factory()->confirmed()->for($client)->create([
                'amount_minor' => 150000,
                'method' => 'gcash',
                'paid_at' => CarbonImmutable::parse('2026-12-10 04:00:00', 'UTC'),
            ]);

            // Last month (2026-11-15 Manila): ₱4,000 bank_transfer confirmed
            Payment::factory()->confirmed()->for($client)->create([
                'amount_minor' => 400000,
                'method' => 'bank_transfer',
                'paid_at' => CarbonImmutable::parse('2026-11-15 04:00:00', 'UTC'),
            ]);
        });

        // Cross-org data must never leak
        $context->run($otherOrg->id, function (): void {
            $otherClient = Client::factory()->create(['display_name' => 'Secret Client']);
            Payment::factory()->confirmed()->fromThirdParty('SecretHMO')->for($otherClient)->create([
                'amount_minor' => 888800,
                'method' => 'cash',
                'paid_at' => now(),
            ]);
        });

        // 1. Default Today (End-of-Day) in Asia/Manila (2026-12-21)
        $this->actingAs($owner)
            ->get(route('workspace.reports.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/reports/index')
                    ->where('report.filters.preset', 'today')
                    ->where('report.filters.date_from', '2026-12-21')
                    ->where('report.filters.date_to', '2026-12-21')
                    ->where('report.summary.confirmedTotalMinor', 300000)
                    ->where('report.summary.confirmedCount', 2)
                    ->where('report.summary.pendingTotalMinor', 50000)
                    ->where('report.summary.pendingCount', 1)
                    ->where('report.summary.voidedTotalMinor', 99000)
                    ->where('report.summary.voidedCount', 1)
                    ->where('report.summary.serviceRecordsCount', 1)
                    ->has('report.payerBreakdown', 2)
                    ->where('report.payerBreakdown.0.payerName', 'Maxicare')
                    ->where('report.payerBreakdown.0.confirmedTotalMinor', 200000)
                    ->where('report.payerBreakdown.1.payerName', '=EvilPayer')
                    ->where('report.payerBreakdown.1.pendingTotalMinor', 50000)
                    ->has('report.dailyBreakdown', 1)
                    ->where('report.dailyBreakdown.0.confirmedTotalMinor', 300000),
            );

        // 2. This Month (Dec 1..Dec 21 = ₱4,500 confirmed, 21 daily rows)
        $this->actingAs($owner)
            ->get(route('workspace.reports.index', ['preset' => 'this_month']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('report.summary.confirmedTotalMinor', 450000)
                    ->where('report.summary.confirmedCount', 3)
                    ->has('report.dailyBreakdown', 21),
            );

        // 3. Last Month (Nov 1..Nov 30 = ₱4,000 confirmed)
        $this->actingAs($owner)
            ->get(route('workspace.reports.index', ['preset' => 'last_month']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('report.summary.confirmedTotalMinor', 400000)
                    ->where('report.summary.confirmedCount', 1)
                    ->has('report.dailyBreakdown', 30),
            );

        // 4. Print close-out view renders light-mode sheet + logs activity
        $this->actingAs($owner)
            ->get(route('workspace.reports.print', ['preset' => 'today']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/print/financial-report')
                    ->where('preparedByName', 'Dr. Liza')
                    ->where('report.summary.confirmedTotalMinor', 300000),
            );

        // 5. CSV export streams UTF-8 BOM, sanitizes formulas, excludes cross-org, logs activity
        $csvResponse = $this->actingAs($owner)
            ->get(route('workspace.reports.export', ['preset' => 'today']));
        $csvResponse->assertOk();
        $this->assertStringStartsWith('text/csv', (string) $csvResponse->headers->get('Content-Type'));
        $csv = $csvResponse->streamedContent();
        $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
        $this->assertStringContainsString("'=EvilPayer", $csv);
        $this->assertStringContainsString('₱3000.00', $csv);
        $this->assertStringNotContainsString('SecretHMO', $csv);

        $activities = $context->run($org->id, fn () => Activity::query()->whereIn('event', ['report_printed', 'report_exported'])->get());
        $this->assertCount(2, $activities);
        $this->assertSame('print', $activities->firstWhere('event', 'report_printed')?->properties['format'] ?? null);
        $this->assertSame('csv', $activities->firstWhere('event', 'report_exported')?->properties['format'] ?? null);

        // 6. Staff gets 403 on all report endpoints
        $this->actingAs($staff)->get(route('workspace.reports.index'))->assertForbidden();
        $this->actingAs($staff)->get(route('workspace.reports.print'))->assertForbidden();
        $this->actingAs($staff)->get(route('workspace.reports.export'))->assertForbidden();
    }
}
