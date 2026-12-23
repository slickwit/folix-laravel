<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class DashboardControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_returns_empty_organization_state_when_authenticated_user_has_no_membership(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('dashboard')
                    ->where('hasOrganization', false)
                    ->where('summary', null),
            );
    }

    public function test_computes_analytics_across_timeframes_excludes_voided_respects_timezone_and_isolates_orgs(): void
    {
        // 2026-12-20 18:00:00 UTC == 2026-12-21 02:00:00 Asia/Manila
        $this->travelTo('2026-12-20 18:00:00');

        $context = app(OrganizationContext::class);
        $clinic = Organization::factory()->create([
            'name' => 'Ngiti Dental Clinic',
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
        ]);
        $otherOrg = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
        ]);
        $owner = User::factory()->memberOf($clinic, OrganizationRole::Owner->value)->create(['name' => 'Dr. Liza']);
        $staff = User::factory()->memberOf($clinic, OrganizationRole::Staff->value)->create(['name' => 'Joy Pacaña']);
        $form = app(DentalPreset::class)->applyTo($clinic);

        $context->run($clinic->id, function () use ($form, $staff): void {
            $version = $form->publish();
            $client = Client::factory()->create(['display_name' => 'Ana Morales', 'phone' => '+63 917 000 0001']);

            // 1 linked submission today in Manila (2026-12-21 02:00)
            $todaySubmission = $form->submit($version, [
                'answers' => [
                    'full_name' => 'Ana Morales',
                    'mobile_number' => '+63 917 000 0001',
                ],
                'consented_at' => now(),
                'signer_name' => 'Ana Morales',
                'signer_relationship' => 'self',
                'signature_path' => "signatures/{$form->organization_id}/today.png",
                'submitted_at' => CarbonImmutable::parse('2026-12-20 18:00:00', 'UTC'),
            ]);
            $todaySubmission->linkClient($client, $staff);

            // 4 unlinked submissions (to verify top-3 limit on Needs Attention)
            for ($i = 1; $i <= 4; $i++) {
                $form->submit($version, [
                    'answers' => [
                        'full_name' => "Walk-in {$i}",
                        'mobile_number' => "+63 917 000 100{$i}",
                    ],
                    'consented_at' => now()->subDays($i),
                    'signer_name' => "Walk-in {$i}",
                    'signer_relationship' => 'self',
                    'signature_path' => "signatures/{$form->organization_id}/walkin-{$i}.png",
                    'submitted_at' => now()->subDays($i),
                ]);
            }

            // Service records: 1 today (Manila), 1 ten days ago (in 30d/month, outside 7d), 1 forty days ago (prior 30d)
            $todayRecord = ServiceRecord::factory()->for($client)->create([
                'occurred_at' => CarbonImmutable::parse('2026-12-20 18:00:00', 'UTC'),
            ]);
            ServiceRecord::factory()->for($client)->create([
                'occurred_at' => CarbonImmutable::parse('2026-12-11 04:00:00', 'UTC'),
            ]);
            ServiceRecord::factory()->for($client)->create([
                'occurred_at' => CarbonImmutable::parse('2026-11-10 04:00:00', 'UTC'),
            ]);

            // Payments:
            // Today in Manila (2026-12-21): ₱1,500 cash + ₱1,000 gcash = ₱2,500
            Payment::factory()->confirmed()->forServiceRecord($todayRecord)->create([
                'amount_minor' => 150000,
                'method' => 'cash',
                'paid_at' => CarbonImmutable::parse('2026-12-20 18:00:00', 'UTC'),
            ]);
            Payment::factory()->confirmed()->for($client)->create([
                'amount_minor' => 100000,
                'method' => 'gcash',
                'paid_at' => CarbonImmutable::parse('2026-12-20 18:30:00', 'UTC'),
            ]);
            // 10 days ago (2026-12-11): ₱2,500 hmo (in 30d & month, outside 7d)
            Payment::factory()->confirmed()->fromThirdParty('Maxicare')->for($client)->create([
                'amount_minor' => 250000,
                'method' => 'hmo',
                'paid_at' => CarbonImmutable::parse('2026-12-11 04:00:00', 'UTC'),
            ]);
            // Prior 30 days (2026-11-10): ₱2,500 cash
            Payment::factory()->confirmed()->for($client)->create([
                'amount_minor' => 250000,
                'method' => 'cash',
                'paid_at' => CarbonImmutable::parse('2026-11-10 04:00:00', 'UTC'),
            ]);
            // Voided today (must be excluded from confirmed total, trend, and mix)
            $voided = Payment::factory()->confirmed()->for($client)->create([
                'amount_minor' => 99000,
                'method' => 'cash',
                'paid_at' => CarbonImmutable::parse('2026-12-20 18:00:00', 'UTC'),
            ]);
            $voided->voidEntry($staff, 'Duplicate entry');

            // 4 pending payments (to verify top-3 limit on Needs Attention)
            for ($i = 1; $i <= 4; $i++) {
                Payment::factory()->for($client)->create([
                    'amount_minor' => 50000,
                    'method' => 'hmo',
                    'payer_type' => Payment::PAYER_THIRD_PARTY,
                    'payer_name' => 'Intellicare',
                    'status' => Payment::STATUS_PENDING,
                ]);
            }
        });

        // Cross-org data must never leak
        $context->run($otherOrg->id, function (): void {
            $otherClient = Client::factory()->create();
            $otherForm = IntakeForm::factory()->published()->create();
            IntakeSubmission::factory()->for($otherForm)->create(['submitted_at' => now()]);
            ServiceRecord::factory()->for($otherClient)->create(['occurred_at' => now()]);
            Payment::factory()->confirmed()->for($otherClient)->create([
                'amount_minor' => 500000,
                'method' => 'cash',
                'paid_at' => now(),
            ]);
        });

        // Default timeframe: Last 30 Days (₱5,000 confirmed vs ₱2,500 prior = +100%)
        $this->actingAs($staff)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('dashboard')
                    ->where('hasOrganization', true)
                    ->where('workspaceOrganization.name', 'Ngiti Dental Clinic')
                    ->where('workspaceOrganization.labels.clients', 'Patients')
                    ->where('summary.range', '30d')
                    ->where('summary.todayDateLocal', '2026-12-21')
                    ->where('summary.confirmedTotalMinor', 500000)
                    ->where('summary.confirmedCount', 3)
                    ->where('summary.previousConfirmedTotalMinor', 250000)
                    ->where('summary.revenueDeltaPercent', fn (mixed $v): bool => (float) $v === 100.0)
                    ->where('summary.pendingCount', 4)
                    ->where('summary.pendingTotalMinor', 200000)
                    ->where('summary.serviceRecordsCount', 2)
                    ->where('summary.previousServiceRecordsCount', 1)
                    ->where('summary.submissionsCount', 5)
                    ->where('summary.unlinkedIntakeCount', 4)
                    ->has('summary.trend', 30)
                    ->where('summary.trend.29.date', '2026-12-21')
                    ->where('summary.trend.29.revenueMinor', 250000)
                    ->where('summary.trend.29.visitsCount', 1)
                    ->where('summary.byMethod.0.key', 'hmo')
                    ->where('summary.byMethod.0.totalMinor', 250000)
                    ->where('summary.byMethod.0.sharePercent', fn (mixed $v): bool => (float) $v === 50.0)
                    ->where('summary.needsAttention.unlinkedCheckIns.count', 4)
                    ->has('summary.needsAttention.unlinkedCheckIns.items', 3)
                    ->where('summary.needsAttention.pendingPayments.count', 4)
                    ->has('summary.needsAttention.pendingPayments.items', 3)
                    ->where('summary.publicIntakeQrSvg', fn (mixed $svg): bool => is_string($svg) && str_contains($svg, '<svg')),
            );

        // Last 7 Days timeframe (excludes Dec 11 ₱2,500 hmo and Dec 11 visit)
        $this->actingAs($owner)
            ->get(route('dashboard', ['range' => '7d']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('summary.range', '7d')
                    ->where('summary.confirmedTotalMinor', 250000)
                    ->where('summary.confirmedCount', 2)
                    ->where('summary.serviceRecordsCount', 1)
                    ->has('summary.trend', 7),
            );

        // This Month timeframe (Dec 1..Dec 21 = 21 days)
        $this->actingAs($owner)
            ->get(route('dashboard', ['range' => 'month']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->where('summary.range', 'month')
                    ->where('summary.confirmedTotalMinor', 500000)
                    ->has('summary.trend', 21),
            );
    }
}
