<?php

namespace App\Mail;

use App\Models\CommunicationLog;
use App\Services\CommunicationLogService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Attachment;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;
use Symfony\Component\Mime\Email;

class OnlineBookingClientMail extends Mailable implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable, SerializesModels;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    /**
     * @param  'received'|'confirmed'|'rescheduled'|'declined'  $eventType
     * @param  array{
     *     organization_id: string,
     *     organization_name: string,
     *     organization_address: string|null,
     *     organization_phone: string|null,
     *     reply_to_email: string|null,
     *     reference_code: string,
     *     client_name: string,
     *     service_name: string,
     *     duration_minutes: int,
     *     when_formatted: string,
     *     status_label: string,
     *     headline: string,
     *     message: string,
     *     note: string|null,
     *     booking_url: string,
     *     ics_url: string|null
     * }  $details
     */
    public function __construct(
        public readonly string $eventType,
        public readonly array $details,
        public readonly ?string $icsContent = null,
    ) {}

    public function envelope(): Envelope
    {
        $replyTo = $this->details['reply_to_email'] !== null && trim($this->details['reply_to_email']) !== ''
            ? [new Address(trim($this->details['reply_to_email']), $this->details['organization_name'])]
            : [];

        $subjectPrefix = match ($this->eventType) {
            'confirmed' => 'Confirmed',
            'rescheduled' => 'Rescheduled',
            'declined' => 'Update on your booking',
            default => 'Booking request received',
        };

        return new Envelope(
            replyTo: $replyTo,
            subject: "{$subjectPrefix}: {$this->details['service_name']} at {$this->details['organization_name']} ({$this->details['reference_code']})",
            using: [
                function (Email $message): void {
                    CommunicationLogService::applyHeaders($message, [
                        'org_id' => $this->details['organization_id'],
                        'category' => CommunicationLog::CATEGORY_REMINDERS,
                        'template_key' => "online_booking.client_{$this->eventType}",
                    ]);
                },
            ],
        );
    }

    public function content(): Content
    {
        return new Content(
            markdown: 'emails.online-booking-client',
            with: [
                'eventType' => $this->eventType,
                'details' => $this->details,
            ],
        );
    }

    /**
     * @return list<Attachment>
     */
    public function attachments(): array
    {
        if ($this->icsContent === null || $this->icsContent === '') {
            return [];
        }

        if (! in_array($this->eventType, ['confirmed', 'rescheduled'], true)) {
            return [];
        }

        $filename = strtolower($this->details['reference_code']).'.ics';

        return [
            Attachment::fromData(fn (): string => $this->icsContent, $filename)
                ->withMime('text/calendar; charset=UTF-8; method=PUBLISH'),
        ];
    }
}
