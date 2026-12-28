<?php

namespace App\Services;

use App\Mail\FollowUpReminderMail;
use App\Models\Organization;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Mail;

final class FollowUpReminderService
{
    public const CHANNEL_EMAIL = 'email';

    public const CHANNEL_SMS = 'sms';

    public const CHANNEL_COPY = 'copy';

    public const BUCKET_OVERDUE = 'overdue';

    public const BUCKET_DUE_TODAY = 'due_today';

    public const BUCKET_UPCOMING = 'upcoming';

    public const BUCKET_COMPLETED = 'completed';

    public function resolveBucket(ServiceRecord $record, string $todayLocal): string
    {
        if ($record->follow_up_completed_at !== null) {
            return self::BUCKET_COMPLETED;
        }

        $followUpDate = $record->next_follow_up_at?->format('Y-m-d') ?? '';

        return match (true) {
            $followUpDate < $todayLocal => self::BUCKET_OVERDUE,
            $followUpDate === $todayLocal => self::BUCKET_DUE_TODAY,
            default => self::BUCKET_UPCOMING,
        };
    }

    /**
     * @return array{subject: string, body: string}
     */
    public function buildDefaultMessage(
        Organization $organization,
        ServiceRecord $record,
        string $bucket,
    ): array {
        $record->loadMissing(['client:id,display_name,email,phone']);

        $labels = WorkspaceOrganization::labelsFor($organization);
        $orgName = $organization->name;
        $clientName = $record->client->display_name !== ''
            ? $record->client->display_name
            : 'there';
        $serviceTitle = $record->title;
        $followUpDateLabel = $record->next_follow_up_at?->format('l, M j, Y') ?? 'soon';
        $recordLabel = strtolower($labels['serviceRecord']);

        $lines = [
            "Hi {$clientName},",
            '',
        ];

        if ($bucket === self::BUCKET_OVERDUE) {
            $subject = "We missed your follow-up — {$orgName}";
            $lines[] = "We missed your follow-up for {$serviceTitle} at {$orgName}, which was scheduled for {$followUpDateLabel}.";
            $lines[] = '';
            $lines[] = "Whenever you're ready, simply reply to this message and we'll be glad to help you schedule a convenient time to come back in.";
        } elseif ($bucket === self::BUCKET_DUE_TODAY) {
            $subject = "Follow-up reminder for today — {$orgName}";
            $lines[] = "Friendly reminder that your follow-up for {$serviceTitle} at {$orgName} is due today ({$followUpDateLabel}).";
            $lines[] = '';
            $lines[] = 'Please reply if you would like to confirm your visit or arrange a different time.';
        } else {
            $subject = "Upcoming follow-up on {$followUpDateLabel} — {$orgName}";
            $lines[] = "Heads-up that your upcoming follow-up for {$serviceTitle} at {$orgName} is scheduled for {$followUpDateLabel}.";
            $lines[] = '';
            $lines[] = 'Please reply if you need to adjust the date or have any questions before your next '.$recordLabel.'.';
        }

        if (is_string($record->follow_up_note) && trim($record->follow_up_note) !== '') {
            $lines[] = '';
            $lines[] = 'Note: '.trim($record->follow_up_note);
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
        ServiceRecord $record,
        User $actor,
        string $channel,
        ?string $recipientEmail,
        string $subject,
        string $message,
        string $bucket,
    ): void {
        $cleanEmail = is_string($recipientEmail) && trim($recipientEmail) !== ''
            ? trim($recipientEmail)
            : null;

        if ($channel === self::CHANNEL_EMAIL && $cleanEmail !== null) {
            Mail::to($cleanEmail)->queue(new FollowUpReminderMail(
                organizationName: $organization->name,
                subjectLine: trim($subject),
                messageBody: trim($message),
                replyToEmail: is_string($organization->contact_email) && trim($organization->contact_email) !== ''
                    ? trim($organization->contact_email)
                    : null,
                organizationId: $organization->id,
                clientId: $record->client_id,
                triggeredByUserId: $actor->id,
                templateKey: "follow_ups.{$bucket}",
            ));
        } else {
            app(CommunicationLogService::class)->logChannelMessage(
                organization: $organization,
                channel: $channel,
                category: 'follow_ups',
                clientId: $record->client_id,
                recipientName: $record->client->display_name,
                recipientAddress: $record->client->phone ?? ($cleanEmail ?? 'not-provided'),
                subject: trim($subject),
                body: trim($message),
                actor: $actor,
                templateKey: "follow_ups.{$bucket}",
                metadata: ['service_record_id' => $record->id, 'bucket' => $bucket],
            );
        }

        $record->markFollowUpReminded();

        $channelLabel = match ($channel) {
            self::CHANNEL_EMAIL => 'email',
            self::CHANNEL_SMS => 'SMS',
            default => 'clipboard copy',
        };

        AuditLog::record(
            'service_records',
            'follow_up_reminder_sent',
            "Sent follow-up reminder for {$record->client->display_name} via {$channelLabel}.",
            $record,
            [
                'channel' => $channel,
                'bucket' => $bucket,
                'recipient_email' => $channel === self::CHANNEL_EMAIL ? $cleanEmail : null,
            ],
            causer: $actor,
        );
    }

    /**
     * @param  Collection<int, ServiceRecord>  $records
     * @return array{queued_count: int, skipped_completed_count: int, skipped_no_email_count: int}
     */
    public function sendBulk(
        Organization $organization,
        Collection $records,
        User $actor,
    ): array {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $todayLocal = CarbonImmutable::now($timezone)->format('Y-m-d');

        $queuedCount = 0;
        $skippedCompletedCount = 0;
        $skippedNoEmailCount = 0;

        foreach ($records as $record) {
            $bucket = $this->resolveBucket($record, $todayLocal);

            if ($bucket === self::BUCKET_COMPLETED || $record->next_follow_up_at === null) {
                $skippedCompletedCount++;

                continue;
            }

            $email = is_string($record->client->email) ? trim($record->client->email) : '';
            if ($email === '') {
                $skippedNoEmailCount++;

                continue;
            }

            $template = $this->buildDefaultMessage($organization, $record, $bucket);

            $this->send(
                organization: $organization,
                record: $record,
                actor: $actor,
                channel: self::CHANNEL_EMAIL,
                recipientEmail: $email,
                subject: $template['subject'],
                message: $template['body'],
                bucket: $bucket,
            );

            $queuedCount++;
        }

        return [
            'queued_count' => $queuedCount,
            'skipped_completed_count' => $skippedCompletedCount,
            'skipped_no_email_count' => $skippedNoEmailCount,
        ];
    }
}
