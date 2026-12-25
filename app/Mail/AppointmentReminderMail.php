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

class AppointmentReminderMail extends Mailable implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable, SerializesModels;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    public function __construct(
        public string $organizationName,
        public string $subjectLine,
        public string $messageBody,
        public ?string $replyToEmail = null,
    ) {}

    public function envelope(): Envelope
    {
        $replyTo = [];
        if (is_string($this->replyToEmail) && trim($this->replyToEmail) !== '') {
            $replyTo[] = new Address(trim($this->replyToEmail), $this->organizationName);
        }

        return new Envelope(
            subject: $this->subjectLine,
            replyTo: $replyTo,
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.appointment-reminder',
            text: 'emails.appointment-reminder-text',
            with: [
                'organizationName' => $this->organizationName,
                'subjectLine' => $this->subjectLine,
                'messageBody' => $this->messageBody,
            ],
        );
    }
}
