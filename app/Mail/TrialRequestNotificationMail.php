<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class TrialRequestNotificationMail extends Mailable implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable, SerializesModels;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    public function __construct(
        public string $applicantName,
        public string $applicantEmail,
        public string $businessName,
        public ?string $source,
        public ?string $plan,
        public string $requestedAtFormatted,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            replyTo: [new Address($this->applicantEmail, $this->applicantName)],
            subject: "New Folix Trial Request — {$this->businessName}",
        );
    }

    public function content(): Content
    {
        return new Content(
            markdown: 'emails.trial-request-notification',
        );
    }
}
