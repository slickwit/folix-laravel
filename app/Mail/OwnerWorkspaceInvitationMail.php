<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class OwnerWorkspaceInvitationMail extends Mailable
{
    use Queueable, SerializesModels;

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
