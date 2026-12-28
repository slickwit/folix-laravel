<?php

namespace App\Mail;

use App\Services\CommunicationLogService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;
use Symfony\Component\Mime\Email;

class ResentCommunicationMail extends Mailable implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable, SerializesModels;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    public function __construct(
        public string $subjectLine,
        public ?string $htmlBody,
        public ?string $textBody,
        public string $resentFromId,
        public ?string $organizationId = null,
        public ?string $clientId = null,
        public string $category = 'general',
        public ?string $templateKey = null,
        public ?int $triggeredByUserId = null,
        public ?string $replyToEmail = null,
        public ?string $recipientName = null,
    ) {}

    public function envelope(): Envelope
    {
        $replyTo = [];
        if (is_string($this->replyToEmail) && trim($this->replyToEmail) !== '') {
            $replyTo[] = new Address(trim($this->replyToEmail));
        }

        return new Envelope(
            subject: $this->subjectLine,
            replyTo: $replyTo,
            using: [
                function (Email $message): void {
                    CommunicationLogService::applyHeaders($message, [
                        'org_id' => $this->organizationId,
                        'client_id' => $this->clientId,
                        'category' => $this->category,
                        'template_key' => $this->templateKey,
                        'triggered_by' => $this->triggeredByUserId,
                        'resent_from' => $this->resentFromId,
                        'sensitive' => false,
                    ]);
                },
            ],
        );
    }

    public function content(): Content
    {
        $hasHtml = is_string($this->htmlBody) && trim($this->htmlBody) !== '';
        $hasText = is_string($this->textBody) && trim($this->textBody) !== '';

        return new Content(
            view: $hasHtml ? 'emails.raw-html' : null,
            text: $hasText ? 'emails.raw-text' : null,
            with: [
                'htmlBody' => $this->htmlBody ?? '',
                'textBody' => $this->textBody ?? '',
            ],
        );
    }
}
