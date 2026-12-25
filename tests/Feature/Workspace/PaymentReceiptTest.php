<?php

namespace Tests\Feature\Workspace;

use App\Enums\OrganizationRole;
use App\Mail\PaymentReceiptMail;
use App\Models\Activity;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class PaymentReceiptTest extends TestCase
{
    use RefreshDatabase;

    public function test_confirmed_payment_receipt_renders_with_sc_discount_breakdown_and_remaining_balance(): void
    {
        $org = Organization::factory()->create([
            'name' => 'Bright Smile Clinic',
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'is_vat_registered' => true,
        ]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $payment = app(OrganizationContext::class)->run($org->id, function () use ($staff): Payment {
            $client = Client::factory()->create([
                'display_name' => 'Maria Santos',
                'email' => 'maria@example.com',
                'phone' => '+63 917 555 0198',
            ]);

            $record = ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'recorded_by' => $staff->id,
                'title' => 'Oral Prophylaxis',
                'gross_amount_minor' => 112000,
                'discount_type' => 'senior_citizen',
                'discount_value' => 20,
                'vat_exempt_amount_minor' => 12000,
                'discount_amount_minor' => 20000,
                'is_vat_exempt_applied' => true,
                'discount_id_number' => 'OSCA-9988',
                'billed_amount_minor' => 80000,
            ]);

            return Payment::factory()->create([
                'client_id' => $client->id,
                'service_record_id' => $record->id,
                'amount_minor' => 50000,
                'method' => 'cash',
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => now(),
            ]);
        });

        $this->actingAs($staff)
            ->get(route('workspace.payments.receipt', ['payment' => $payment, 'format' => '80mm']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/print/payment-receipt')
                ->where('initialFormat', '80mm')
                ->where('receipt.client.displayName', 'Maria Santos')
                ->where('receipt.payment.amountMinor', 50000)
                ->where('receipt.serviceRecord.grossAmountMinor', 112000)
                ->where('receipt.serviceRecord.vatExemptAmountMinor', 12000)
                ->where('receipt.serviceRecord.discountAmountMinor', 20000)
                ->where('receipt.serviceRecord.netAmountMinor', 80000)
                ->where('receipt.serviceRecord.remainingBalanceMinor', 30000)
                ->where('receipt.serviceRecord.discountIdNumber', 'OSCA-9988')
            );

        // Payment ledger also loads cleanly without lazy loading.
        $this->actingAs($staff)
            ->get(route('workspace.payments.index'))
            ->assertOk();

        // Client profile payments must include client contact details so Send Receipt Email/SMS work.
        $this->actingAs($staff)
            ->get(route('workspace.clients.show', $payment->client_id))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('payments.0.clientEmail', 'maria@example.com')
                ->where('payments.0.clientPhone', '+63 917 555 0198')
                ->where('payments.0.clientName', 'Maria Santos')
            );
    }

    public function test_can_send_receipt_email_sms_and_copy_and_logs_activity(): void
    {
        Mail::fake();

        $org = Organization::factory()->create([
            'name' => 'Bright Smile Clinic',
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $payment = app(OrganizationContext::class)->run($org->id, function (): Payment {
            $client = Client::factory()->create(['email' => 'maria@example.com']);

            return Payment::factory()->create([
                'client_id' => $client->id,
                'amount_minor' => 100000,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => now(),
            ]);
        });

        $this->actingAs($staff)
            ->post(route('workspace.payments.send-receipt', $payment), [
                'channel' => 'email',
                'recipient_email' => 'maria@example.com',
                'subject' => 'Acknowledgment Receipt',
                'message' => 'Thank you for your payment!',
            ])
            ->assertRedirect();

        Mail::assertQueued(PaymentReceiptMail::class, static fn (PaymentReceiptMail $mail): bool => $mail->hasTo('maria@example.com'));
        $this->assertNotNull($payment->refresh()->last_receipt_sent_at);

        Mail::fake();

        $this->actingAs($staff)
            ->post(route('workspace.payments.send-receipt', $payment), [
                'channel' => 'sms',
                'subject' => 'Acknowledgment Receipt',
                'message' => 'SMS receipt text',
            ])
            ->assertRedirect();

        $this->actingAs($staff)
            ->post(route('workspace.payments.send-receipt', $payment), [
                'channel' => 'copy',
                'subject' => 'Acknowledgment Receipt',
                'message' => 'Copied receipt text',
            ])
            ->assertRedirect();

        Mail::assertNothingQueued();

        app(OrganizationContext::class)->run($org->id, function (): void {
            $this->assertSame(
                3,
                Activity::query()->where('log_name', 'payments')->where('event', 'receipt_sent')->count(),
            );
        });
    }

    public function test_rejects_non_confirmed_payments_missing_email_and_cross_org_access(): void
    {
        Mail::fake();

        $orgA = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $orgB = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();

        [$pendingA, $confirmedA] = app(OrganizationContext::class)->run($orgA->id, function (): array {
            $client = Client::factory()->create(['email' => 'a@example.com']);

            return [
                Payment::factory()->create([
                    'client_id' => $client->id,
                    'status' => Payment::STATUS_PENDING,
                ]),
                Payment::factory()->create([
                    'client_id' => $client->id,
                    'status' => Payment::STATUS_CONFIRMED,
                    'paid_at' => now(),
                ]),
            ];
        });

        $paymentB = app(OrganizationContext::class)->run($orgB->id, function (): Payment {
            $client = Client::factory()->create(['email' => 'b@example.com']);

            return Payment::factory()->create([
                'client_id' => $client->id,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => now(),
            ]);
        });

        $this->actingAs($staffA)
            ->get(route('workspace.payments.receipt', $pendingA))
            ->assertStatus(422);

        $this->actingAs($staffA)
            ->postJson(route('workspace.payments.send-receipt', $pendingA), [
                'channel' => 'copy',
                'subject' => 'Receipt',
                'message' => 'Body',
            ])
            ->assertStatus(422);

        $this->actingAs($staffA)
            ->postJson(route('workspace.payments.send-receipt', $confirmedA), [
                'channel' => 'email',
                'recipient_email' => '',
                'subject' => 'Receipt',
                'message' => 'Body',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('recipient_email');

        $this->actingAs($staffA)
            ->get(route('workspace.payments.receipt', $paymentB))
            ->assertNotFound();

        Mail::assertNothingQueued();
    }
}
