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
use App\Modules\Dental\DentalMetadata;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class PrintSummaryControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_intake_print_route_renders_historical_version_snapshot_even_after_v2_is_published(): void
    {
        Storage::fake('local');

        $organization = Organization::factory()->create([
            'name' => 'Ngiti Dental Clinic',
            'timezone' => 'Asia/Manila',
        ]);
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create();
        $form = app(DentalPreset::class)->applyTo($organization);

        [$v1, $submission, $client] = app(OrganizationContext::class)->run($organization->id, function () use ($form, $organization, $staff): array {
            $v1 = $form->publish();
            $client = Client::factory()->create([
                'display_name' => 'Elena Morales',
                'phone' => '+63 917 555 1234',
                'email' => 'elena@example.com',
            ]);

            $submission = $form->submit($v1, [
                'answers' => [
                    'full_name' => 'Elena Morales',
                    'birthdate' => '1992-06-15',
                    'mobile_number' => '+63 917 555 1234',
                    'home_address' => 'Matina, Davao City',
                    'emergency_contact_name' => 'Daniel Morales',
                    'emergency_contact_phone' => '+63 917 555 1235',
                    'reason_for_visit' => 'Check-up or cleaning',
                    'in_good_health' => true,
                    'under_medical_treatment' => false,
                ],
                'consented_at' => '2026-12-21 06:30:00',
                'submitted_at' => '2026-12-21 06:30:00',
                'signer_name' => 'Elena Morales',
                'signer_relationship' => 'self',
                'signature_path' => "signatures/{$organization->id}/waiver.png",
            ]);
            $submission->linkClient($client, $staff);

            $submission
                ->addMedia(UploadedFile::fake()->image('sig.png', 80, 30))
                ->withCustomProperties(['organization_id' => $organization->id])
                ->toMediaCollection(IntakeSubmission::MEDIA_COLLECTION_SIGNATURES, 'local');

            // Publish v2 with completely different consent wording.
            $form->update([
                'name' => 'Updated Intake v2',
                'consent_config' => [
                    'title' => 'Brand New v2 Privacy Notice',
                    'text' => 'Completely new v2 consent text that must not overwrite v1.',
                    'required' => true,
                    'signature_required' => true,
                ],
            ]);
            $form->publish();

            return [$v1, $submission, $client];
        });

        $this->actingAs($staff)
            ->get(route('workspace.intake-submissions.print', $submission))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/print/intake-submission')
                    ->where('organization.name', 'Ngiti Dental Clinic')
                    ->where('organization.labels.client', 'Patient')
                    ->where('client.id', $client->id)
                    ->where('client.displayName', 'Elena Morales')
                    ->where('submission.id', $submission->id)
                    ->where('submission.versionNumber', $v1->version_number)
                    ->where('submission.timezone', 'Asia/Manila')
                    ->where('submission.submittedAtFormatted', 'Dec 21, 2026, 2:30 PM')
                    ->where('submission.signatureUrl', route('workspace.intake-submissions.signature', $submission))
                    ->where('submission.consentSnapshot.text', fn (string $text): bool => str_contains($text, 'Republic Act No. 10173') && ! str_contains($text, 'Completely new v2')),
            );
    }

    public function test_visit_and_payment_print_routes_render_dental_metadata_and_payment_statuses(): void
    {
        $organization = Organization::factory()->create([
            'name' => 'Ngiti Dental Clinic',
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
        ]);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create(['name' => 'Dr. Liza Arcenas']);
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create(['name' => 'Joy Pacaña']);
        app(DentalPreset::class)->applyTo($organization);

        [$serviceRecord, $voidedPayment, $pendingPayment] = app(OrganizationContext::class)->run($organization->id, function () use ($owner): array {
            $client = Client::factory()->create([
                'display_name' => 'Marco Reyes',
                'phone' => '+63 917 888 0001',
            ]);

            $record = ServiceRecord::factory()->for($client)->create([
                'recorded_by' => $owner->id,
                'title' => 'Composite restoration',
                'summary' => 'Class I caries on 36.',
                'notes' => 'Follow up in 6 months.',
                'occurred_at' => '2026-12-21 08:00:00',
                'metadata' => DentalMetadata::validateServiceRecord([
                    'dental' => [
                        'procedure' => 'restoration',
                        'teeth' => [36],
                        'surfaces' => ['O'],
                        'findings' => 'Class I caries on 36.',
                    ],
                ]),
            ]);

            $voided = Payment::factory()->confirmed()->forServiceRecord($record)->create([
                'amount_minor' => 150000,
                'method' => 'cash',
                'paid_at' => '2026-12-21 08:30:00',
            ]);
            $voided->voidEntry($owner, 'Entered wrong method');

            $pending = Payment::factory()->forServiceRecord($record)->create([
                'amount_minor' => 150000,
                'method' => 'hmo',
                'payer_type' => Payment::PAYER_THIRD_PARTY,
                'payer_name' => 'Maxicare',
            ]);

            return [$record, $voided, $pending];
        });

        $this->actingAs($staff)
            ->get(route('workspace.service-records.print', $serviceRecord))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/print/visit-summary')
                    ->where('organization.name', 'Ngiti Dental Clinic')
                    ->where('organization.presetKey', 'dental')
                    ->where('client.displayName', 'Marco Reyes')
                    ->where('serviceRecord.title', 'Composite restoration')
                    ->where('serviceRecord.occurredAtFormatted', 'Dec 21, 2026, 4:00 PM')
                    ->where('serviceRecord.metadata.dental.procedure', 'restoration')
                    ->has('payments', 2)
                    ->where('payments.0.status', Payment::STATUS_PENDING)
                    ->where('payments.0.payerName', 'Maxicare')
                    ->where('payments.1.status', Payment::STATUS_VOIDED)
                    ->where('payments.1.voidReason', 'Entered wrong method'),
            );

        $this->actingAs($staff)
            ->get(route('workspace.payments.print', $voidedPayment))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/print/visit-summary')
                    ->where('serviceRecord.id', $serviceRecord->id)
                    ->has('payments', 1)
                    ->where('payments.0.id', $voidedPayment->id)
                    ->where('payments.0.status', Payment::STATUS_VOIDED),
            );
    }

    public function test_enforces_spatie_permissions_authentication_and_cross_organization_isolation(): void
    {
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $ownerB = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create();
        $unprivilegedMember = User::factory()->create();
        $orgA->users()->attach($unprivilegedMember->id, ['role' => OrganizationRole::Staff->value]); // Attached without Spatie permissions

        [$submissionA, $recordA, $paymentA] = app(OrganizationContext::class)->run($orgA->id, function (): array {
            $client = Client::factory()->create();
            $form = IntakeForm::factory()->create();
            $version = $form->publish();
            $submission = $form->submit($version, [
                'answers' => [
                    'full_name' => 'Ana Lim',
                    'mobile_number' => '+63 917 555 0000',
                    'reason_for_visit' => 'Check-up',
                ],
                'consented_at' => now(),
            ]);
            $record = ServiceRecord::factory()->for($client)->create();
            $payment = Payment::factory()->forServiceRecord($record)->create();

            return [$submission, $record, $payment];
        });

        // Guests redirect to login.
        $this->get(route('workspace.intake-submissions.print', $submissionA))->assertRedirect(route('login'));
        $this->get(route('workspace.service-records.print', $recordA))->assertRedirect(route('login'));
        $this->get(route('workspace.payments.print', $paymentA))->assertRedirect(route('login'));

        // Member without Spatie permissions gets 403.
        $this->actingAs($unprivilegedMember)->get(route('workspace.intake-submissions.print', $submissionA))->assertForbidden();
        $this->actingAs($unprivilegedMember)->get(route('workspace.service-records.print', $recordA))->assertForbidden();
        $this->actingAs($unprivilegedMember)->get(route('workspace.payments.print', $paymentA))->assertForbidden();

        // Cross-org owner gets 404.
        $this->actingAs($ownerB)->get(route('workspace.intake-submissions.print', $submissionA))->assertNotFound();
        $this->actingAs($ownerB)->get(route('workspace.service-records.print', $recordA))->assertNotFound();
        $this->actingAs($ownerB)->get(route('workspace.payments.print', $paymentA))->assertNotFound();
    }
}
