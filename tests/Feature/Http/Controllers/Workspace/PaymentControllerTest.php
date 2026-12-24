<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PaymentControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_records_confirmed_third_party_and_pending_payments_including_for_archived_client(): void
    {
        $context = app(OrganizationContext::class);
        $clinic = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
        ]);
        $staff = User::factory()->memberOf($clinic)->create();
        app(DentalPreset::class)->applyTo($clinic);

        [$activeClient, $serviceRecord, $archivedClient] = $context->run($clinic->id, function (): array {
            $active = Client::factory()->create();
            $record = ServiceRecord::factory()->for($active)->create();
            $archived = Client::factory()->archived()->create();

            return [$active, $record, $archived];
        });

        $this->actingAs($staff)
            ->post(route('workspace.payments.store'), [
                'client_id' => $activeClient->id,
                'service_record_id' => $serviceRecord->id,
                'amount' => '1500.50',
                'method' => 'hmo',
                'status' => 'confirmed',
                'payer_type' => 'third_party',
                'payer_name' => 'Maxicare',
                'provider_reference' => 'LOA-12345',
                'paid_at' => '2026-12-20T14:30',
            ])
            ->assertRedirect();

        $this->actingAs($staff)
            ->post(route('workspace.payments.store'), [
                'client_id' => $archivedClient->id,
                'amount' => '800',
                'method' => 'gcash',
                'status' => 'pending',
                'payer_type' => 'client',
            ])
            ->assertRedirect();

        [$confirmedPayment, $pendingPayment] = $context->run($clinic->id, function (): array {
            return [
                Payment::query()->where('status', Payment::STATUS_CONFIRMED)->sole(),
                Payment::query()->where('status', Payment::STATUS_PENDING)->sole(),
            ];
        });

        $this->assertSame(150050, $confirmedPayment->amount_minor);
        $this->assertSame('PHP', $confirmedPayment->currency);
        $this->assertSame('hmo', $confirmedPayment->method);
        $this->assertSame(Payment::PAYER_THIRD_PARTY, $confirmedPayment->payer_type);
        $this->assertSame('Maxicare', $confirmedPayment->payer_name);
        $this->assertSame('2026-12-20T06:30:00.000000Z', $confirmedPayment->paid_at?->toJSON());
        $this->assertSame($serviceRecord->id, $confirmedPayment->service_record_id);

        $this->assertSame($archivedClient->id, $pendingPayment->client_id);
        $this->assertSame(80000, $pendingPayment->amount_minor);
        $this->assertNull($pendingPayment->paid_at);
    }

    public function test_rejects_linking_payment_to_service_record_belonging_to_another_client(): void
    {
        $context = app(OrganizationContext::class);
        $clinic = Organization::factory()->create();
        $staff = User::factory()->memberOf($clinic)->create();

        [$firstClient, $otherClientRecord] = $context->run($clinic->id, function (): array {
            $first = Client::factory()->create();
            $second = Client::factory()->create();
            $record = ServiceRecord::factory()->for($second)->create();

            return [$first, $record];
        });

        $this->actingAs($staff)
            ->post(route('workspace.payments.store'), [
                'client_id' => $firstClient->id,
                'service_record_id' => $otherClientRecord->id,
                'amount' => '1000',
                'method' => 'cash',
                'status' => 'confirmed',
                'payer_type' => 'client',
                'paid_at' => '2026-12-20T10:00',
            ])
            ->assertSessionHasErrors('service_record_id');
    }

    public function test_confirms_pending_payment_and_voids_or_replaces_confirmed_payment(): void
    {
        $context = app(OrganizationContext::class);
        $clinic = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
        ]);
        $owner = User::factory()->memberOf($clinic, OrganizationRole::Owner->value)->create(['name' => 'Dr. Liza Arcenas']);
        $staff = User::factory()->memberOf($clinic, OrganizationRole::Staff->value)->create(['name' => 'Joy Pacaña']);

        [$pendingPayment, $confirmedPayment] = $context->run($clinic->id, function (): array {
            $client = Client::factory()->create();

            return [
                Payment::factory()->for($client)->create(['amount_minor' => 120000, 'method' => 'gcash']),
                Payment::factory()->confirmed()->for($client)->create(['amount_minor' => 250000, 'method' => 'cash']),
            ];
        });

        $this->actingAs($staff)
            ->post(route('workspace.payments.confirm', $pendingPayment), [
                'paid_at' => '2026-12-20T15:00',
            ])
            ->assertRedirect();

        $this->assertSame(
            Payment::STATUS_CONFIRMED,
            $context->run($clinic->id, fn (): ?string => $pendingPayment->fresh()?->status),
        );

        $this->actingAs($staff)
            ->post(route('workspace.payments.void', $pendingPayment), [
                'reason' => 'Staff cannot void',
            ])
            ->assertForbidden();

        $this->actingAs($staff)
            ->post(route('workspace.payments.replace', $confirmedPayment), [
                'amount' => '2200.00',
                'method' => 'gcash',
                'payer_type' => 'client',
                'paid_at' => '2026-12-20T16:00',
                'reason' => 'Staff cannot replace',
            ])
            ->assertForbidden();

        $this->actingAs($owner)
            ->post(route('workspace.payments.void', $pendingPayment), ['reason' => ''])
            ->assertSessionHasErrors('reason');

        $this->actingAs($owner)
            ->post(route('workspace.payments.void', $pendingPayment), [
                'reason' => 'Entered by mistake',
            ])
            ->assertRedirect();

        $voided = $context->run($clinic->id, fn (): ?Payment => $pendingPayment->fresh());
        $this->assertNotNull($voided);
        $this->assertSame(Payment::STATUS_VOIDED, $voided->status);
        $this->assertSame('Dr. Liza Arcenas', $voided->voided_by_name);
        $this->assertSame('Entered by mistake', $voided->void_reason);

        $this->actingAs($owner)
            ->post(route('workspace.payments.replace', $confirmedPayment), [
                'amount' => '2200.00',
                'method' => 'gcash',
                'payer_type' => 'client',
                'provider_reference' => 'GC-998877',
                'paid_at' => '2026-12-20T16:00',
                'reason' => 'Patient paid via GCash with ₱300 discount.',
            ])
            ->assertRedirect();

        [$originalFresh, $replacement] = $context->run($clinic->id, function () use ($confirmedPayment): array {
            return [
                $confirmedPayment->fresh(),
                Payment::query()->where('replaces_payment_id', $confirmedPayment->id)->sole(),
            ];
        });

        $this->assertNotNull($originalFresh);
        $this->assertSame(Payment::STATUS_VOIDED, $originalFresh->status);
        $this->assertSame('Patient paid via GCash with ₱300 discount.', $originalFresh->void_reason);
        $this->assertSame(Payment::STATUS_CONFIRMED, $replacement->status);
        $this->assertSame(220000, $replacement->amount_minor);
        $this->assertSame('gcash', $replacement->method);
        $this->assertSame('GC-998877', $replacement->provider_reference);

        $this->actingAs($owner)
            ->post(route('workspace.payments.replace', $voided), [
                'amount' => '100',
                'method' => 'cash',
                'payer_type' => 'client',
                'paid_at' => '2026-12-20T16:00',
                'reason' => 'Should fail',
            ])
            ->assertSessionHasErrors('payment');
    }

    public function test_blocks_cross_organization_payment_creation_confirmation_void_and_replace(): void
    {
        $context = app(OrganizationContext::class);
        $firstOrg = Organization::factory()->create();
        $secondOrg = Organization::factory()->create();
        $staff = User::factory()->memberOf($firstOrg, OrganizationRole::Owner->value)->create();

        [$otherClient, $otherPending, $otherConfirmed] = $context->run($secondOrg->id, function (): array {
            $client = Client::factory()->create();

            return [
                $client,
                Payment::factory()->for($client)->create(),
                Payment::factory()->confirmed()->for($client)->create(),
            ];
        });

        $this->actingAs($staff)
            ->post(route('workspace.payments.store'), [
                'client_id' => $otherClient->id,
                'amount' => '500',
                'method' => 'cash',
                'status' => 'confirmed',
                'payer_type' => 'client',
                'paid_at' => '2026-12-20T10:00',
            ])
            ->assertSessionHasErrors('client_id');

        $this->actingAs($staff)
            ->post(route('workspace.payments.confirm', $otherPending))
            ->assertNotFound();

        $this->actingAs($staff)
            ->post(route('workspace.payments.void', $otherConfirmed), ['reason' => 'Cross org'])
            ->assertNotFound();

        $this->actingAs($staff)
            ->post(route('workspace.payments.replace', $otherConfirmed), [
                'amount' => '500',
                'method' => 'cash',
                'payer_type' => 'client',
                'paid_at' => '2026-12-20T10:00',
                'reason' => 'Cross org',
            ])
            ->assertNotFound();
    }

    public function test_third_party_payer_is_rejected_when_disabled_and_legacy_void_or_client_replace_still_works(): void
    {
        $context = app(OrganizationContext::class);
        $clinic = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'accepts_third_party_payers' => false,
        ]);
        $owner = User::factory()->memberOf($clinic, OrganizationRole::Owner->value)->create();

        [$client, $pendingPayment, $legacyConfirmedThirdParty] = $context->run($clinic->id, function (): array {
            $client = Client::factory()->create();

            $pending = Payment::factory()->for($client)->create([
                'status' => Payment::STATUS_PENDING,
                'payer_type' => Payment::PAYER_CLIENT,
                'amount_minor' => 50000,
                'method' => 'cash',
            ]);

            $legacy = Payment::factory()->confirmed()->for($client)->create([
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => 'Legacy HMO',
                'amount_minor' => 150000,
                'method' => 'cash',
            ]);

            return [$client, $pending, $legacy];
        });

        // StorePaymentRequest rejects third_party with 422 when disabled.
        $this->actingAs($owner)
            ->postJson(route('workspace.payments.store'), [
                'client_id' => $client->id,
                'amount' => '1500',
                'method' => 'cash',
                'status' => 'pending',
                'payer_type' => 'third_party',
                'payer_name' => 'Maxicare',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('payer_type');

        // UpdatePaymentRequest rejects third_party with 422 when disabled.
        $this->actingAs($owner)
            ->patchJson(route('workspace.payments.update', $pendingPayment), [
                'amount' => '500',
                'method' => 'cash',
                'payer_type' => 'third_party',
                'payer_name' => 'Maxicare',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('payer_type');

        // ReplacePaymentRequest rejects third_party with 422 when disabled.
        $this->actingAs($owner)
            ->postJson(route('workspace.payments.replace', $legacyConfirmedThirdParty), [
                'reason' => 'Re-bill claim',
                'amount' => '1500',
                'method' => 'cash',
                'payer_type' => 'third_party',
                'payer_name' => 'Maxicare',
                'paid_at' => '2026-12-20T10:00',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('payer_type');

        // Replacing a legacy third_party payment with a client payment still succeeds.
        $this->actingAs($owner)
            ->post(route('workspace.payments.replace', $legacyConfirmedThirdParty), [
                'reason' => 'Paid directly by client instead',
                'amount' => '1500',
                'method' => 'cash',
                'payer_type' => 'client',
                'paid_at' => '2026-12-20T10:00',
            ])
            ->assertRedirect();

        $replacement = $context->run($clinic->id, function () use ($legacyConfirmedThirdParty): Payment {
            return Payment::query()
                ->where('replaces_payment_id', $legacyConfirmedThirdParty->id)
                ->sole();
        });

        $this->assertSame(Payment::PAYER_CLIENT, $replacement->payer_type);
        $this->assertSame(Payment::STATUS_CONFIRMED, $replacement->status);

        // Voiding a legacy third_party payment still succeeds.
        $this->actingAs($owner)
            ->post(route('workspace.payments.void', $replacement), [
                'reason' => 'Cancelled legacy entry',
            ])
            ->assertRedirect();

        $this->assertSame(Payment::STATUS_VOIDED, $replacement->fresh()->status);

        // Re-enabling accepts_third_party_payers allows all three requests again.
        $clinic->update(['accepts_third_party_payers' => true]);

        $this->actingAs($owner)
            ->postJson(route('workspace.payments.store'), [
                'client_id' => $client->id,
                'amount' => '1200',
                'method' => 'cash',
                'status' => 'pending',
                'payer_type' => 'third_party',
                'payer_name' => 'Maxicare',
            ])
            ->assertRedirect();

        $enabledPending = $context->run($clinic->id, function (): Payment {
            return Payment::query()
                ->where('status', Payment::STATUS_PENDING)
                ->where('payer_type', Payment::PAYER_THIRD_PARTY)
                ->sole();
        });

        $this->actingAs($owner)
            ->patchJson(route('workspace.payments.update', $enabledPending), [
                'amount' => '1250',
                'method' => 'cash',
                'payer_type' => 'third_party',
                'payer_name' => 'Maxicare',
            ])
            ->assertRedirect();

        $enabledConfirmed = $context->run($clinic->id, function () use ($client): Payment {
            return Payment::factory()->confirmed()->for($client)->create([
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => 'Maxicare',
                'amount_minor' => 100000,
                'method' => 'cash',
            ]);
        });

        $this->actingAs($owner)
            ->postJson(route('workspace.payments.replace', $enabledConfirmed), [
                'reason' => 'Corrected claim amount',
                'amount' => '1100',
                'method' => 'cash',
                'payer_type' => 'third_party',
                'payer_name' => 'Intellicare',
                'paid_at' => '2026-12-20T10:00',
            ])
            ->assertRedirect();
    }
}
