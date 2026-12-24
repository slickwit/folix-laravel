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
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class EditablePendingPaymentsTest extends TestCase
{
    use RefreshDatabase;

    public function test_staff_and_owner_can_edit_pending_payment_updating_totals_and_audit_log(): void
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $client = null;
        $record = null;
        $pendingPayment = null;

        $context->run($org->id, function () use ($staff, &$client, &$record, &$pendingPayment): void {
            $client = Client::factory()->create(['display_name' => 'Editable Patient']);
            $record = ServiceRecord::query()->create([
                'client_id' => $client->id,
                'recorded_by' => $staff->id,
                'billed_amount_minor' => 200000,
                'title' => 'Cleaning',
                'occurred_at' => now(),
            ]);

            $pendingPayment = Payment::query()->create([
                'client_id' => $client->id,
                'service_record_id' => $record->id,
                'recorded_by' => $staff->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_PENDING,
            ]);
        });

        $this->actingAs($staff)
            ->patch(route('workspace.payments.update', $pendingPayment), [
                'amount' => '1250.00',
                'method' => 'gcash',
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => 'Maxicare',
                'provider_reference' => 'LOA-2026-99',
                'notes' => 'Corrected amount from LOA',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $context->run($org->id, function () use ($pendingPayment, $client): void {
            $pendingPayment->refresh();

            $this->assertSame(125000, $pendingPayment->amount_minor);
            $this->assertSame('gcash', $pendingPayment->method);
            $this->assertSame(Payment::PAYER_THIRD_PARTY, $pendingPayment->payer_type);
            $this->assertSame('Maxicare', $pendingPayment->payer_name);
            $this->assertSame('LOA-2026-99', $pendingPayment->provider_reference);
            $this->assertSame('Corrected amount from LOA', $pendingPayment->metadata['notes'] ?? null);

            $activity = Activity::query()
                ->where('organization_id', $pendingPayment->organization_id)
                ->where('event', 'updated')
                ->where('subject_id', $pendingPayment->id)
                ->first();

            $this->assertNotNull($activity);
            $this->assertSame(50000, $activity->properties['changes']['amount_minor']['old'] ?? null);
            $this->assertSame(125000, $activity->properties['changes']['amount_minor']['new'] ?? null);

            // Client Profile pending total reflects updated amount
            $this->get(route('workspace.clients.show', $client))
                ->assertOk()
                ->assertInertia(fn ($page) => $page
                    ->where('balanceSummary.totalPendingMinor', 125000),
                );
        });
    }

    public function test_rejects_editing_confirmed_or_voided_payments_and_enforces_cross_org_isolation(): void
    {
        $context = app(OrganizationContext::class);
        $orgA = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $orgB = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create();

        $confirmedPayment = null;
        $voidedPayment = null;
        $orgBPending = null;

        $context->run($orgA->id, function () use ($ownerA, &$confirmedPayment, &$voidedPayment): void {
            $client = Client::factory()->create();

            $confirmedPayment = Payment::query()->create([
                'client_id' => $client->id,
                'recorded_by' => $ownerA->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => now(),
            ]);

            $voidedPayment = Payment::query()->create([
                'client_id' => $client->id,
                'recorded_by' => $ownerA->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => now(),
            ]);
            $voidedPayment->voidEntry($ownerA, 'Mistake');
        });

        $context->run($orgB->id, function () use (&$orgBPending): void {
            $clientB = Client::factory()->create();
            $orgBPending = Payment::query()->create([
                'client_id' => $clientB->id,
                'amount_minor' => 40000,
                'currency' => 'PHP',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_PENDING,
            ]);
        });

        // Confirmed payment cannot be edited
        $this->actingAs($ownerA)
            ->patch(route('workspace.payments.update', $confirmedPayment), [
                'amount' => '999.00',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
            ])
            ->assertSessionHasErrors('status');

        // Voided payment cannot be edited
        $this->actingAs($ownerA)
            ->patch(route('workspace.payments.update', $voidedPayment), [
                'amount' => '999.00',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
            ])
            ->assertSessionHasErrors('status');

        // Cross-org pending payment cannot be edited
        $this->actingAs($ownerA)
            ->patch(route('workspace.payments.update', $orgBPending), [
                'amount' => '999.00',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
            ])
            ->assertNotFound();
    }
}
