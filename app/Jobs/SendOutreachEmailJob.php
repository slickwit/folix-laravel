<?php

namespace App\Jobs;

use App\Models\OutreachCampaign;
use App\Models\OutreachRecipient;
use App\Models\SuppressedEmail;
use App\Services\OutreachCampaignService;
use App\Services\OutreachMailerService;
use App\Services\OutreachTemplateRenderer;
use Illuminate\Bus\Batchable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Throwable;

class SendOutreachEmailJob implements ShouldQueue
{
    use Batchable;
    use Dispatchable;
    use InteractsWithQueue;
    use Queueable;
    use SerializesModels;

    public int $tries = 2;

    /**
     * @var list<int>
     */
    public array $backoff = [60, 180];

    public int $timeout = 30;

    public function __construct(
        public readonly string $recipientId,
    ) {}

    public function handle(
        OutreachMailerService $mailerService,
        OutreachTemplateRenderer $renderer,
        OutreachCampaignService $campaignService,
    ): void {
        $recipient = OutreachRecipient::query()
            ->with(['campaign.sender'])
            ->find($this->recipientId);

        if ($recipient === null) {
            return;
        }

        $campaign = $recipient->campaign;

        if ($this->batch()?->cancelled() || $campaign->status === OutreachCampaign::STATUS_CANCELLED) {
            if (in_array($recipient->status, [OutreachRecipient::STATUS_PENDING, OutreachRecipient::STATUS_QUEUED], true)) {
                $recipient->forceFill([
                    'status' => OutreachRecipient::STATUS_SKIPPED,
                    'skip_reason' => OutreachRecipient::SKIP_CANCELLED,
                    'error_message' => null,
                ])->save();
                $campaignService->refreshCampaignProgress($campaign);
            }

            return;
        }

        if (in_array($recipient->status, [OutreachRecipient::STATUS_SENT, OutreachRecipient::STATUS_SKIPPED], true)) {
            return;
        }

        // Re-check suppression list right before sending in case someone opted out while queued.
        if (SuppressedEmail::query()->where('email', $recipient->email)->exists()) {
            $recipient->forceFill([
                'status' => OutreachRecipient::STATUS_SKIPPED,
                'skip_reason' => OutreachRecipient::SKIP_SUPPRESSED,
                'error_message' => null,
            ])->save();
            $campaignService->refreshCampaignProgress($campaign);

            return;
        }

        $sender = $campaign->sender;

        if ($campaignService->remainingDailyQuota($sender) <= 0) {
            $recipient->forceFill([
                'status' => OutreachRecipient::STATUS_SKIPPED,
                'skip_reason' => OutreachRecipient::SKIP_DAILY_LIMIT,
                'error_message' => 'Sender daily limit reached (24h window).',
            ])->save();
            $campaignService->refreshCampaignProgress($campaign);

            return;
        }

        if ($campaign->status === OutreachCampaign::STATUS_QUEUED || $campaign->started_at === null) {
            $campaign->forceFill([
                'status' => OutreachCampaign::STATUS_SENDING,
                'started_at' => $campaign->started_at ?? now(),
            ])->save();
        }

        $rendered = $renderer->render(
            $campaign->subject,
            $campaign->body_text,
            [
                'business_name' => $recipient->business_name,
                'city' => $recipient->city,
                'sender_name' => $sender->from_name,
            ],
            $campaign->cta_label,
        );

        $mailerService->send(
            sender: $sender,
            toEmail: $recipient->email,
            toName: $recipient->business_name,
            subject: $rendered['subject'],
            plainText: $rendered['text'],
            safeHtml: $rendered['html'],
            triggeredByUserId: $campaign->created_by,
            isTest: false,
            ctaLabel: $rendered['cta_label'],
            ctaUrl: $rendered['cta_url'],
        );

        $recipient->forceFill([
            'status' => OutreachRecipient::STATUS_SENT,
            'skip_reason' => null,
            'error_message' => null,
            'sent_at' => now(),
        ])->save();

        $campaignService->refreshCampaignProgress($campaign);
    }

    public function failed(?Throwable $exception): void
    {
        $recipient = OutreachRecipient::query()
            ->with(['campaign.sender'])
            ->find($this->recipientId);

        if ($recipient === null) {
            return;
        }

        $mailerService = app(OutreachMailerService::class);
        $campaignService = app(OutreachCampaignService::class);
        $campaign = $recipient->campaign;

        $errorMessage = $exception !== null
            ? $mailerService->sanitizeErrorMessage($exception, $campaign->sender)
            : 'Delivery failed after retries.';

        $recipient->forceFill([
            'status' => OutreachRecipient::STATUS_FAILED,
            'error_message' => $errorMessage,
        ])->save();

        $campaignService->refreshCampaignProgress($campaign);
    }
}
