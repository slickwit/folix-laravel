<?php

namespace App\Listeners;

use App\Mail\AppointmentReminderMail;
use App\Mail\ClientServiceRecordSummaryMail;
use App\Mail\FollowUpReminderMail;
use App\Mail\ManagedTemplateTestMail;
use App\Mail\OwnerWorkspaceInvitationMail;
use App\Mail\PaymentReceiptMail;
use App\Mail\ResentCommunicationMail;
use App\Mail\TrialActivatedNotificationMail;
use App\Mail\TrialActivationMail;
use App\Mail\TrialRequestNotificationMail;
use App\Services\CommunicationLogService;
use Illuminate\Mail\SendQueuedMailable;
use Illuminate\Notifications\SendQueuedNotifications;
use Illuminate\Queue\Events\JobFailed;
use Illuminate\Support\Str;

final class RecordFailedMailJobListener
{
    public function __construct(
        private readonly CommunicationLogService $logs,
    ) {}

    public function handle(JobFailed $event): void
    {
        try {
            $payload = $event->job->payload();
            $commandRaw = $payload['data']['command'] ?? null;

            if (! is_string($commandRaw) || $commandRaw === '') {
                return;
            }

            $commandName = (string) ($payload['data']['commandName'] ?? '');
            if (! in_array($commandName, [SendQueuedMailable::class, SendQueuedNotifications::class], true)) {
                return;
            }

            $command = @unserialize($commandRaw);
            $errorMessage = $event->exception->getMessage() !== ''
                ? $event->exception->getMessage()
                : $event->exception::class;

            if ($command instanceof SendQueuedMailable) {
                $this->recordMailableFailure($command, $errorMessage);

                return;
            }

            if ($command instanceof SendQueuedNotifications) {
                $this->recordNotificationFailure($command, $errorMessage);
            }
        } catch (\Throwable $e) {
            report($e);
        }
    }

    private function recordMailableFailure(SendQueuedMailable $command, string $errorMessage): void
    {
        $mailable = $command->mailable;
        $to = method_exists($mailable, 'envelope') ? ($mailable->to ?? []) : [];
        $recipient = is_array($to) && isset($to[0]['address']) && is_string($to[0]['address'])
            ? $to[0]['address']
            : 'unknown@invalid';
        $recipientName = is_array($to) && isset($to[0]['name']) && is_string($to[0]['name'])
            ? $to[0]['name']
            : null;

        $meta = $this->extractMailableContext($mailable);

        $this->logs->recordFailure([
            'organization_id' => $meta['organization_id'],
            'client_id' => $meta['client_id'],
            'triggered_by_user_id' => $meta['triggered_by_user_id'],
            'resent_from_id' => $meta['resent_from_id'],
            'category' => $meta['category'],
            'template_key' => $meta['template_key'],
            'recipient_name' => $recipientName,
            'recipient_address' => $recipient,
            'subject' => $meta['subject'],
            'is_sensitive' => $meta['is_sensitive'],
            'error_message' => $errorMessage,
            'metadata' => ['job_class' => $mailable::class],
        ]);
    }

    private function recordNotificationFailure(SendQueuedNotifications $command, string $errorMessage): void
    {
        $notification = $command->notification;
        $channels = $command->channels;
        if (! in_array('mail', $channels, true) && $channels !== []) {
            return;
        }

        $notifiable = $command->notifiables->first();
        $recipient = is_object($notifiable) && isset($notifiable->email) && is_string($notifiable->email)
            ? $notifiable->email
            : 'unknown@invalid';
        $recipientName = is_object($notifiable) && isset($notifiable->name) && is_string($notifiable->name)
            ? $notifiable->name
            : null;

        $orgId = null;
        if (property_exists($notification, 'organization') && is_object($notification->organization) && isset($notification->organization->id)) {
            $orgId = (string) $notification->organization->id;
        }

        $shortName = Str::headline(class_basename($notification));

        $this->logs->recordFailure([
            'organization_id' => $orgId,
            'category' => 'system',
            'template_key' => Str::snake(class_basename($notification)),
            'recipient_name' => $recipientName,
            'recipient_address' => $recipient,
            'subject' => "Notification failed: {$shortName}",
            'is_sensitive' => false,
            'error_message' => $errorMessage,
            'metadata' => ['notification_class' => $notification::class],
        ]);
    }

    /**
     * @return array{organization_id: string|null, client_id: string|null, triggered_by_user_id: int|null, resent_from_id: string|null, category: string, template_key: string|null, subject: string, is_sensitive: bool}
     */
    private function extractMailableContext(object $mailable): array
    {
        $defaults = [
            'organization_id' => property_exists($mailable, 'organizationId') && is_string($mailable->organizationId) ? $mailable->organizationId : null,
            'client_id' => property_exists($mailable, 'clientId') && is_string($mailable->clientId) ? $mailable->clientId : null,
            'triggered_by_user_id' => property_exists($mailable, 'triggeredByUserId') && is_int($mailable->triggeredByUserId) ? $mailable->triggeredByUserId : null,
            'resent_from_id' => property_exists($mailable, 'resentFromId') && is_string($mailable->resentFromId) ? $mailable->resentFromId : null,
            'category' => 'general',
            'template_key' => null,
            'subject' => property_exists($mailable, 'subjectLine') && is_string($mailable->subjectLine)
                ? $mailable->subjectLine
                : 'Email failed: '.Str::headline(class_basename($mailable)),
            'is_sensitive' => false,
        ];

        return match ($mailable::class) {
            TrialActivationMail::class => [...$defaults, 'category' => 'onboarding', 'template_key' => 'trial.activation', 'is_sensitive' => true],
            TrialRequestNotificationMail::class => [...$defaults, 'category' => 'onboarding', 'template_key' => 'trial.request_notification'],
            TrialActivatedNotificationMail::class => [...$defaults, 'category' => 'onboarding', 'template_key' => 'trial.activated_notification'],
            OwnerWorkspaceInvitationMail::class => [...$defaults, 'category' => 'onboarding', 'template_key' => 'onboarding.owner_workspace_invitation', 'is_sensitive' => true],
            AppointmentReminderMail::class => [...$defaults, 'category' => 'reminders', 'template_key' => 'reminders.appointment'],
            FollowUpReminderMail::class => [...$defaults, 'category' => 'follow_ups', 'template_key' => 'follow_ups.reminder'],
            ClientServiceRecordSummaryMail::class => [...$defaults, 'category' => 'billing', 'template_key' => 'billing.visit_summary'],
            PaymentReceiptMail::class => [...$defaults, 'category' => 'billing', 'template_key' => 'billing.payment_receipt'],
            ManagedTemplateTestMail::class => [...$defaults, 'category' => 'system', 'template_key' => 'system.template_test'],
            ResentCommunicationMail::class => [
                ...$defaults,
                'category' => $mailable->category,
                'template_key' => $mailable->templateKey,
            ],
            default => $defaults,
        };
    }
}
