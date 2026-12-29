<?php

namespace Tests\Feature;

use App\Mail\ClientServiceRecordSummaryMail;
use App\Mail\MissedOnlineBookingAlertMail;
use App\Mail\OwnerWorkspaceInvitationMail;
use App\Models\Organization;
use App\Notifications\AgedPendingReceivablesNotification;
use App\Notifications\DailyFollowUpDigestNotification;
use App\Notifications\MissedOnlineBookingNotification;
use App\Notifications\MonthlyReportReadyNotification;
use App\Notifications\NewIntakeSubmissionNotification;
use App\Notifications\OrganizationInvitationNotification;
use App\Notifications\TeamInviteAcceptedNotification;
use App\Notifications\TrialEndingSoonNotification;
use App\Notifications\WorkspaceNotification;
use App\Notifications\WorkspaceTestNotification;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class QueueableMailAndNotificationsTest extends TestCase
{
    use RefreshDatabase;

    public function test_all_mailables_implement_should_queue_after_commit_with_retry_defaults(): void
    {
        $mailableClasses = [
            ClientServiceRecordSummaryMail::class,
            MissedOnlineBookingAlertMail::class,
            OwnerWorkspaceInvitationMail::class,
        ];

        foreach ($mailableClasses as $class) {
            $reflection = new \ReflectionClass($class);
            $this->assertTrue($reflection->implementsInterface(ShouldQueue::class), "{$class} must implement ShouldQueue.");
            $this->assertTrue($reflection->implementsInterface(ShouldQueueAfterCommit::class), "{$class} must implement ShouldQueueAfterCommit.");

            $defaults = $reflection->getDefaultProperties();
            $this->assertSame(3, $defaults['tries'] ?? null, "{$class} should default \$tries to 3.");
            $this->assertSame([10, 60, 300], $defaults['backoff'] ?? null, "{$class} should default \$backoff to [10, 60, 300].");
        }
    }

    public function test_mailables_serialize_and_render_cleanly_after_deserialization(): void
    {
        $ownerMail = new OwnerWorkspaceInvitationMail(
            organizationName: 'Smile Craft',
            ownerName: 'Dr. Liza',
            ownerEmail: 'liza@example.com',
            temporaryPassword: 'TempPass1234',
            loginUrl: 'https://folix.test/login',
            trialDurationDays: 30,
        );

        /** @var OwnerWorkspaceInvitationMail $unserializedOwner */
        $unserializedOwner = unserialize(serialize($ownerMail));
        $renderedOwner = $unserializedOwner->render();
        $this->assertStringContainsString('Smile Craft', $renderedOwner);
        $this->assertStringContainsString('TempPass1234', $renderedOwner);

        $summaryMail = new ClientServiceRecordSummaryMail(
            summary: [
                'timezone' => 'Asia/Manila',
                'organization' => [
                    'name' => 'Smile Craft',
                    'slogan' => 'Gentle care',
                    'address' => 'Davao City',
                    'phone' => '+63 917 123 4567',
                    'contact_email' => 'hello@smilecraft.ph',
                ],
                'client' => ['name' => 'Maria Clara'],
                'service' => [
                    'title' => 'Consultation',
                    'occurred_at_formatted' => 'Dec 25, 2026, 9:00 AM',
                    'provider_name' => 'Dr. Liza',
                    'summary' => 'Initial exam completed.',
                    'detailed_notes' => null,
                ],
                'billing' => [
                    'billed_formatted' => '₱500.00',
                    'confirmed_paid_formatted' => '₱500.00',
                    'pending_paid_minor' => 0,
                    'pending_paid_formatted' => '₱0.00',
                    'remaining_balance_formatted' => '₱0.00',
                ],
                'follow_up' => [
                    'date' => null,
                    'note' => null,
                ],
                'custom_message' => 'Thank you!',
                'plain_text' => 'Visit Summary — Consultation',
            ],
            replyToEmail: 'hello@smilecraft.ph',
        );

        /** @var ClientServiceRecordSummaryMail $unserializedSummary */
        $unserializedSummary = unserialize(serialize($summaryMail));
        $renderedSummary = $unserializedSummary->render();
        $this->assertStringContainsString('Smile Craft', $renderedSummary);
        $this->assertStringContainsString('Consultation', $renderedSummary);
    }

    public function test_all_notifications_implement_should_queue_after_commit_with_retry_defaults(): void
    {
        $notificationClasses = [
            WorkspaceNotification::class,
            WorkspaceTestNotification::class,
            MonthlyReportReadyNotification::class,
            TrialEndingSoonNotification::class,
            AgedPendingReceivablesNotification::class,
            DailyFollowUpDigestNotification::class,
            NewIntakeSubmissionNotification::class,
            MissedOnlineBookingNotification::class,
            TeamInviteAcceptedNotification::class,
            OrganizationInvitationNotification::class,
        ];

        foreach ($notificationClasses as $class) {
            $reflection = new \ReflectionClass($class);
            $this->assertTrue($reflection->implementsInterface(ShouldQueue::class), "{$class} must implement ShouldQueue.");
            $this->assertTrue($reflection->implementsInterface(ShouldQueueAfterCommit::class), "{$class} must implement ShouldQueueAfterCommit.");

            $defaults = $reflection->getDefaultProperties();
            $this->assertSame(3, $defaults['tries'] ?? null, "{$class} should default \$tries to 3.");
            $this->assertSame([10, 60, 300], $defaults['backoff'] ?? null, "{$class} should default \$backoff to [10, 60, 300].");
        }
    }

    public function test_mail_send_dispatches_to_queue_when_queue_is_faked(): void
    {
        Mail::fake();
        Queue::fake();

        Mail::to('test@example.com')->send(new OwnerWorkspaceInvitationMail(
            organizationName: 'Queue Clinic',
            ownerName: 'Owner',
            ownerEmail: 'test@example.com',
            temporaryPassword: 'TempPassword1',
            loginUrl: 'https://folix.test/login',
            trialDurationDays: 30,
        ));

        Mail::assertQueued(OwnerWorkspaceInvitationMail::class);
    }

    public function test_organization_logo_media_conversions_remain_non_queued(): void
    {
        $org = new Organization;
        $org->registerMediaConversions();

        $conversions = (new \ReflectionProperty($org, 'mediaConversions'))->getValue($org);
        $this->assertIsArray($conversions);
        $this->assertNotEmpty($conversions);

        foreach ($conversions as $conversion) {
            $this->assertFalse($conversion->shouldBeQueued(), 'Organization logo conversions must remain nonQueued().');
        }
    }
}
