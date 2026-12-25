<?php

namespace Tests\Feature\Workspace;

use App\Enums\OrganizationRole;
use App\Mail\AppointmentReminderMail;
use App\Models\Activity;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\Organization;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class AppointmentReminderTest extends TestCase
{
    use RefreshDatabase;

    public function test_can_send_email_reminder_and_log_sms_and_copy_reminders(): void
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

        $appointment = app(OrganizationContext::class)->run($org->id, function (): Appointment {
            $client = Client::factory()->create([
                'display_name' => 'Maria Santos',
                'email' => 'maria@example.com',
                'phone' => '+63 917 555 0198',
            ]);

            return Appointment::factory()->create([
                'client_id' => $client->id,
                'client_name' => $client->display_name,
                'client_phone' => $client->phone,
                'title' => 'Dental Cleaning',
                'scheduled_start_at' => now('Asia/Manila')->addDay()->setTime(10, 0)->utc(),
                'scheduled_end_at' => now('Asia/Manila')->addDay()->setTime(10, 45)->utc(),
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
        });

        // 1. Email reminder queues AppointmentReminderMail & sets last_reminded_at.
        $this->actingAs($staff)
            ->post(route('workspace.appointments.send-reminder', $appointment), [
                'channel' => 'email',
                'kind' => 'reminder',
                'recipient_email' => 'maria@example.com',
                'subject' => 'Reminder: Dental Cleaning',
                'message' => 'See you tomorrow at 10:00 AM!',
            ])
            ->assertRedirect();

        Mail::assertQueued(AppointmentReminderMail::class, static function (AppointmentReminderMail $mail): bool {
            return $mail->hasTo('maria@example.com')
                && $mail->subjectLine === 'Reminder: Dental Cleaning'
                && str_contains($mail->messageBody, 'See you tomorrow');
        });

        $appointment->refresh();
        $this->assertNotNull($appointment->last_reminded_at);

        // 2. SMS and copy channels log activity without sending email.
        Mail::fake();

        $this->actingAs($staff)
            ->post(route('workspace.appointments.send-reminder', $appointment), [
                'channel' => 'sms',
                'kind' => 'reminder',
                'subject' => 'Reminder: Dental Cleaning',
                'message' => 'SMS reminder text',
            ])
            ->assertRedirect();

        $this->actingAs($staff)
            ->post(route('workspace.appointments.send-reminder', $appointment), [
                'channel' => 'copy',
                'kind' => 'no_show',
                'subject' => 'We missed you today',
                'message' => 'Reply to rebook anytime!',
            ])
            ->assertRedirect();

        Mail::assertNothingQueued();

        app(OrganizationContext::class)->run($org->id, function (): void {
            $this->assertSame(
                2,
                Activity::query()->where('log_name', 'appointments')->where('event', 'reminder_sent')->count(),
            );
            $this->assertSame(
                1,
                Activity::query()->where('log_name', 'appointments')->where('event', 'rebook_message_sent')->count(),
            );
        });
    }

    public function test_email_channel_requires_valid_email_and_enforces_tenant_isolation(): void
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

        $appointmentA = app(OrganizationContext::class)->run($orgA->id, function (): Appointment {
            return Appointment::factory()->create([
                'scheduled_start_at' => now('Asia/Manila')->setTime(14, 0)->utc(),
                'scheduled_end_at' => now('Asia/Manila')->setTime(14, 30)->utc(),
            ]);
        });

        $appointmentB = app(OrganizationContext::class)->run($orgB->id, function (): Appointment {
            return Appointment::factory()->create([
                'scheduled_start_at' => now('Asia/Manila')->setTime(14, 0)->utc(),
                'scheduled_end_at' => now('Asia/Manila')->setTime(14, 30)->utc(),
            ]);
        });

        // Missing email rejected cleanly with 422.
        $this->actingAs($staffA)
            ->postJson(route('workspace.appointments.send-reminder', $appointmentA), [
                'channel' => 'email',
                'kind' => 'reminder',
                'recipient_email' => '',
                'subject' => 'Reminder',
                'message' => 'Hello',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('recipient_email');

        // Cross-org appointment returns 404.
        $this->actingAs($staffA)
            ->postJson(route('workspace.appointments.send-reminder', $appointmentB), [
                'channel' => 'copy',
                'kind' => 'reminder',
                'subject' => 'Reminder',
                'message' => 'Hello',
            ])
            ->assertNotFound();

        Mail::assertNothingQueued();
    }

    public function test_tomorrow_view_filters_appointments_in_org_timezone_without_lazy_loading(): void
    {
        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        app(OrganizationContext::class)->run($org->id, function (): void {
            $todayStart = now('Asia/Manila')->setTime(10, 0)->utc();
            $tomorrowStart = now('Asia/Manila')->addDay()->setTime(10, 0)->utc();
            $dayAfterStart = now('Asia/Manila')->addDays(2)->setTime(10, 0)->utc();

            Appointment::factory()->create([
                'title' => 'Today Visit',
                'scheduled_start_at' => $todayStart,
                'scheduled_end_at' => $todayStart->copy()->addMinutes(30),
            ]);

            Appointment::factory()->create([
                'title' => 'Tomorrow Visit',
                'scheduled_start_at' => $tomorrowStart,
                'scheduled_end_at' => $tomorrowStart->copy()->addMinutes(30),
            ]);

            Appointment::factory()->create([
                'title' => 'Day After Visit',
                'scheduled_start_at' => $dayAfterStart,
                'scheduled_end_at' => $dayAfterStart->copy()->addMinutes(30),
            ]);
        });

        $this->actingAs($staff)
            ->get(route('workspace.appointments.index', ['view' => 'tomorrow']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/appointments/index')
                ->where('filters.view', 'tomorrow')
                ->has('appointments', 1)
                ->where('appointments.0.title', 'Tomorrow Visit')
                ->has('appointments.0.reminderMessages.reminder.subject')
                ->has('appointments.0.reminderMessages.no_show.body')
                ->has('appointments.0.reminderMessages.cancelled.body')
            );
    }

    public function test_bulk_appointment_reminders_queue_active_only_and_enforce_tenant_isolation(): void
    {
        Mail::fake();

        $orgA = Organization::factory()->create([
            'name' => 'Alpha Clinic',
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $orgB = Organization::factory()->create([
            'name' => 'Beta Clinic',
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();

        [$scheduled, $cancelled, $noEmail] = app(OrganizationContext::class)->run($orgA->id, function (): array {
            $start = now('Asia/Manila')->addDay()->setTime(9, 0)->utc();
            $c1 = Client::factory()->create(['display_name' => 'Active Client', 'email' => 'active@example.com']);
            $c2 = Client::factory()->create(['display_name' => 'Cancelled Client', 'email' => 'cancelled@example.com']);
            $c3 = Client::factory()->create(['display_name' => 'No Email Client', 'email' => null]);

            return [
                Appointment::factory()->create([
                    'client_id' => $c1->id,
                    'client_name' => $c1->display_name,
                    'title' => 'Active Visit',
                    'status' => Appointment::STATUS_SCHEDULED,
                    'scheduled_start_at' => $start,
                    'scheduled_end_at' => $start->copy()->addMinutes(30),
                ]),
                Appointment::factory()->create([
                    'client_id' => $c2->id,
                    'client_name' => $c2->display_name,
                    'title' => 'Cancelled Visit',
                    'status' => Appointment::STATUS_CANCELLED,
                    'scheduled_start_at' => $start,
                    'scheduled_end_at' => $start->copy()->addMinutes(30),
                ]),
                Appointment::factory()->create([
                    'client_id' => $c3->id,
                    'client_name' => $c3->display_name,
                    'title' => 'No Email Visit',
                    'status' => Appointment::STATUS_SCHEDULED,
                    'scheduled_start_at' => $start,
                    'scheduled_end_at' => $start->copy()->addMinutes(30),
                ]),
            ];
        });

        $otherOrgAppt = app(OrganizationContext::class)->run($orgB->id, function (): Appointment {
            $start = now('Asia/Manila')->addDay()->setTime(9, 0)->utc();
            $client = Client::factory()->create(['email' => 'other@example.com']);

            return Appointment::factory()->create([
                'client_id' => $client->id,
                'client_name' => $client->display_name,
                'title' => 'Other Org Visit',
                'status' => Appointment::STATUS_SCHEDULED,
                'scheduled_start_at' => $start,
                'scheduled_end_at' => $start->copy()->addMinutes(30),
            ]);
        });

        $this->actingAs($staffA)
            ->post(route('workspace.appointments.send-reminders.bulk'), [
                'appointment_ids' => [
                    $scheduled->id,
                    $cancelled->id,
                    $noEmail->id,
                    $otherOrgAppt->id,
                ],
            ])
            ->assertRedirect();

        Mail::assertQueued(AppointmentReminderMail::class, 1);
        Mail::assertQueued(AppointmentReminderMail::class, static fn (AppointmentReminderMail $mail): bool => $mail->hasTo('active@example.com'));

        $this->assertNotNull($scheduled->refresh()->last_reminded_at);
        $this->assertNull($cancelled->refresh()->last_reminded_at);
        $this->assertNull($noEmail->refresh()->last_reminded_at);
        $this->assertNull($otherOrgAppt->refresh()->last_reminded_at);
    }
}
