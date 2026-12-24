<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class ClientServiceRecordSummaryMail extends Mailable
{
    use Queueable, SerializesModels;

    /**
     * @param  array<string, mixed>  $summary
     */
    public function __construct(
        public array $summary,
        public ?string $replyToEmail = null,
    ) {}

    public function envelope(): Envelope
    {
        $orgName = (string) ($this->summary['organization']['name'] ?? 'Folix');
        $serviceTitle = (string) ($this->summary['service']['title'] ?? 'Visit Summary');

        $replyTo = [];
        if (is_string($this->replyToEmail) && trim($this->replyToEmail) !== '') {
            $replyTo[] = new Address(trim($this->replyToEmail), $orgName);
        }

        return new Envelope(
            subject: "{$orgName} — {$serviceTitle}",
            replyTo: $replyTo,
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.service-record-summary',
            text: 'emails.service-record-summary-text',
            with: [
                'summary' => $this->summary,
            ],
        );
    }
}
