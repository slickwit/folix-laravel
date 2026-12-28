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

class TrialActivationMail extends Mailable implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable, SerializesModels;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    public function __construct(
        public string $name,
        public string $businessName,
        public string $activationUrl,
        public int $expiresInHours,
        public ?string $replyToAddress = null,
        public ?string $replyToName = null,
    ) {}

    public function envelope(): Envelope
    {
        $replyTo = [];

        if (is_string($this->replyToAddress) && trim($this->replyToAddress) !== '') {
            $replyTo[] = new Address(
                trim($this->replyToAddress),
                is_string($this->replyToName) && trim($this->replyToName) !== ''
                    ? trim($this->replyToName)
                    : null,
            );
        }

        $rendered = $this->renderTemplate();

        return new Envelope(
            replyTo: $replyTo,
            subject: $rendered['subject'],
            using: [
                static function (Email $message): void {
                    CommunicationLogService::applyHeaders($message, [
                        'category' => 'onboarding',
                        'template_key' => 'trial.activation',
                        'sensitive' => true,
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
            key: 'trial.activation',
            variables: [
                'name' => $this->name,
                'business_name' => $this->businessName,
                'expires_hours' => $this->expiresInHours,
                'app_name' => (string) config('app.name', 'Folix'),
            ],
            actionUrl: $this->activationUrl,
        );
    }
}
