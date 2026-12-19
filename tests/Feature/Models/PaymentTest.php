<?php

namespace Tests\Feature\Models;

use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use LogicException;
use Tests\TestCase;

class PaymentTest extends TestCase
{
    use RefreshDatabase;

    public function test_defaults_currency_to_organization_currency_and_confirms_pending_payment(): void
    {
        $this->travelTo('2026-12-20 10:00:00');
        $organization = Organization::factory()->create(['default_currency' => 'PHP']);

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $client = Client::factory()->create();
            $payment = Payment::query()->create([
                'client_id' => $client->id,
                'amount_minor' => 150000,
                'method' => 'gcash',
            ]);

            $payment->confirm(now());

            $this->assertSame('PHP', $payment->currency);
            $this->assertSame(Payment::STATUS_CONFIRMED, $payment->status);
            $this->assertSame('2026-12-20T10:00:00.000000Z', $payment->paid_at?->toJSON());
        });
    }

    public function test_allows_recording_payment_for_an_archived_client(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $archivedClient = Client::factory()->archived()->create();

            $payment = Payment::factory()->confirmed()->for($archivedClient)->create([
                'amount_minor' => 120000,
            ]);

            $this->assertModelExists($payment);
            $this->assertSame(Payment::STATUS_CONFIRMED, $payment->status);
        });
    }

    public function test_rejects_third_party_payment_without_payer_name(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('A third party payment requires a payer name.');

            Payment::factory()->create([
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => null,
            ]);
        });
    }

    public function test_rejects_direct_edit_of_confirmed_payment(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $payment = Payment::factory()->confirmed()->create(['amount_minor' => 100000]);

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Use correct() to replace a confirmed payment.');

            $payment->update(['amount_minor' => 200000]);
        });
    }

    public function test_rejects_deleting_payments(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $payment = Payment::factory()->create();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Payments cannot be deleted. Void an erroneous entry instead.');

            $payment->delete();
        });
    }

    public function test_correct_voids_confirmed_payment_and_creates_linked_replacement(): void
    {
        $organization = Organization::factory()->create();
        $staff = User::factory()->memberOf($organization)->create(['name' => 'Joy Pacaña']);

        app(OrganizationContext::class)->run($organization->id, function () use ($staff): void {
            $original = Payment::factory()->confirmed()->create([
                'amount_minor' => 500000,
                'method' => 'cash',
            ]);

            $replacement = $original->correct(
                ['amount_minor' => 450000, 'method' => 'gcash'],
                $staff,
                'Entered wrong amount and method.',
            );

            $this->assertSame(Payment::STATUS_VOIDED, $original->status);
            $this->assertSame('Joy Pacaña', $original->voided_by_name);
            $this->assertSame('Entered wrong amount and method.', $original->void_reason);
            $this->assertSame(Payment::STATUS_CONFIRMED, $replacement->status);
            $this->assertSame(450000, $replacement->amount_minor);
            $this->assertSame('gcash', $replacement->method);
            $this->assertSame($original->id, $replacement->replaces_payment_id);
        });
    }
}
