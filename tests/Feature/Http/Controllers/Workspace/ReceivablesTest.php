<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Enums\WorkspacePermission;
use App\Models\Activity;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\BillingBalance;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class ReceivablesTest extends TestCase
{
    use RefreshDatabase;

    public function test_receivables_index_payer_rollups_aging_and_filters_work_in_org_timezone(): void
    {
        $testNow = CarbonImmutable::parse('2026-12-24 10:00:00', 'Asia/Manila');
        $this->travelTo($testNow);

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'metadata' => [
                'preset' => ['key' => DentalPreset::KEY, 'version' => DentalPreset::VERSION],
                'labels' => DentalPreset::labels(),
                'payment_methods' => DentalPreset::paymentMethods(),
            ],
        ]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();
        $clientA = $context->run($org->id, fn (): Client => Client::factory()->create(['display_name' => 'Maria Santos']));
        $clientB = $context->run($org->id, fn (): Client => Client::factory()->create(['display_name' => 'Jose Reyes']));

        $context->run($org->id, function () use ($clientA, $clientB, $testNow): void {
            // Maxicare pending 32 days ago
            CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-22 09:00:00', 'Asia/Manila'));
            Payment::query()->create([
                'client_id' => $clientA->id,
                'amount_minor' => 150000,
                'currency' => 'PHP',
                'method' => 'hmo',
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => 'Maxicare',
                'provider_reference' => 'LOA-MAX-001',
                'status' => Payment::STATUS_PENDING,
            ]);

            // PhilCare pending 10 days ago
            CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-14 09:00:00', 'Asia/Manila'));
            Payment::query()->create([
                'client_id' => $clientB->id,
                'amount_minor' => 80000,
                'currency' => 'PHP',
                'method' => 'hmo',
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => 'PhilCare',
                'provider_reference' => 'LOA-PC-002',
                'status' => Payment::STATUS_PENDING,
            ]);

            // Maxicare confirmed today (should not count in pending rollups)
            CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-12-24 08:00:00', 'Asia/Manila'));
            Payment::query()->create([
                'client_id' => $clientA->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
                'method' => 'hmo',
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => 'Maxicare',
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => CarbonImmutable::now(),
            ]);

            // Non-third-party cash payment (must be excluded from receivables)
            Payment::query()->create([
                'client_id' => $clientA->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_PENDING,
            ]);

            $this->travelTo($testNow);
        });

        // Default pending view
        $this->actingAs($staff)
            ->get(route('workspace.receivables.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->component('workspace/receivables/index')
                ->where('workspaceOrganization.labels.receivables', 'HMO & Receivables')
                ->where('workspaceOrganization.sidebarCounts.pendingReceivables', 2)
                ->where('summary.totalPendingCount', 2)
                ->where('summary.totalPendingMinor', 230000)
                ->has('payerSummaries', 2)
                ->where('payerSummaries.0.payerName', 'Maxicare')
                ->where('payerSummaries.0.totalPendingMinor', 150000)
                ->where('payerSummaries.0.oldestDays', 32)
                ->where('payerSummaries.1.payerName', 'PhilCare')
                ->where('payerSummaries.1.oldestDays', 10)
                ->has('receivables.data', 2),
            );

        // Filter by payer + aging over_14 + over_30 + search
        $this->actingAs($staff)
            ->get(route('workspace.receivables.index', ['aging' => 'over_14']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->has('receivables.data', 1)
                ->where('receivables.data.0.payerName', 'Maxicare'),
            );

        $this->actingAs($staff)
            ->get(route('workspace.receivables.index', ['aging' => 'over_30']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->has('receivables.data', 1)
                ->where('receivables.data.0.payerName', 'Maxicare'),
            );

        $this->actingAs($staff)
            ->get(route('workspace.receivables.index', ['payer' => 'PhilCare', 'search' => 'LOA-PC-002']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->has('receivables.data', 1)
                ->where('receivables.data.0.clientName', 'Jose Reyes'),
            );

        // Confirmed filter
        $this->actingAs($staff)
            ->get(route('workspace.receivables.index', ['status' => 'confirmed']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->has('receivables.data', 1)
                ->where('receivables.data.0.amountMinor', 50000),
            );
    }

    public function test_update_reference_and_batch_confirm_update_balances_and_write_audit_logs(): void
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'metadata' => [
                'preset' => ['key' => DentalPreset::KEY, 'version' => DentalPreset::VERSION],
                'labels' => DentalPreset::labels(),
                'payment_methods' => DentalPreset::paymentMethods(),
            ],
        ]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();
        $client = $context->run($org->id, fn (): Client => Client::factory()->create());

        [$recordOne, $paymentOne, $paymentTwo] = $context->run($org->id, function () use ($staff, $client): array {
            $rec1 = ServiceRecord::query()->create([
                'client_id' => $client->id,
                'recorded_by' => $staff->id,
                'billed_amount_minor' => 150000,
                'title' => 'Restoration',
                'occurred_at' => now(),
            ]);
            $rec2 = ServiceRecord::query()->create([
                'client_id' => $client->id,
                'recorded_by' => $staff->id,
                'billed_amount_minor' => 50000,
                'title' => 'Consultation',
                'occurred_at' => now(),
            ]);

            $p1 = Payment::query()->create([
                'client_id' => $client->id,
                'service_record_id' => $rec1->id,
                'amount_minor' => 150000,
                'currency' => 'PHP',
                'method' => 'hmo',
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => 'Maxicare',
                'status' => Payment::STATUS_PENDING,
            ]);
            $p2 = Payment::query()->create([
                'client_id' => $client->id,
                'service_record_id' => $rec2->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
                'method' => 'hmo',
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => 'Maxicare',
                'status' => Payment::STATUS_PENDING,
            ]);

            return [$rec1, $p1, $p2];
        });

        // 1. Update reference / LOA on pending payment
        $this->actingAs($staff)
            ->patch(route('workspace.receivables.update-reference', $paymentOne), [
                'provider_reference' => 'LOA-99182',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->assertSame('LOA-99182', $paymentOne->fresh()->provider_reference);

        // 2. Batch confirm both pending payments -> flashes Undo toast action
        $confirmResponse = $this->actingAs($staff)
            ->post(route('workspace.receivables.batch-confirm'), [
                'payment_ids' => [$paymentOne->id, $paymentTwo->id],
                'payout_reference' => 'REMIT-2026-12',
                'paid_at' => '2026-12-24T11:00',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors()
            ->assertInertiaFlash('toast.action.label', 'Undo');

        $undoUrl = session('inertia.flash_data.toast.action.url');
        $this->assertIsString($undoUrl);

        $paymentOne->refresh();
        $paymentTwo->refresh();
        $this->assertSame(Payment::STATUS_CONFIRMED, $paymentOne->status);
        $this->assertSame(Payment::STATUS_CONFIRMED, $paymentTwo->status);
        $this->assertSame('LOA-99182 · REMIT-2026-12', $paymentOne->provider_reference);
        $this->assertSame('REMIT-2026-12', $paymentTwo->provider_reference);

        // 2b. Undo batch confirm -> reverts status to pending, clears paid_at, and restores original references
        $this->actingAs($staff)
            ->post($undoUrl)
            ->assertRedirect();

        $paymentOne->refresh();
        $paymentTwo->refresh();
        $this->assertSame(Payment::STATUS_PENDING, $paymentOne->status);
        $this->assertSame(Payment::STATUS_PENDING, $paymentTwo->status);
        $this->assertNull($paymentOne->paid_at);
        $this->assertNull($paymentTwo->paid_at);
        $this->assertSame('LOA-99182', $paymentOne->provider_reference);
        $this->assertNull($paymentTwo->provider_reference);

        // 2c. Re-confirm both pending payments -> client & service record balance drops to 0
        $this->actingAs($staff)
            ->post(route('workspace.receivables.batch-confirm'), [
                'payment_ids' => [$paymentOne->id, $paymentTwo->id],
                'payout_reference' => 'REMIT-2026-12',
                'paid_at' => '2026-12-24T11:00',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $paymentOne->refresh();
        $paymentTwo->refresh();
        $this->assertSame(Payment::STATUS_CONFIRMED, $paymentOne->status);
        $this->assertSame(Payment::STATUS_CONFIRMED, $paymentTwo->status);
        $this->assertSame('LOA-99182 · REMIT-2026-12', $paymentOne->provider_reference);
        $this->assertSame('REMIT-2026-12', $paymentTwo->provider_reference);

        // Editing reference on a confirmed payment is blocked
        $this->actingAs($staff)
            ->patch(route('workspace.receivables.update-reference', $paymentOne), [
                'provider_reference' => 'TAMPERED',
            ])
            ->assertSessionHasErrors(['provider_reference']);

        // Client Profile balances are now Paid / 0 remaining
        $this->actingAs($staff)
            ->get(route('workspace.clients.show', $client))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->where('balanceSummary.totalBilledMinor', 200000)
                ->where('balanceSummary.totalConfirmedPaidMinor', 200000)
                ->where('balanceSummary.balanceDueMinor', 0)
                ->where('serviceRecords.0.billingStatus', BillingBalance::STATUS_PAID)
                ->where('serviceRecords.1.billingStatus', BillingBalance::STATUS_PAID),
            );

        $events = $context->run(
            $org->id,
            fn (): array => Activity::query()
                ->where('log_name', 'payments')
                ->pluck('event')
                ->all(),
        );
        $this->assertContains('receivable_reference_updated', $events);
        $this->assertContains('receivables_batch_confirmed', $events);
    }

    public function test_enforces_cross_organization_isolation_and_confirm_permission(): void
    {
        $context = app(OrganizationContext::class);
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();

        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();
        $clientB = $context->run($orgB->id, fn (): Client => Client::factory()->create());
        $paymentB = $context->run($orgB->id, fn (): Payment => Payment::query()->create([
            'client_id' => $clientB->id,
            'amount_minor' => 100000,
            'currency' => 'PHP',
            'method' => 'hmo',
            'payer_type' => Payment::PAYER_THIRD_PARTY,
            'payer_name' => 'Maxicare',
            'status' => Payment::STATUS_PENDING,
        ]));

        // Cross-org batch confirm rejected
        $this->actingAs($staffA)
            ->post(route('workspace.receivables.batch-confirm'), [
                'payment_ids' => [$paymentB->id],
            ])
            ->assertSessionHasErrors(['payment_ids.0']);

        // Cross-org reference update returns 404
        $this->actingAs($staffA)
            ->patch(route('workspace.receivables.update-reference', $paymentB), [
                'provider_reference' => 'LOA-X',
            ])
            ->assertNotFound();

        // Revoking payments.confirm returns 403 on update-reference & batch-confirm
        $context->run($orgA->id, function (): void {
            Role::findByName(OrganizationRole::Staff->value, 'web')
                ->revokePermissionTo(WorkspacePermission::PaymentsConfirm->value);
        });

        $clientA = $context->run($orgA->id, fn (): Client => Client::factory()->create());
        $paymentA = $context->run($orgA->id, fn (): Payment => Payment::query()->create([
            'client_id' => $clientA->id,
            'amount_minor' => 50000,
            'currency' => 'PHP',
            'method' => 'hmo',
            'payer_type' => Payment::PAYER_THIRD_PARTY,
            'payer_name' => 'PhilCare',
            'status' => Payment::STATUS_PENDING,
        ]));

        $this->actingAs($staffA)
            ->patch(route('workspace.receivables.update-reference', $paymentA), [
                'provider_reference' => 'LOA-NOPE',
            ])
            ->assertForbidden();

        $this->actingAs($staffA)
            ->post(route('workspace.receivables.batch-confirm'), [
                'payment_ids' => [$paymentA->id],
            ])
            ->assertForbidden();
    }
}
