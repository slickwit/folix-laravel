<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ClientPrintTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_and_staff_can_print_client_profile_and_payment_statement_with_accurate_totals(): void
    {
        $context = app(OrganizationContext::class);

        $org = Organization::factory()->create([
            'name' => 'Pearl Dental',
            'slogan' => 'Gentle smiles',
            'contact_email' => 'hello@pearldental.ph',
            'address' => '123 Main St., Davao City',
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
        ]);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $otherOrg = Organization::factory()->create(['name' => 'Other Clinic']);
        $otherClient = $context->run(
            $otherOrg->id,
            fn (): Client => Client::factory()->create(['display_name' => 'Outsider']),
        );

        $client = $context->run($org->id, function () use ($org, $owner): Client {
            $client = Client::factory()->create(['display_name' => 'Maria Santos']);

            $form = IntakeForm::factory()->for($org)->published()->create(['expires_at' => null]);
            $version = $form->versions()->firstOrFail();
            $submission = IntakeSubmission::factory()->for($form, 'intakeForm')->create([
                'organization_id' => $org->id,
                'form_version_id' => $version->id,
                'client_id' => null,
            ]);
            $submission->linkClient($client, $owner);

            $record = ServiceRecord::factory()->for($client)->create([
                'recorded_by' => $owner->id,
                'assigned_user_id' => $owner->id,
                'title' => 'Crown Fitting',
                'billed_amount_minor' => 500000,
                'summary' => 'Temporary crown placed',
            ]);

            Payment::factory()->confirmed()->for($client)->create([
                'service_record_id' => $record->id,
                'amount_minor' => 200000,
                'currency' => 'PHP',
            ]);

            Payment::factory()->for($client)->create([
                'service_record_id' => $record->id,
                'amount_minor' => 100000,
                'currency' => 'PHP',
                'status' => Payment::STATUS_PENDING,
            ]);

            $voided = Payment::factory()->for($client)->create([
                'service_record_id' => $record->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
                'status' => Payment::STATUS_PENDING,
            ]);
            $voided->voidEntry($owner, 'Duplicate entry');

            return $client;
        });

        // Guest redirects to login
        $this->get(route('workspace.clients.print-profile', $client))->assertRedirect(route('login'));
        $this->get(route('workspace.clients.print-payments', $client))->assertRedirect(route('login'));

        // Cross-org client returns 404
        $this->actingAs($owner)
            ->get(route('workspace.clients.print-profile', $otherClient))
            ->assertNotFound();
        $this->actingAs($owner)
            ->get(route('workspace.clients.print-payments', $otherClient))
            ->assertNotFound();

        // Owner and staff can print full client profile
        foreach ([$owner, $staff] as $user) {
            $this->actingAs($user)
                ->get(route('workspace.clients.print-profile', $client))
                ->assertOk()
                ->assertInertia(
                    fn (AssertableInertia $page) => $page
                        ->component('workspace/clients/print-profile')
                        ->where('client.displayName', 'Maria Santos')
                        ->where('client.hasSignedIntake', true)
                        ->where('totals.total_billed_minor', 500000)
                        ->where('totals.confirmed_paid_minor', 200000)
                        ->where('totals.pending_amount_minor', 100000)
                        ->where('totals.balance_due_minor', 300000)
                        ->has('serviceRecords', 1)
                        ->has('payments', 3)
                        ->has('intakeSubmissions', 1),
                );

            $this->actingAs($user)
                ->get(route('workspace.clients.print-payments', $client))
                ->assertOk()
                ->assertInertia(
                    fn (AssertableInertia $page) => $page
                        ->component('workspace/clients/print-payments')
                        ->where('client.displayName', 'Maria Santos')
                        ->where('totals.total_billed_minor', 500000)
                        ->where('totals.confirmed_paid_minor', 200000)
                        ->where('totals.pending_amount_minor', 100000)
                        ->where('totals.balance_due_minor', 300000)
                        ->has('payments', 3),
                );
        }
    }
}
