<?php

namespace App\Mail;

use App\Models\CommunicationLog;
use App\Services\CommunicationLogService;
use App\Services\OutreachTemplateRenderer;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Symfony\Component\Mime\Email;

/**
 * Intentionally synchronous: SendOutreachEmailJob is the queued Batchable
 * wrapper so batch progress and failure counts reflect real SMTP outcomes.
 */
class OutreachEmail extends Mailable
{
    public function __construct(
        public readonly string $fromEmail,
        public readonly string $fromName,
        public readonly ?string $replyToEmail,
        public readonly string $renderedSubject,
        public readonly string $plainTextBody,
        public readonly string $safeHtmlBody,
        public readonly ?int $triggeredByUserId = null,
        public readonly bool $isTest = false,
        public readonly ?string $ctaLabel = null,
        public readonly ?string $ctaUrl = null,
    ) {}

    public function envelope(): Envelope
    {
        $replyTo = $this->replyToEmail !== null && trim($this->replyToEmail) !== ''
            ? [new Address(trim($this->replyToEmail), $this->fromName)]
            : [new Address($this->fromEmail, $this->fromName)];

        return new Envelope(
            from: new Address($this->fromEmail, $this->fromName),
            replyTo: $replyTo,
            subject: $this->renderedSubject,
            using: [
                function (Email $message): void {
                    CommunicationLogService::applyHeaders($message, [
                        'category' => CommunicationLog::CATEGORY_GENERAL,
                        'template_key' => $this->isTest ? 'outreach.test' : 'outreach.campaign',
                        'triggered_by' => $this->triggeredByUserId,
                    ]);
                },
            ],
        );
    }

    public function content(): Content
    {
        $cleanedLabel = $this->ctaLabel !== null
            ? trim(str_replace(["\r", "\n", "\0"], ' ', $this->ctaLabel))
            : '';
        $hasValidButton = $cleanedLabel !== ''
            && OutreachTemplateRenderer::isValidHttpUrl($this->ctaUrl);

        return new Content(
            view: 'emails.outreach-html',
            text: 'emails.outreach-text',
            with: [
                'safeHtmlBody' => $this->safeHtmlBody,
                'plainTextBody' => $this->plainTextBody,
                'renderedSubject' => $this->renderedSubject,
                'safeCtaLabel' => $hasValidButton ? $cleanedLabel : null,
                'safeCtaUrl' => $hasValidButton ? trim((string) $this->ctaUrl) : null,
            ],
        );
    }
}
