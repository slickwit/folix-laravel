<?php

namespace App\Mail;

use App\Services\CommunicationLogService;
use App\Services\EmailTemplateService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;
use Symfony\Component\Mime\Email;

class TrialActivatedNotificationMail extends Mailable implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable, SerializesModels;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    public function __construct(
        public string $ownerName,
        public string $ownerEmail,
        public string $businessName,
        public ?string $source,
        public ?string $plan,
        public string $activatedAtFormatted,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            replyTo: [new Address($this->ownerEmail, $this->ownerName)],
            subject: $this->renderTemplate()['subject'],
            using: [
                static function (Email $message): void {
                    CommunicationLogService::applyHeaders($message, [
                        'category' => 'onboarding',
                        'template_key' => 'trial.activated_notification',
                    ]);
                },
            ],
        );
    }

    public function content(): Content
    {
        return new Content(
            markdown: 'emails.managed-markdown',
            with: $this->renderTemplate()['view_data'],
        );
    }

    /**
     * @return array{subject: string, greeting: string, body_markdown: string, cta_label: string, footer_markdown: string, action_url: string|null, view_data: array{greeting: string, bodyMarkdown: string, ctaLabel: string, footerMarkdown: string, actionUrl: string|null}}
     */
    private function renderTemplate(): array
    {
        return app(EmailTemplateService::class)->render(
            key: 'trial.activated_notification',
            variables: [
                'owner_name' => $this->ownerName,
                'owner_email' => $this->ownerEmail,
                'business_name' => $this->businessName,
                'plan' => $this->plan !== null && trim($this->plan) !== '' ? trim($this->plan) : 'Not specified',
                'source' => $this->source !== null && trim($this->source) !== '' ? trim($this->source) : 'Direct',
                'activated_at' => $this->activatedAtFormatted,
                'app_name' => (string) config('app.name', 'Folix'),
            ],
        );
    }
}
