<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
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

    public function test_computes_todays_totals_by_method_separates_pending_and_isolates_other_organizations(): void
    {
        $this->travelTo('2026-12-20 06:00:00'); // 14:00 Asia/Manila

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
        $staff = User::factory()->memberOf($clinic)->create(['name' => 'Joy Pacaña']);
        $form = app(DentalPreset::class)->applyTo($clinic);

        $context->run($clinic->id, function () use ($form, $staff): void {
            $version = $form->publish();
            $client = Client::factory()->create(['display_name' => 'Ana Morales']);

            $todaySubmission = $form->submit($version, [
                'answers' => [
                    'full_name' => 'Ana Morales',
                    'birthdate' => '1992-05-01',
                    'mobile_number' => '+63 917 000 0001',
                    'home_address' => 'Bajada, Davao City',
                    'emergency_contact_name' => 'Ben Morales',
                    'emergency_contact_phone' => '+63 917 000 0002',
                    'reason_for_visit' => 'Check-up or cleaning',
                    'in_good_health' => true,
                    'under_medical_treatment' => false,
                ],
                'consented_at' => now(),
                'signer_name' => 'Ana Morales',
                'signer_relationship' => 'self',
                'signature_path' => "signatures/{$form->organization_id}/today.png",
                'submitted_at' => now(),
            ]);
            $todaySubmission->linkClient($client, $staff);

            $form->submit($version, [
                'answers' => [
                    'full_name' => 'Walk-in Guest',
                    'birthdate' => '1990-01-01',
                    'mobile_number' => '+63 917 000 0003',
                    'home_address' => 'Matina, Davao City',
                    'emergency_contact_name' => 'Carlo Guest',
                    'emergency_contact_phone' => '+63 917 000 0004',
                    'reason_for_visit' => 'Toothache',
                    'in_good_health' => true,
                    'under_medical_treatment' => false,
                ],
                'consented_at' => now(),
                'signer_name' => 'Walk-in Guest',
                'signer_relationship' => 'self',
                'signature_path' => "signatures/{$form->organization_id}/walkin.png",
                'submitted_at' => now(),
            ]);

            $form->submit($version, [
                'answers' => [
                    'full_name' => 'Yesterday Guest',
                    'birthdate' => '1988-02-02',
                    'mobile_number' => '+63 917 000 0005',
                    'home_address' => 'Lanang, Davao City',
                    'emergency_contact_name' => 'Dana Guest',
                    'emergency_contact_phone' => '+63 917 000 0006',
                    'reason_for_visit' => 'Filling',
                    'in_good_health' => true,
                    'under_medical_treatment' => false,
                ],
                'consented_at' => now()->subDay(),
                'signer_name' => 'Yesterday Guest',
                'signer_relationship' => 'self',
                'signature_path' => "signatures/{$form->organization_id}/yesterday.png",
                'submitted_at' => now()->subDay(),
            ]);

            $todayRecord = ServiceRecord::factory()->for($client)->create(['occurred_at' => now()]);
            ServiceRecord::factory()->for($client)->create(['occurred_at' => now()->subDay()]);

            Payment::factory()->confirmed()->forServiceRecord($todayRecord)->create([
                'amount_minor' => 150000,
                'method' => 'cash',
                'paid_at' => now(),
            ]);
            Payment::factory()->confirmed()->for($client)->create([
                'amount_minor' => 80000,
                'method' => 'gcash',
                'paid_at' => now(),
            ]);
            Payment::factory()->confirmed()->fromThirdParty('Maxicare')->for($client)->create([
                'amount_minor' => 120000,
                'method' => 'hmo',
                'paid_at' => now(),
            ]);
            Payment::factory()->confirmed()->for($client)->create([
                'amount_minor' => 99000,
                'method' => 'cash',
                'paid_at' => now()->subDay(),
                'created_at' => now()->subDay(),
            ]);
            $voided = Payment::factory()->confirmed()->for($client)->create([
                'amount_minor' => 50000,
                'method' => 'cash',
                'paid_at' => now(),
            ]);
            $voided->voidEntry($staff, 'Duplicate entry');

            Payment::factory()->for($client)->create([
                'amount_minor' => 200000,
                'method' => 'hmo',
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => 'Intellicare',
                'status' => Payment::STATUS_PENDING,
            ]);
        });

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

        $this->actingAs($staff)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('dashboard')
                    ->where('hasOrganization', true)
                    ->where('workspaceOrganization.name', 'Ngiti Dental Clinic')
                    ->where('workspaceOrganization.labels.clients', 'Patients')
                    ->where('summary.todaySubmissionsCount', 2)
                    ->where('summary.unlinkedIntakeCount', 2)
                    ->where('summary.todayServiceRecordsCount', 1)
                    ->where('summary.confirmedTotalMinor', 350000)
                    ->where('summary.confirmedCount', 3)
                    ->where('summary.pendingCount', 1)
                    ->where('summary.pendingTotalMinor', 200000)
                    ->where('summary.byMethod.0.key', 'cash')
                    ->where('summary.byMethod.0.totalMinor', 150000)
                    ->where('summary.byMethod.1.key', 'gcash')
                    ->where('summary.byMethod.1.totalMinor', 80000)
                    ->where('summary.byMethod.2.key', 'hmo')
                    ->where('summary.byMethod.2.totalMinor', 120000)
                    ->where('summary.publicIntakeQrSvg', fn (mixed $svg): bool => is_string($svg) && str_contains($svg, '<svg'))
                    ->has('summary.todayPayments', 5),
            );
    }
}
