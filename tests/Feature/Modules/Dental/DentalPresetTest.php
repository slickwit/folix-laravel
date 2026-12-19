<?php

namespace Tests\Feature\Modules\Dental;

use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Modules\Dental\DentalMetadata;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\DentalClinicSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class DentalPresetTest extends TestCase
{
    use RefreshDatabase;

    public function test_applies_dental_labels_payment_methods_and_ra_10173_consent_form_to_organization(): void
    {
        $organization = Organization::factory()->create();

        $form = app(DentalPreset::class)->applyTo($organization);

        $this->assertSame('Clinic', $organization->metadata['labels']['organization'] ?? null);
        $this->assertSame('Patient', $organization->metadata['labels']['client'] ?? null);
        $this->assertArrayHasKey('gcash', $organization->metadata['payment_methods'] ?? []);
        $this->assertArrayHasKey('hmo', $organization->metadata['payment_methods'] ?? []);
        $this->assertSame(IntakeForm::STATUS_DRAFT, $form->status);
        $this->assertTrue($form->consent_config['required'] ?? false);
        $this->assertTrue($form->consent_config['signature_required'] ?? false);
        $this->assertStringContainsString('Republic Act No. 10173', $form->consent_config['text'] ?? '');
        $this->assertNull(app(OrganizationContext::class)->id());
    }

    public function test_validates_fdi_tooth_numbers_and_rejects_invalid_teeth(): void
    {
        $valid = DentalMetadata::validateServiceRecord([
            'dental' => [
                'procedure' => 'restoration',
                'teeth' => [11, 36, 55],
                'surfaces' => ['M', 'O'],
                'findings' => 'Composite restoration.',
            ],
        ]);

        $this->assertSame([11, 36, 55], $valid['dental']['teeth']);

        $this->expectException(ValidationException::class);

        DentalMetadata::validateServiceRecord([
            'dental' => [
                'procedure' => 'restoration',
                'teeth' => [19],
                'surfaces' => ['O'],
                'findings' => null,
            ],
        ]);
    }

    public function test_database_seeder_populates_davao_clinic_and_keeps_second_organization_empty(): void
    {
        $this->seed(DatabaseSeeder::class);

        $context = app(OrganizationContext::class);
        $clinic = Organization::query()->where('slug', DentalClinicSeeder::CLINIC_SLUG)->firstOrFail();
        $emptyOrg = Organization::query()->where('slug', DatabaseSeeder::EMPTY_ORGANIZATION_SLUG)->firstOrFail();

        $clinicCounts = $context->run($clinic->id, fn (): array => [
            'clients' => Client::query()->count(),
            'archived_clients' => Client::query()->whereNotNull('archived_at')->count(),
            'forms' => IntakeForm::query()->count(),
            'submissions' => IntakeSubmission::query()->count(),
            'unlinked_submissions' => IntakeSubmission::query()->whereNull('client_id')->count(),
            'service_records' => ServiceRecord::query()->count(),
            'payments' => Payment::query()->count(),
        ]);

        $emptyOrgCounts = $context->run($emptyOrg->id, fn (): array => [
            'clients' => Client::query()->count(),
            'forms' => IntakeForm::query()->count(),
            'submissions' => IntakeSubmission::query()->count(),
            'service_records' => ServiceRecord::query()->count(),
            'payments' => Payment::query()->count(),
        ]);

        $this->assertSame(15, $clinicCounts['clients']);
        $this->assertSame(1, $clinicCounts['archived_clients']);
        $this->assertSame(1, $clinicCounts['forms']);
        $this->assertSame(18, $clinicCounts['submissions']);
        $this->assertSame(2, $clinicCounts['unlinked_submissions']);
        $this->assertGreaterThanOrEqual(20, $clinicCounts['service_records']);
        $this->assertGreaterThanOrEqual(20, $clinicCounts['payments']);
        $this->assertSame([
            'clients' => 0,
            'forms' => 0,
            'submissions' => 0,
            'service_records' => 0,
            'payments' => 0,
        ], $emptyOrgCounts);
    }
}
