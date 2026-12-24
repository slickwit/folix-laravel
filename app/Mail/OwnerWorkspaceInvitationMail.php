<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class OwnerWorkspaceInvitationMail extends Mailable implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable, SerializesModels;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    public function __construct(
        public string $organizationName,
        public string $ownerName,
        public string $ownerEmail,
        public string $temporaryPassword,
        public string $loginUrl,
        public int $trialDurationDays,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "Your {$this->organizationName} workspace on Folix is ready",
        );
    }

    public function content(): Content
    {
        return new Content(
            markdown: 'emails.owner-workspace-invitation',
        );
    }
}
