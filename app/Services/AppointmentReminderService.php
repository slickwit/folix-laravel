<?php

namespace App\Services;

use App\Mail\AppointmentReminderMail;
use App\Models\Appointment;
use App\Models\Organization;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\WorkspaceOrganization;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Mail;

final class AppointmentReminderService
{
    public const CHANNEL_EMAIL = 'email';

    public const CHANNEL_SMS = 'sms';

    public const CHANNEL_COPY = 'copy';

    public const KIND_REMINDER = 'reminder';

    public const KIND_NO_SHOW = 'no_show';

    public const KIND_CANCELLED = 'cancelled';

    /**
     * @return array{subject: string, body: string}
     */
    public function buildDefaultMessage(
        Organization $organization,
        Appointment $appointment,
        string $kind = self::KIND_REMINDER,
    ): array {
        $appointment->loadMissing(['assignedUser:id,name', 'client:id,display_name,email,phone']);

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $labels = WorkspaceOrganization::labelsFor($organization);
        $providerLabel = $labels['provider'];
        $startLocal = $appointment->scheduled_start_at->setTimezone($timezone);
        $dateLabel = $startLocal->format('l, M j, Y');
        $timeLabel = $startLocal->format('g:i A');
        $clientName = $appointment->client_name !== ''
            ? $appointment->client_name
            : ($appointment->client !== null ? $appointment->client->display_name : 'there');
        $serviceTitle = $appointment->title;
        $orgName = $organization->name;

        $lines = [
            "Hi {$clientName},",
            '',
        ];

        if ($kind === self::KIND_NO_SHOW) {
            $subject = "We missed you today — {$orgName}";
            $lines[] = "We missed you at {$orgName} today for your {$serviceTitle} scheduled on {$dateLabel} at {$timeLabel}.";
            $lines[] = '';
            $lines[] = "Whenever you're ready, simply reply to this message and we'll be happy to help you rebook at a time that works best for you.";
        } elseif ($kind === self::KIND_CANCELLED) {
            $subject = "Appointment cancelled — {$orgName}";
            $lines[] = "Your {$serviceTitle} at {$orgName} originally scheduled for {$dateLabel} at {$timeLabel} has been cancelled.";
            $lines[] = '';
            $lines[] = "Reply whenever you'd like to reschedule and we'll gladly reserve a new slot for you.";
        } else {
            $subject = "Reminder: {$serviceTitle} at {$orgName} on {$dateLabel}";
            $lines[] = "This is a friendly reminder for your upcoming appointment at {$orgName}.";
            $lines[] = '';
            $lines[] = "Date: {$dateLabel}";
            $lines[] = "Time: {$timeLabel} ({$timezone})";
            $lines[] = "Service: {$serviceTitle}";

            if ($appointment->assignedUser !== null) {
                $lines[] = "{$providerLabel}: {$appointment->assignedUser->name}";
            }

            if (is_string($appointment->notes) && trim($appointment->notes) !== '') {
                $lines[] = 'Notes: '.trim($appointment->notes);
            }

            $lines[] = '';
            $lines[] = 'Please reply if you need to reschedule or have any questions before your visit. We look forward to seeing you!';
        }

        $contactParts = array_filter([
            $organization->resolvedAddress(),
            $organization->resolvedPhone(),
            is_string($organization->contact_email) ? trim($organization->contact_email) : null,
        ], static fn (?string $value): bool => is_string($value) && trim($value) !== '');

        if ($contactParts !== []) {
            $lines[] = '';
            $lines[] = implode(' | ', $contactParts);
        }

        $lines[] = '';
        $lines[] = "— {$orgName}";

        return [
            'subject' => $subject,
            'body' => implode("\n", $lines),
        ];
    }

    public function send(
        Organization $organization,
        Appointment $appointment,
        User $actor,
        string $channel,
        ?string $recipientEmail,
        string $subject,
        string $message,
        string $kind = self::KIND_REMINDER,
    ): void {
        $cleanEmail = is_string($recipientEmail) && trim($recipientEmail) !== ''
            ? trim($recipientEmail)
            : null;

        if ($channel === self::CHANNEL_EMAIL && $cleanEmail !== null) {
            Mail::to($cleanEmail)->queue(new AppointmentReminderMail(
                organizationName: $organization->name,
                subjectLine: trim($subject),
                messageBody: trim($message),
                replyToEmail: is_string($organization->contact_email) && trim($organization->contact_email) !== ''
                    ? trim($organization->contact_email)
                    : null,
                organizationId: $organization->id,
                clientId: $appointment->client_id,
                triggeredByUserId: $actor->id,
                templateKey: $kind === self::KIND_REMINDER ? 'reminders.appointment' : "reminders.appointment_{$kind}",
            ));
        } else {
            app(CommunicationLogService::class)->logChannelMessage(
                organization: $organization,
                channel: $channel,
                category: 'reminders',
                clientId: $appointment->client_id,
                recipientName: $appointment->client_name,
                recipientAddress: $appointment->client_phone ?? ($cleanEmail ?? 'not-provided'),
                subject: trim($subject),
                body: trim($message),
                actor: $actor,
                templateKey: $kind === self::KIND_REMINDER ? 'reminders.appointment' : "reminders.appointment_{$kind}",
                metadata: ['appointment_id' => $appointment->id, 'kind' => $kind],
            );
        }

        $appointment->forceFill([
            'last_reminded_at' => now(),
        ])->save();

        $event = $kind === self::KIND_REMINDER ? 'reminder_sent' : 'rebook_message_sent';
        $channelLabel = match ($channel) {
            self::CHANNEL_EMAIL => 'email',
            self::CHANNEL_SMS => 'SMS',
            default => 'clipboard copy',
        };
        $description = $kind === self::KIND_REMINDER
            ? "Sent appointment reminder for {$appointment->client_name} via {$channelLabel}."
            : "Sent {$kind} rebook message for {$appointment->client_name} via {$channelLabel}.";

        AuditLog::record(
            'appointments',
            $event,
            $description,
            $appointment,
            [
                'channel' => $channel,
                'kind' => $kind,
                'recipient_email' => $channel === self::CHANNEL_EMAIL ? $cleanEmail : null,
            ],
            causer: $actor,
        );
    }

    /**
     * @param  Collection<int, Appointment>  $appointments
     * @return array{queued_count: int, skipped_inactive_count: int, skipped_no_email_count: int}
     */
    public function sendBulk(
        Organization $organization,
        Collection $appointments,
        User $actor,
    ): array {
        $activeStatuses = [
            Appointment::STATUS_SCHEDULED,
            Appointment::STATUS_CHECKED_IN,
            Appointment::STATUS_IN_PROGRESS,
        ];

        $queuedCount = 0;
        $skippedInactiveCount = 0;
        $skippedNoEmailCount = 0;

        foreach ($appointments as $appointment) {
            if (! in_array($appointment->status, $activeStatuses, true)) {
                $skippedInactiveCount++;

                continue;
            }

            $email = $appointment->client !== null && is_string($appointment->client->email)
                ? trim($appointment->client->email)
                : '';

            if ($email === '') {
                $skippedNoEmailCount++;

                continue;
            }

            $template = $this->buildDefaultMessage($organization, $appointment, self::KIND_REMINDER);

            $this->send(
                organization: $organization,
                appointment: $appointment,
                actor: $actor,
                channel: self::CHANNEL_EMAIL,
                recipientEmail: $email,
                subject: $template['subject'],
                message: $template['body'],
                kind: self::KIND_REMINDER,
            );

            $queuedCount++;
        }

        return [
            'queued_count' => $queuedCount,
            'skipped_inactive_count' => $skippedInactiveCount,
            'skipped_no_email_count' => $skippedNoEmailCount,
        ];
    }
}
