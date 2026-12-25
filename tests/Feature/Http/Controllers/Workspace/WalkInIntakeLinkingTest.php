<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeFormVersion;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class WalkInIntakeLinkingTest extends TestCase
{
    use RefreshDatabase;

    public function test_one_click_linking_appointment_to_recent_check_in_creates_client_links_both_and_blocks_cross_org(): void
    {
        $context = app(OrganizationContext::class);
        $orgA = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $orgB = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();

        $appointment = null;
        $submissionA = null;
        $submissionB = null;

        $context->run($orgA->id, function () use (&$appointment, &$submissionA): void {
            $appointment = Appointment::query()->create([
                'client_name' => 'Walk-In Juan',
                'client_phone' => '+63 917 555 1234',
                'title' => 'Consultation',
                'scheduled_start_at' => now(),
                'scheduled_end_at' => now()->addMinutes(30),
                'booking_type' => Appointment::BOOKING_WALK_IN,
                'status' => Appointment::STATUS_CHECKED_IN,
            ]);

            $form = IntakeForm::factory()->published()->create();
            $version = IntakeFormVersion::factory()->for($form)->create();
            $submissionA = IntakeSubmission::factory()->for($form)->for($version, 'formVersion')->create([
                'answers' => [
                    'full_name' => 'Juan Dela Cruz',
                    'mobile_number' => '+63 917 555 1234',
                ],
                'submitted_at' => now()->subMinutes(10),
            ]);
        });

        $context->run($orgB->id, function () use (&$submissionB): void {
            $formB = IntakeForm::factory()->published()->create();
            $versionB = IntakeFormVersion::factory()->for($formB)->create();
            $submissionB = IntakeSubmission::factory()->for($formB)->for($versionB, 'formVersion')->create([
                'submitted_at' => now()->subMinutes(5),
            ]);
        });

        // Cross-org submission ID must be rejected
        $this->actingAs($staffA)
            ->post(route('workspace.appointments.link-client', $appointment), [
                'mode' => 'check_in',
                'intake_submission_id' => $submissionB->id,
            ])
            ->assertSessionHasErrors('intake_submission_id');

        // Valid 1-click check-in link
        $this->actingAs($staffA)
            ->post(route('workspace.appointments.link-client', $appointment), [
                'mode' => 'check_in',
                'intake_submission_id' => $submissionA->id,
            ])
            ->assertRedirect();

        $context->run($orgA->id, function () use ($appointment, $submissionA): void {
            $appointment->refresh();
            $submissionA->refresh();

            $this->assertNotNull($appointment->client_id);
            $this->assertSame($appointment->client_id, $submissionA->client_id);
            $this->assertSame('Juan Dela Cruz', $appointment->client_name);

            $this->assertTrue(
                Activity::query()
                    ->where('organization_id', $appointment->organization_id)
                    ->where('event', 'appointment_client_linked')
                    ->where('subject_id', $appointment->id)
                    ->exists(),
            );
        });
    }

    public function test_linking_check_in_to_todays_unlinked_appointment_attaches_without_duplicate(): void
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $existingClient = null;
        $appointment = null;
        $submission = null;

        $context->run($org->id, function () use (&$existingClient, &$appointment, &$submission): void {
            $existingClient = Client::factory()->create([
                'display_name' => 'Maria Clara',
                'phone' => '+63 918 222 3333',
            ]);

            $appointment = Appointment::query()->create([
                'client_name' => 'Maria Clara',
                'client_phone' => '+63 918 222 3333',
                'title' => 'Walk-In Check-In',
                'scheduled_start_at' => now(),
                'scheduled_end_at' => now()->addMinutes(30),
                'booking_type' => Appointment::BOOKING_WALK_IN,
                'status' => Appointment::STATUS_CHECKED_IN,
            ]);

            $form = IntakeForm::factory()->published()->create();
            $version = IntakeFormVersion::factory()->for($form)->create();
            $submission = IntakeSubmission::factory()->for($form)->for($version, 'formVersion')->create([
                'answers' => ['full_name' => 'Maria Clara'],
                'submitted_at' => now(),
            ]);
        });

        $this->actingAs($staff)
            ->patch(route('workspace.intake-submissions.link-client', $submission), [
                'client_id' => $existingClient->id,
                'add_to_queue' => true,
                'appointment_id' => $appointment->id,
            ])
            ->assertRedirect();

        $context->run($org->id, function () use ($existingClient, $appointment, $submission): void {
            $appointment->refresh();
            $submission->refresh();

            $this->assertSame($existingClient->id, $submission->client_id);
            $this->assertSame($existingClient->id, $appointment->client_id);
            $this->assertSame(1, Appointment::query()->count());
        });
    }

    public function test_has_signed_intake_is_accurate_on_client_profile_and_appointments(): void
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $signedClient = null;
        $unsignedClient = null;

        $context->run($org->id, function () use ($staff, &$signedClient, &$unsignedClient): void {
            $signedClient = Client::factory()->create(['display_name' => 'Signed Patient']);
            $unsignedClient = Client::factory()->create(['display_name' => 'Unsigned Patient']);

            $form = IntakeForm::factory()->published()->create();
            $version = IntakeFormVersion::factory()->for($form)->create();
            $submission = IntakeSubmission::factory()->for($form)->for($version, 'formVersion')->create();
            $submission->linkClient($signedClient, $staff);

            $visitStart = now('Asia/Manila')->setTime(10, 0)->utc();

            Appointment::query()->create([
                'client_id' => $signedClient->id,
                'client_name' => $signedClient->display_name,
                'title' => 'Visit A',
                'scheduled_start_at' => $visitStart,
                'scheduled_end_at' => $visitStart->copy()->addMinutes(30),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'status' => Appointment::STATUS_SCHEDULED,
            ]);

            Appointment::query()->create([
                'client_id' => $unsignedClient->id,
                'client_name' => $unsignedClient->display_name,
                'title' => 'Visit B',
                'scheduled_start_at' => $visitStart->copy()->addHour(),
                'scheduled_end_at' => $visitStart->copy()->addMinutes(90),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
        });

        $this->actingAs($staff)
            ->get(route('workspace.clients.show', $unsignedClient))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('client.hasSignedIntake', false),
            );

        $this->actingAs($staff)
            ->get(route('workspace.clients.show', $signedClient))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('client.hasSignedIntake', true),
            );

        $this->actingAs($staff)
            ->get(route('workspace.appointments.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('appointments.0.clientHasSignedIntake', true)
                ->where('appointments.1.clientHasSignedIntake', false),
            );
    }
}
