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

class ManagedTemplateTestMail extends Mailable implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable, SerializesModels;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    public function __construct(
        public string $renderedSubject,
        public string $greeting,
        public string $bodyMarkdown,
        public string $ctaLabel,
        public string $footerMarkdown,
        public ?string $actionUrl = null,
        public ?string $replyToAddress = null,
        public ?string $replyToName = null,
        public ?string $headerLogoUrl = null,
        public ?string $headerLogoAlt = null,
        public ?string $headerBrandName = null,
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

        $subject = str_starts_with($this->renderedSubject, '[TEST] ')
            ? $this->renderedSubject
            : '[TEST] '.$this->renderedSubject;

        return new Envelope(
            replyTo: $replyTo,
            subject: $subject,
            using: [
                static function (Email $message): void {
                    CommunicationLogService::applyHeaders($message, [
                        'category' => 'system',
                        'template_key' => 'system.template_test',
                    ]);
                },
            ],
        );
    }

    public function content(): Content
    {
        return new Content(
            markdown: 'emails.managed-markdown',
            with: [
                'greeting' => $this->greeting,
                'bodyMarkdown' => $this->bodyMarkdown,
                'ctaLabel' => $this->ctaLabel,
                'footerMarkdown' => $this->footerMarkdown,
                'actionUrl' => $this->actionUrl,
                'headerLogoUrl' => $this->headerLogoUrl,
                'headerLogoAlt' => $this->headerLogoAlt,
                'headerBrandName' => $this->headerBrandName,
            ],
        );
    }
}
