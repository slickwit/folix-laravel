<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\BillingBalance;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ClientBalanceTest extends TestCase
{
    use RefreshDatabase;

    public function test_service_record_partial_payments_pending_voided_and_overpayment_clamping(): void
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $client = $context->run($org->id, fn (): Client => Client::factory()->create());
        $catalogItem = $context->run($org->id, fn (): ServiceCatalogItem => ServiceCatalogItem::factory()->create([
            'name' => 'Root Canal Treatment',
            'default_price_minor' => 500000,
        ]));

        // 1. Log ServiceRecord with billed_amount = 5000.00 -> Unpaid
        $this->actingAs($owner)
            ->post(route('workspace.clients.service-records.store', $client), [
                'service_catalog_item_id' => $catalogItem->id,
                'billed_amount' => '5000.00',
                'title' => 'Root Canal Treatment',
                'occurred_at' => '2026-12-20T09:00',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $record = $context->run(
            $org->id,
            fn (): ServiceRecord => ServiceRecord::query()->where('client_id', $client->id)->sole(),
        );
        $this->assertSame(500000, $record->billed_amount_minor);

        // 2. Add a pending payment (1000.00) and a voided payment (2000.00) -> neither reduces balance_due
        $this->actingAs($owner)
            ->post(route('workspace.payments.store'), [
                'client_id' => $client->id,
                'service_record_id' => $record->id,
                'amount' => '1000.00',
                'method' => 'bank_transfer',
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => 'Maxicare',
                'status' => Payment::STATUS_PENDING,
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->actingAs($owner)
            ->post(route('workspace.payments.store'), [
                'client_id' => $client->id,
                'service_record_id' => $record->id,
                'amount' => '2000.00',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => '2026-12-20T10:00',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $cashPayment = $context->run(
            $org->id,
            fn (): Payment => Payment::query()->where('method', 'cash')->sole(),
        );

        $this->actingAs($owner)
            ->post(route('workspace.payments.void', $cashPayment), [
                'reason' => 'Wrong entry',
            ])
            ->assertRedirect();

        // Still Unpaid: balanceDueMinor = 500000, pendingAmountMinor = 100000
        $this->actingAs($owner)
            ->get(route('workspace.clients.show', $client))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->where('serviceRecords.0.billedAmountMinor', 500000)
                ->where('serviceRecords.0.confirmedPaidMinor', 0)
                ->where('serviceRecords.0.pendingAmountMinor', 100000)
                ->where('serviceRecords.0.balanceDueMinor', 500000)
                ->where('serviceRecords.0.billingStatus', BillingBalance::STATUS_UNPAID)
                ->where('balanceSummary.totalBilledMinor', 500000)
                ->where('balanceSummary.totalConfirmedPaidMinor', 0)
                ->where('balanceSummary.totalPendingMinor', 100000)
                ->where('balanceSummary.balanceDueMinor', 500000),
            );

        // 3. Record confirmed partial payment (2000.00) -> Partial (balanceDue = 3000.00)
        $this->actingAs($owner)
            ->post(route('workspace.payments.store'), [
                'client_id' => $client->id,
                'service_record_id' => $record->id,
                'amount' => '2000.00',
                'method' => 'gcash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => '2026-12-20T11:00',
            ])
            ->assertRedirect();

        $this->actingAs($owner)
            ->get(route('workspace.clients.show', $client))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->where('serviceRecords.0.confirmedPaidMinor', 200000)
                ->where('serviceRecords.0.balanceDueMinor', 300000)
                ->where('serviceRecords.0.billingStatus', BillingBalance::STATUS_PARTIAL)
                ->where('serviceRecords.0.suggestedPaymentFormatted', '3000.00'),
            );

        // 4. Record second confirmed payment exceeding remaining balance (3500.00) -> Paid, clamped at 0
        $this->actingAs($owner)
            ->post(route('workspace.payments.store'), [
                'client_id' => $client->id,
                'service_record_id' => $record->id,
                'amount' => '3500.00',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => '2026-12-21T10:00',
            ])
            ->assertRedirect();

        $this->actingAs($owner)
            ->get(route('workspace.clients.show', $client))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->where('serviceRecords.0.confirmedPaidMinor', 550000)
                ->where('serviceRecords.0.balanceDueMinor', 0)
                ->where('serviceRecords.0.billingStatus', BillingBalance::STATUS_PAID),
            );

        // 5. Revise billed_amount -> records revision & Activity log
        $this->actingAs($owner)
            ->patch(route('workspace.clients.service-records.update', [$client, $record]), [
                'service_catalog_item_id' => $catalogItem->id,
                'billed_amount' => '6000.00',
                'title' => 'Root Canal Treatment',
                'occurred_at' => '2026-12-20T09:00',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $record->refresh();
        $this->assertSame(600000, $record->billed_amount_minor);
        $revisions = $context->run($org->id, fn () => $record->revisions()->get());
        $this->assertCount(1, $revisions);
        $this->assertSame(500000, $revisions->firstOrFail()->previous_values['billed_amount_minor']);

        $revisedLogged = $context->run(
            $org->id,
            fn (): bool => Activity::query()
                ->where('log_name', 'services')
                ->where('subject_id', $record->id)
                ->where('event', 'revised')
                ->exists(),
        );
        $this->assertTrue($revisedLogged);
    }

    public function test_directory_with_balance_filter_print_summary_and_cross_org_isolation(): void
    {
        $context = app(OrganizationContext::class);
        $orgA = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $orgB = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);

        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create();
        $clientWithBalance = $context->run($orgA->id, fn (): Client => Client::factory()->create(['display_name' => 'Ana With Balance']));
        $clientPaid = $context->run($orgA->id, fn (): Client => Client::factory()->create(['display_name' => 'Ben All Paid']));
        $clientNoCharge = $context->run($orgA->id, fn (): Client => Client::factory()->create(['display_name' => 'Cara Free Visit']));

        $recordA = $context->run($orgA->id, function () use ($ownerA, $clientWithBalance, $clientPaid, $clientNoCharge): ServiceRecord {
            $openRecord = ServiceRecord::query()->create([
                'client_id' => $clientWithBalance->id,
                'recorded_by' => $ownerA->id,
                'billed_amount_minor' => 300000,
                'title' => 'Crown Prep',
                'occurred_at' => now(),
            ]);
            Payment::query()->create([
                'client_id' => $clientWithBalance->id,
                'service_record_id' => $openRecord->id,
                'amount_minor' => 120000,
                'currency' => 'PHP',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => now(),
            ]);

            $paidRecord = ServiceRecord::query()->create([
                'client_id' => $clientPaid->id,
                'recorded_by' => $ownerA->id,
                'billed_amount_minor' => 100000,
                'title' => 'Cleaning',
                'occurred_at' => now(),
            ]);
            Payment::query()->create([
                'client_id' => $clientPaid->id,
                'service_record_id' => $paidRecord->id,
                'amount_minor' => 100000,
                'currency' => 'PHP',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => now(),
            ]);

            ServiceRecord::query()->create([
                'client_id' => $clientNoCharge->id,
                'recorded_by' => $ownerA->id,
                'billed_amount_minor' => null,
                'title' => 'Follow-up Check',
                'occurred_at' => now(),
            ]);

            return $openRecord;
        });

        $recordB = $context->run($orgB->id, function () use ($orgB): ServiceRecord {
            $ownerB = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create();
            $clientB = Client::factory()->create();

            return ServiceRecord::query()->create([
                'client_id' => $clientB->id,
                'recorded_by' => $ownerB->id,
                'billed_amount_minor' => 999900,
                'title' => 'Org B Service',
                'occurred_at' => now(),
            ]);
        });

        // With Balance filter returns only Ana With Balance (180000 remaining)
        $this->actingAs($ownerA)
            ->get(route('workspace.clients.index', ['balance' => 'with_balance']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->where('filters.balance', 'with_balance')
                ->has('clients.data', 1)
                ->where('clients.data.0.displayName', 'Ana With Balance')
                ->where('clients.data.0.balanceDueMinor', 180000),
            );

        // Print Visit Summary includes billedAmountMinor, confirmedPaidMinor, balanceDueMinor
        $this->actingAs($ownerA)
            ->get(route('workspace.service-records.print', $recordA))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->component('workspace/print/visit-summary')
                ->where('serviceRecord.billedAmountMinor', 300000)
                ->where('serviceRecord.confirmedPaidMinor', 120000)
                ->where('serviceRecord.balanceDueMinor', 180000),
            );

        // Cross-org print summary returns 404
        $this->actingAs($ownerA)
            ->get(route('workspace.service-records.print', $recordB))
            ->assertNotFound();
    }
}
