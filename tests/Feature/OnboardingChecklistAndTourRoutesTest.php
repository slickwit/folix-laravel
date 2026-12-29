<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Appointment;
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

class OnboardingChecklistAndTourRoutesTest extends TestCase
{
    use RefreshDatabase;

    public function test_dashboard_returns_accurate_onboarding_checklist_booleans_with_strict_org_isolation(): void
    {
        $context = app(OrganizationContext::class);

        $emptyOrg = Organization::factory()->create(['name' => 'Empty Clinic']);
        $emptyOwner = User::factory()->memberOf($emptyOrg, OrganizationRole::Owner->value)->create();
        $emptyStaff = User::factory()->memberOf($emptyOrg, OrganizationRole::Staff->value)->create();

        $populatedOrg = Organization::factory()->create(['name' => 'Populated Clinic']);
        $populatedOwner = User::factory()->memberOf($populatedOrg, OrganizationRole::Owner->value)->create();
        $populatedStaff = User::factory()->memberOf($populatedOrg, OrganizationRole::Staff->value)->create();

        $context->run($populatedOrg->id, function () use ($populatedOrg, $populatedOwner): void {
            $form = IntakeForm::factory()->for($populatedOrg)->published()->create([
                'expires_at' => null,
            ]);
            $version = $form->versions()->firstOrFail();

            $client = Client::factory()->create(['display_name' => 'Maria Santos']);

            $submission = IntakeSubmission::factory()->for($form, 'intakeForm')->create([
                'organization_id' => $populatedOrg->id,
                'form_version_id' => $version->id,
                'client_id' => null,
            ]);
            $submission->linkClient($client, $populatedOwner);

            Appointment::factory()->create([
                'client_id' => $client->id,
                'client_name' => $client->display_name,
            ]);

            $record = ServiceRecord::factory()->for($client)->create([
                'recorded_by' => $populatedOwner->id,
                'title' => 'Consultation',
            ]);

            Payment::factory()->confirmed()->for($client)->create([
                'service_record_id' => $record->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
            ]);
        });

        // Empty org sees all false despite populatedOrg having records across all 5 tables
        foreach ([$emptyOwner, $emptyStaff] as $user) {
            $this->actingAs($user)
                ->get(route('dashboard'))
                ->assertOk()
                ->assertInertia(
                    fn (AssertableInertia $page) => $page
                        ->component('dashboard')
                        ->where('onboarding_checklist.has_intake_submission', false)
                        ->where('onboarding_checklist.has_client', false)
                        ->where('onboarding_checklist.has_appointment', false)
                        ->where('onboarding_checklist.has_service_record', false)
                        ->where('onboarding_checklist.has_payment', false),
                );
        }

        // Populated org sees all true for both owner and staff
        foreach ([$populatedOwner, $populatedStaff] as $user) {
            $this->actingAs($user)
                ->get(route('dashboard'))
                ->assertOk()
                ->assertInertia(
                    fn (AssertableInertia $page) => $page
                        ->component('dashboard')
                        ->where('onboarding_checklist.has_intake_submission', true)
                        ->where('onboarding_checklist.has_client', true)
                        ->where('onboarding_checklist.has_appointment', true)
                        ->where('onboarding_checklist.has_service_record', true)
                        ->where('onboarding_checklist.has_payment', true),
                );
        }
    }

    public function test_owner_and_staff_can_load_dashboard_and_all_tour_target_routes_without_lazy_loading(): void
    {
        $organization = Organization::factory()->create(['name' => 'Tour Ready Clinic']);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create();

        $tourRoutes = [
            ['name' => 'dashboard', 'component' => 'dashboard'],
            ['name' => 'workspace.check-ins.index', 'component' => 'workspace/check-ins/index'],
            ['name' => 'workspace.appointments.index', 'component' => 'workspace/appointments/index'],
            ['name' => 'workspace.online-booking.index', 'component' => 'workspace/online-booking/index'],
            ['name' => 'workspace.clients.index', 'component' => 'workspace/clients/index'],
            ['name' => 'workspace.service-records.index', 'component' => 'workspace/service-records/index'],
            ['name' => 'workspace.payments.index', 'component' => 'workspace/payments/index'],
        ];

        foreach ([$owner, $staff] as $user) {
            foreach ($tourRoutes as $target) {
                $this->actingAs($user)
                    ->get(route($target['name']))
                    ->assertOk()
                    ->assertInertia(
                        fn (AssertableInertia $page) => $page->component($target['component']),
                    );
            }
        }
    }
}
