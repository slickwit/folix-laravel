<?php

namespace App\Services;

use App\Jobs\SendOutreachEmailJob;
use App\Models\OutreachCampaign;
use App\Models\OutreachRecipient;
use App\Models\OutreachSender;
use App\Models\OutreachTemplate;
use App\Models\SuppressedEmail;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class OutreachCampaignService
{
    public const MIN_DELAY_SECONDS = 5;

    public const MAX_DELAY_SECONDS = 600;

    public function __construct(
        private readonly OutreachRecipientParser $parser,
    ) {}

    /**
     * @return array<string, int>
     */
    public function sentCountsLast24Hours(): array
    {
        $rows = OutreachRecipient::query()
            ->join('outreach_campaigns', 'outreach_campaigns.id', '=', 'outreach_recipients.campaign_id')
            ->where('outreach_recipients.status', OutreachRecipient::STATUS_SENT)
            ->where('outreach_recipients.sent_at', '>=', CarbonImmutable::now()->subHours(24))
            ->select('outreach_campaigns.sender_id', DB::raw('COUNT(*) as sent_total'))
            ->groupBy('outreach_campaigns.sender_id')
            ->get();

        $counts = [];
        foreach ($rows as $row) {
            $counts[(string) $row->getAttribute('sender_id')] = (int) $row->getAttribute('sent_total');
        }

        return $counts;
    }

    public function sentInLast24Hours(OutreachSender $sender): int
    {
        return OutreachRecipient::query()
            ->where('status', OutreachRecipient::STATUS_SENT)
            ->where('sent_at', '>=', CarbonImmutable::now()->subHours(24))
            ->whereHas('campaign', static function ($query) use ($sender): void {
                $query->where('sender_id', $sender->id);
            })
            ->count();
    }

    public function remainingDailyQuota(OutreachSender $sender): int
    {
        return max(0, $sender->daily_limit - $this->sentInLast24Hours($sender));
    }

    /**
     * @param  array{
     *     name: string,
     *     sender_id: string,
     *     template_id?: string|null,
     *     subject: string,
     *     body_text: string,
     *     cta_label?: string|null,
     *     delay_seconds: int,
     *     recipients: list<array{email: string, business_name?: string|null, city?: string|null}>,
     *     skip_previously_contacted?: bool
     * }  $payload
     */
    public function createAndDispatch(User $actor, array $payload): OutreachCampaign
    {
        $sender = OutreachSender::query()->find($payload['sender_id']);
        if ($sender === null || ! $sender->is_active) {
            throw ValidationException::withMessages([
                'sender_id' => 'Please select an active sender profile.',
            ]);
        }

        $delaySeconds = max(self::MIN_DELAY_SECONDS, min(self::MAX_DELAY_SECONDS, $payload['delay_seconds']));
        $skipPreviouslyContacted = $payload['skip_previously_contacted'] ?? true;

        $lines = [];
        foreach ($payload['recipients'] as $recipient) {
            $email = Str::lower(trim($recipient['email']));
            $businessName = trim((string) ($recipient['business_name'] ?? ''));
            $city = trim((string) ($recipient['city'] ?? ''));
            $lines[] = implode(', ', array_filter([$email, $businessName, $city], static fn (string $v): bool => $v !== ''));
        }

        $parsed = $this->parser->parseRawText(implode("\n", $lines), $skipPreviouslyContacted);
        $validRows = $parsed['valid'];
        $suppressedRows = $parsed['suppressed'];
        $alreadyContactedRows = $parsed['already_contacted'];

        if ($validRows === []) {
            throw ValidationException::withMessages([
                'recipients' => 'No deliverable recipients remain after filtering duplicates, suppressed, and already-contacted emails.',
            ]);
        }

        $templateId = isset($payload['template_id']) && trim($payload['template_id']) !== ''
            ? $payload['template_id']
            : null;
        if ($templateId !== null && ! OutreachTemplate::query()->whereKey($templateId)->exists()) {
            $templateId = null;
        }

        /** @var array{campaign: OutreachCampaign, queued_ids: list<string>} $created */
        $created = DB::transaction(function () use ($actor, $sender, $templateId, $payload, $delaySeconds, $validRows, $suppressedRows, $alreadyContactedRows): array {
            $totalCount = count($validRows) + count($suppressedRows) + count($alreadyContactedRows);
            $skippedCount = count($suppressedRows) + count($alreadyContactedRows);

            $ctaLabel = $this->normalizeCtaLabel($payload['cta_label'] ?? null);

            $campaign = OutreachCampaign::query()->create([
                'sender_id' => $sender->id,
                'template_id' => $templateId,
                'name' => Str::limit(trim($payload['name']), 160, ''),
                'subject' => Str::limit(trim(str_replace(["\r", "\n"], ' ', $payload['subject'])), 200, ''),
                'body_text' => trim(str_replace(["\r\n", "\r"], "\n", $payload['body_text'])),
                'cta_label' => $ctaLabel,
                'delay_seconds' => $delaySeconds,
                'status' => OutreachCampaign::STATUS_QUEUED,
                'total_count' => $totalCount,
                'sent_count' => 0,
                'failed_count' => 0,
                'skipped_count' => $skippedCount,
                'created_by' => $actor->id,
            ]);

            $queuedIds = [];

            foreach ($validRows as $row) {
                $recipient = OutreachRecipient::query()->create([
                    'campaign_id' => $campaign->id,
                    'email' => $row['email'],
                    'business_name' => $row['business_name'],
                    'city' => $row['city'],
                    'status' => OutreachRecipient::STATUS_QUEUED,
                ]);
                $queuedIds[] = $recipient->id;
            }

            foreach ($suppressedRows as $row) {
                OutreachRecipient::query()->create([
                    'campaign_id' => $campaign->id,
                    'email' => $row['email'],
                    'business_name' => $row['business_name'],
                    'city' => $row['city'],
                    'status' => OutreachRecipient::STATUS_SKIPPED,
                    'skip_reason' => OutreachRecipient::SKIP_SUPPRESSED,
                ]);
            }

            foreach ($alreadyContactedRows as $row) {
                OutreachRecipient::query()->create([
                    'campaign_id' => $campaign->id,
                    'email' => $row['email'],
                    'business_name' => $row['business_name'],
                    'city' => $row['city'],
                    'status' => OutreachRecipient::STATUS_SKIPPED,
                    'skip_reason' => OutreachRecipient::SKIP_ALREADY_CONTACTED,
                ]);
            }

            return [
                'campaign' => $campaign,
                'queued_ids' => $queuedIds,
            ];
        });

        $campaign = $created['campaign'];
        $queuedIds = $created['queued_ids'];

        $baseTime = CarbonImmutable::now();
        $jobs = [];
        foreach ($queuedIds as $index => $recipientId) {
            $job = new SendOutreachEmailJob($recipientId);
            if ($index > 0) {
                $job->delay($baseTime->addSeconds($index * $delaySeconds));
            }
            $jobs[] = $job;
        }

        // Dispatched onto the default queue so current Lightsail Supervisor workers pick them up immediately.
        $batch = Bus::batch($jobs)
            ->allowFailures()
            ->name("Outreach: {$campaign->name}")
            ->dispatch();

        $campaign->forceFill([
            'batch_id' => $batch->id,
        ])->save();

        return $campaign->load(['sender', 'template', 'creator']);
    }

    public function refreshCampaignProgress(OutreachCampaign $campaign): OutreachCampaign
    {
        $rows = OutreachRecipient::query()
            ->where('campaign_id', $campaign->id)
            ->select('status', DB::raw('COUNT(*) as total'))
            ->groupBy('status')
            ->get();

        $counts = [
            OutreachRecipient::STATUS_PENDING => 0,
            OutreachRecipient::STATUS_QUEUED => 0,
            OutreachRecipient::STATUS_SENT => 0,
            OutreachRecipient::STATUS_FAILED => 0,
            OutreachRecipient::STATUS_SKIPPED => 0,
        ];

        foreach ($rows as $row) {
            $status = (string) $row->getAttribute('status');
            if (array_key_exists($status, $counts)) {
                $counts[$status] = (int) $row->getAttribute('total');
            }
        }

        $total = array_sum($counts);
        $sent = $counts[OutreachRecipient::STATUS_SENT];
        $failed = $counts[OutreachRecipient::STATUS_FAILED];
        $skipped = $counts[OutreachRecipient::STATUS_SKIPPED];
        $remaining = $counts[OutreachRecipient::STATUS_PENDING] + $counts[OutreachRecipient::STATUS_QUEUED];

        $updates = [
            'total_count' => $total,
            'sent_count' => $sent,
            'failed_count' => $failed,
            'skipped_count' => $skipped,
        ];

        if ($remaining === 0 && $campaign->status !== OutreachCampaign::STATUS_CANCELLED) {
            $updates['status'] = ($sent === 0 && $failed > 0)
                ? OutreachCampaign::STATUS_FAILED
                : OutreachCampaign::STATUS_COMPLETED;
            $updates['completed_at'] = $campaign->completed_at ?? CarbonImmutable::now();
        }

        $campaign->forceFill($updates)->save();

        return $campaign;
    }

    public function cancel(OutreachCampaign $campaign): OutreachCampaign
    {
        if (in_array($campaign->status, OutreachCampaign::TERMINAL_STATUSES, true)) {
            return $campaign;
        }

        if ($campaign->batch_id !== null && $campaign->batch_id !== '') {
            $batch = Bus::findBatch($campaign->batch_id);
            $batch?->cancel();
        }

        OutreachRecipient::query()
            ->where('campaign_id', $campaign->id)
            ->whereIn('status', [OutreachRecipient::STATUS_PENDING, OutreachRecipient::STATUS_QUEUED])
            ->update([
                'status' => OutreachRecipient::STATUS_SKIPPED,
                'skip_reason' => OutreachRecipient::SKIP_CANCELLED,
                'updated_at' => CarbonImmutable::now(),
            ]);

        $campaign->forceFill([
            'status' => OutreachCampaign::STATUS_CANCELLED,
            'completed_at' => CarbonImmutable::now(),
        ])->save();

        return $this->refreshCampaignProgress($campaign);
    }

    public function retryFailed(OutreachCampaign $campaign): OutreachCampaign
    {
        $failedRecipients = OutreachRecipient::query()
            ->where('campaign_id', $campaign->id)
            ->where('status', OutreachRecipient::STATUS_FAILED)
            ->orderBy('created_at')
            ->get();

        if ($failedRecipients->isEmpty()) {
            throw ValidationException::withMessages([
                'campaign' => 'There are no failed recipients to retry in this campaign.',
            ]);
        }

        $ids = $failedRecipients->pluck('id')->all();

        OutreachRecipient::query()
            ->whereIn('id', $ids)
            ->update([
                'status' => OutreachRecipient::STATUS_QUEUED,
                'error_message' => null,
                'skip_reason' => null,
                'updated_at' => CarbonImmutable::now(),
            ]);

        $baseTime = CarbonImmutable::now();
        $jobs = [];
        foreach (array_values($ids) as $index => $recipientId) {
            $job = new SendOutreachEmailJob($recipientId);
            if ($index > 0) {
                $job->delay($baseTime->addSeconds($index * $campaign->delay_seconds));
            }
            $jobs[] = $job;
        }

        $batch = Bus::batch($jobs)
            ->allowFailures()
            ->name("Outreach Retry: {$campaign->name}")
            ->dispatch();

        $campaign->forceFill([
            'batch_id' => $batch->id,
            'status' => OutreachCampaign::STATUS_QUEUED,
            'completed_at' => null,
        ])->save();

        return $this->refreshCampaignProgress($campaign);
    }

    /**
     * @return array<string, mixed>
     */
    public function progressPayload(OutreachCampaign $campaign): array
    {
        $campaign->loadMissing(['sender', 'template', 'creator']);
        $this->refreshCampaignProgress($campaign);

        $recipients = OutreachRecipient::query()
            ->where('campaign_id', $campaign->id)
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();

        $suppressedEmails = SuppressedEmail::query()
            ->whereIn('email', $recipients->pluck('email')->all())
            ->pluck('email')
            ->map(static fn (string $email): string => Str::lower(trim($email)))
            ->all();
        $suppressedMap = array_fill_keys($suppressedEmails, true);

        $pendingCount = max(
            0,
            $campaign->total_count - $campaign->sent_count - $campaign->failed_count - $campaign->skipped_count,
        );
        $processedCount = $campaign->sent_count + $campaign->failed_count + $campaign->skipped_count;
        $percent = $campaign->total_count > 0
            ? (int) round(($processedCount / $campaign->total_count) * 100)
            : 100;
        $etaSeconds = in_array($campaign->status, OutreachCampaign::TERMINAL_STATUSES, true)
            ? 0
            : max(0, $pendingCount * $campaign->delay_seconds);

        $batchInfo = null;
        if ($campaign->batch_id !== null && $campaign->batch_id !== '') {
            $batch = Bus::findBatch($campaign->batch_id);
            if ($batch !== null) {
                $batchInfo = [
                    'id' => $batch->id,
                    'total_jobs' => $batch->totalJobs,
                    'pending_jobs' => $batch->pendingJobs,
                    'failed_jobs' => $batch->failedJobs,
                    'cancelled' => $batch->cancelled(),
                    'finished' => $batch->finished(),
                ];
            }
        }

        return [
            'campaign' => [
                'id' => $campaign->id,
                'name' => $campaign->name,
                'subject' => $campaign->subject,
                'body_text' => $campaign->body_text,
                'cta_label' => $campaign->cta_label,
                'delay_seconds' => $campaign->delay_seconds,
                'status' => $campaign->status,
                'total_count' => $campaign->total_count,
                'sent_count' => $campaign->sent_count,
                'failed_count' => $campaign->failed_count,
                'skipped_count' => $campaign->skipped_count,
                'pending_count' => $pendingCount,
                'processed_count' => $processedCount,
                'percent' => min(100, max(0, $percent)),
                'eta_seconds' => $etaSeconds,
                'batch_id' => $campaign->batch_id,
                'started_at' => $campaign->started_at?->toIso8601String(),
                'completed_at' => $campaign->completed_at?->toIso8601String(),
                'created_at' => $campaign->created_at?->toIso8601String(),
                'sender' => $this->serializeSender(
                    $campaign->sender,
                    $this->sentInLast24Hours($campaign->sender),
                ),
            ],
            'batch' => $batchInfo,
            'recipients' => $recipients->map(static fn (OutreachRecipient $recipient): array => [
                'id' => $recipient->id,
                'email' => $recipient->email,
                'business_name' => $recipient->business_name,
                'city' => $recipient->city,
                'status' => $recipient->status,
                'skip_reason' => $recipient->skip_reason,
                'error_message' => $recipient->error_message,
                'sent_at' => $recipient->sent_at?->toIso8601String(),
                'is_suppressed' => isset($suppressedMap[$recipient->email]),
            ])->values()->all(),
        ];
    }

    /**
     * Explicitly whitelist sender fields — never expose smtp_password.
     *
     * @return array<string, mixed>
     */
    public function serializeSender(OutreachSender $sender, int $sentLast24h): array
    {
        return [
            'id' => $sender->id,
            'label' => $sender->label,
            'from_name' => $sender->from_name,
            'from_email' => $sender->from_email,
            'reply_to_email' => $sender->reply_to_email,
            'mailer_mode' => $sender->mailer_mode,
            'smtp_host' => $sender->smtp_host,
            'smtp_port' => $sender->smtp_port,
            'smtp_encryption' => $sender->smtp_encryption,
            'smtp_username' => $sender->smtp_username,
            'has_smtp_password' => $sender->hasSmtpPassword(),
            'daily_limit' => $sender->daily_limit,
            'sent_last_24h' => $sentLast24h,
            'remaining_today' => max(0, $sender->daily_limit - $sentLast24h),
            'is_default' => $sender->is_default,
            'is_active' => $sender->is_active,
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function saveSender(array $data, ?OutreachSender $existing = null): OutreachSender
    {
        return DB::transaction(static function () use ($data, $existing): OutreachSender {
            $isDefault = (bool) ($data['is_default'] ?? false);
            if ($isDefault) {
                $query = OutreachSender::query();
                if ($existing !== null) {
                    $query->whereKeyNot($existing->id);
                }
                $query->update(['is_default' => false]);
            }

            $mailerMode = (string) ($data['mailer_mode'] ?? OutreachSender::MAILER_DEFAULT_SMTP);

            $attributes = [
                'label' => trim((string) $data['label']),
                'from_name' => trim((string) $data['from_name']),
                'from_email' => Str::lower(trim((string) $data['from_email'])),
                'reply_to_email' => isset($data['reply_to_email']) && trim((string) $data['reply_to_email']) !== ''
                    ? Str::lower(trim((string) $data['reply_to_email']))
                    : null,
                'mailer_mode' => $mailerMode,
                'daily_limit' => max(1, min(1000, (int) ($data['daily_limit'] ?? 30))),
                'is_default' => $isDefault,
                'is_active' => (bool) ($data['is_active'] ?? true),
            ];

            if ($mailerMode === OutreachSender::MAILER_CUSTOM_SMTP) {
                $attributes['smtp_host'] = trim((string) ($data['smtp_host'] ?? ''));
                $attributes['smtp_port'] = isset($data['smtp_port']) ? (int) $data['smtp_port'] : null;
                $attributes['smtp_encryption'] = isset($data['smtp_encryption']) && in_array($data['smtp_encryption'], OutreachSender::ENCRYPTIONS, true)
                    ? $data['smtp_encryption']
                    : null;
                $attributes['smtp_username'] = trim((string) ($data['smtp_username'] ?? ''));

                $incomingPassword = $data['smtp_password'] ?? null;
                if (is_string($incomingPassword) && $incomingPassword !== '') {
                    $attributes['smtp_password'] = $incomingPassword;
                } elseif ($existing === null) {
                    throw ValidationException::withMessages([
                        'smtp_password' => 'SMTP password is required for custom SMTP senders.',
                    ]);
                }
            } else {
                $attributes['smtp_host'] = null;
                $attributes['smtp_port'] = null;
                $attributes['smtp_encryption'] = null;
                $attributes['smtp_username'] = null;
                $attributes['smtp_password'] = null;
            }

            if ($existing !== null) {
                $existing->fill($attributes)->save();

                return $existing;
            }

            return OutreachSender::query()->create($attributes);
        });
    }

    public function deleteSender(OutreachSender $sender): void
    {
        if ($sender->campaigns()->exists()) {
            throw ValidationException::withMessages([
                'sender' => 'This sender has existing campaigns and cannot be deleted. Deactivate it instead.',
            ]);
        }

        $sender->delete();
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function saveTemplate(array $data, ?OutreachTemplate $existing = null): OutreachTemplate
    {
        $attributes = [
            'name' => trim((string) $data['name']),
            'category' => (string) ($data['category'] ?? OutreachTemplate::CATEGORY_CUSTOM),
            'subject' => Str::limit(trim(str_replace(["\r", "\n"], ' ', (string) $data['subject'])), 200, ''),
            'body_text' => trim(str_replace(["\r\n", "\r"], "\n", (string) $data['body_text'])),
            'cta_label' => $this->normalizeCtaLabel(is_string($data['cta_label'] ?? null) ? $data['cta_label'] : null),
            'is_default' => (bool) ($data['is_default'] ?? false),
        ];

        if ($existing !== null) {
            $existing->fill($attributes)->save();

            return $existing;
        }

        return OutreachTemplate::query()->create($attributes);
    }

    private function normalizeCtaLabel(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $cleaned = trim((string) preg_replace('/\s+/', ' ', str_replace(["\r", "\n", "\0"], ' ', $value)));

        return $cleaned !== '' ? Str::limit($cleaned, 80, '') : null;
    }

    /**
     * @param  array{email: string, reason?: string|null, notes?: string|null}  $data
     */
    public function addSuppression(array $data): SuppressedEmail
    {
        $email = Str::lower(trim($data['email']));

        return SuppressedEmail::query()->updateOrCreate(
            ['email' => $email],
            [
                'reason' => isset($data['reason']) && in_array($data['reason'], SuppressedEmail::REASONS, true)
                    ? $data['reason']
                    : SuppressedEmail::REASON_MANUAL,
                'notes' => isset($data['notes']) && trim($data['notes']) !== ''
                    ? Str::limit(trim($data['notes']), 500, '')
                    : null,
            ],
        );
    }
}
