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

        return new Envelope(
            replyTo: $replyTo,
            subject: "Activate your Folix workspace — {$this->businessName}",
        );
    }

    public function content(): Content
    {
        return new Content(
            markdown: 'emails.trial-activation',
        );
    }
}
