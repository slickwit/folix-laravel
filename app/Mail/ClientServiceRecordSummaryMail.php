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

class ClientServiceRecordSummaryMail extends Mailable implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable, SerializesModels;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    /**
     * @param  array<string, mixed>  $summary
     */
    public function __construct(
        public array $summary,
        public ?string $replyToEmail = null,
        public ?string $organizationId = null,
        public ?string $clientId = null,
        public ?int $triggeredByUserId = null,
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
            using: [
                function (Email $message): void {
                    CommunicationLogService::applyHeaders($message, [
                        'org_id' => $this->organizationId,
                        'client_id' => $this->clientId,
                        'category' => 'billing',
                        'template_key' => 'billing.visit_summary',
                        'triggered_by' => $this->triggeredByUserId,
                    ]);
                },
            ],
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
