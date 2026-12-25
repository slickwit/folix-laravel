<?php

namespace Tests\Feature\Workspace;

use App\Enums\OrganizationRole;
use App\Mail\FollowUpReminderMail;
use App\Models\Activity;
use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class FollowUpReminderTest extends TestCase
{
    use RefreshDatabase;

    public function test_can_send_single_email_sms_and_copy_follow_up_reminders(): void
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

        $record = app(OrganizationContext::class)->run($org->id, function () use ($staff): ServiceRecord {
            $client = Client::factory()->create([
                'display_name' => 'Maria Santos',
                'email' => 'maria@example.com',
                'phone' => '+63 917 555 0198',
            ]);

            return ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'recorded_by' => $staff->id,
                'title' => 'Dental Cleaning',
                'next_follow_up_at' => now('Asia/Manila')->subDays(2)->format('Y-m-d'),
            ]);
        });

        // 1. Email reminder queues FollowUpReminderMail & sets last_follow_up_reminded_at.
        $this->actingAs($staff)
            ->post(route('workspace.follow-ups.send-reminder', $record), [
                'channel' => 'email',
                'recipient_email' => 'maria@example.com',
                'subject' => 'We missed your follow-up',
                'message' => 'Please reply to rebook your follow-up!',
            ])
            ->assertRedirect();

        Mail::assertQueued(FollowUpReminderMail::class, static function (FollowUpReminderMail $mail): bool {
            return $mail->hasTo('maria@example.com')
                && $mail->subjectLine === 'We missed your follow-up'
                && str_contains($mail->messageBody, 'Please reply to rebook');
        });

        $record->refresh();
        $this->assertNotNull($record->last_follow_up_reminded_at);

        // 2. SMS & Copy channels log activity without sending emails.
        Mail::fake();

        $this->actingAs($staff)
            ->post(route('workspace.follow-ups.send-reminder', $record), [
                'channel' => 'sms',
                'subject' => 'We missed your follow-up',
                'message' => 'SMS body',
            ])
            ->assertRedirect();

        $this->actingAs($staff)
            ->post(route('workspace.follow-ups.send-reminder', $record), [
                'channel' => 'copy',
                'subject' => 'We missed your follow-up',
                'message' => 'Copied body',
            ])
            ->assertRedirect();

        Mail::assertNothingQueued();

        app(OrganizationContext::class)->run($org->id, function (): void {
            $this->assertSame(
                3,
                Activity::query()->where('log_name', 'service_records')->where('event', 'follow_up_reminder_sent')->count(),
            );
        });
    }

    public function test_rejects_completed_follow_up_missing_email_and_cross_org_records(): void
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
        $staffB = User::factory()->memberOf($orgB, OrganizationRole::Staff->value)->create();

        [$openA, $completedA] = app(OrganizationContext::class)->run($orgA->id, function () use ($staffA): array {
            $client = Client::factory()->create(['email' => 'a@example.com']);
            $open = ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'recorded_by' => $staffA->id,
                'next_follow_up_at' => now('Asia/Manila')->format('Y-m-d'),
            ]);
            $done = ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'recorded_by' => $staffA->id,
                'next_follow_up_at' => now('Asia/Manila')->format('Y-m-d'),
                'follow_up_completed_at' => now(),
            ]);

            return [$open, $done];
        });

        $recordB = app(OrganizationContext::class)->run($orgB->id, function () use ($staffB): ServiceRecord {
            $client = Client::factory()->create(['email' => 'b@example.com']);

            return ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'recorded_by' => $staffB->id,
                'next_follow_up_at' => now('Asia/Manila')->format('Y-m-d'),
            ]);
        });

        $this->actingAs($staffA)
            ->postJson(route('workspace.follow-ups.send-reminder', $completedA), [
                'channel' => 'copy',
                'subject' => 'Follow-up',
                'message' => 'Hello',
            ])
            ->assertStatus(422);

        $this->actingAs($staffA)
            ->postJson(route('workspace.follow-ups.send-reminder', $openA), [
                'channel' => 'email',
                'recipient_email' => '',
                'subject' => 'Follow-up',
                'message' => 'Hello',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('recipient_email');

        $this->actingAs($staffA)
            ->postJson(route('workspace.follow-ups.send-reminder', $recordB), [
                'channel' => 'copy',
                'subject' => 'Follow-up',
                'message' => 'Hello',
            ])
            ->assertNotFound();

        Mail::assertNothingQueued();
    }

    public function test_bulk_follow_up_reminders_use_bucket_wording_and_hard_skip_completed_and_no_email(): void
    {
        Mail::fake();

        $org = Organization::factory()->create([
            'name' => 'Smile Studio',
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        [$overdue, $dueToday, $upcoming, $completed, $noEmail] = app(OrganizationContext::class)->run($org->id, function () use ($staff): array {
            $today = now('Asia/Manila');
            $c1 = Client::factory()->create(['display_name' => 'Overdue Client', 'email' => 'overdue@example.com']);
            $c2 = Client::factory()->create(['display_name' => 'Today Client', 'email' => 'today@example.com']);
            $c3 = Client::factory()->create(['display_name' => 'Upcoming Client', 'email' => 'upcoming@example.com']);
            $c4 = Client::factory()->create(['display_name' => 'Done Client', 'email' => 'done@example.com']);
            $c5 = Client::factory()->create(['display_name' => 'No Email Client', 'email' => null]);

            return [
                ServiceRecord::factory()->create([
                    'client_id' => $c1->id,
                    'recorded_by' => $staff->id,
                    'title' => 'Scaling',
                    'next_follow_up_at' => $today->copy()->subDays(3)->format('Y-m-d'),
                ]),
                ServiceRecord::factory()->create([
                    'client_id' => $c2->id,
                    'recorded_by' => $staff->id,
                    'title' => 'Checkup',
                    'next_follow_up_at' => $today->format('Y-m-d'),
                ]),
                ServiceRecord::factory()->create([
                    'client_id' => $c3->id,
                    'recorded_by' => $staff->id,
                    'title' => 'Whitening',
                    'next_follow_up_at' => $today->copy()->addDays(5)->format('Y-m-d'),
                ]),
                ServiceRecord::factory()->create([
                    'client_id' => $c4->id,
                    'recorded_by' => $staff->id,
                    'title' => 'Extraction',
                    'next_follow_up_at' => $today->format('Y-m-d'),
                    'follow_up_completed_at' => now(),
                ]),
                ServiceRecord::factory()->create([
                    'client_id' => $c5->id,
                    'recorded_by' => $staff->id,
                    'title' => 'Consultation',
                    'next_follow_up_at' => $today->format('Y-m-d'),
                ]),
            ];
        });

        $this->actingAs($staff)
            ->post(route('workspace.follow-ups.send-reminders.bulk'), [
                'service_record_ids' => [
                    $overdue->id,
                    $dueToday->id,
                    $upcoming->id,
                    $completed->id,
                    $noEmail->id,
                ],
            ])
            ->assertRedirect();

        Mail::assertQueued(FollowUpReminderMail::class, 3);
        Mail::assertQueued(FollowUpReminderMail::class, static fn (FollowUpReminderMail $mail): bool => $mail->hasTo('overdue@example.com') && str_contains($mail->messageBody, 'We missed your follow-up'));
        Mail::assertQueued(FollowUpReminderMail::class, static fn (FollowUpReminderMail $mail): bool => $mail->hasTo('today@example.com') && str_contains($mail->messageBody, 'due today'));
        Mail::assertQueued(FollowUpReminderMail::class, static fn (FollowUpReminderMail $mail): bool => $mail->hasTo('upcoming@example.com') && str_contains($mail->messageBody, 'Heads-up that your upcoming follow-up'));

        $this->assertNotNull($overdue->refresh()->last_follow_up_reminded_at);
        $this->assertNotNull($dueToday->refresh()->last_follow_up_reminded_at);
        $this->assertNotNull($upcoming->refresh()->last_follow_up_reminded_at);
        $this->assertNull($completed->refresh()->last_follow_up_reminded_at);
        $this->assertNull($noEmail->refresh()->last_follow_up_reminded_at);

        // Verify /workspace/follow-ups renders cleanly with eager-loaded email & reminderMessage.
        $this->actingAs($staff)
            ->get(route('workspace.follow-ups.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/follow-ups/index')
                ->has('followUps.data', 4)
                ->has('followUps.data.0.reminderMessage.subject')
                ->has('followUps.data.0.reminderMessage.body')
            );
    }
}
