<?php

namespace App\Mail;

use App\Models\CommunicationLog;
use App\Services\CommunicationLogService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;
use Symfony\Component\Mime\Email;

class MissedOnlineBookingAlertMail extends Mailable implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable, SerializesModels;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    /**
     * @param  'expired'|'past_due'  $kind
     * @param  array{
     *     organization_id: string,
     *     organization_name: string,
     *     reference_code: string,
     *     client_name: string,
     *     client_phone: string,
     *     service_name: string,
     *     duration_minutes: int,
     *     when_formatted: string,
     *     dashboard_url: string
     * }  $details
     */
    public function __construct(
        public readonly string $kind,
        public readonly array $details,
    ) {}

    public function envelope(): Envelope
    {
        $label = $this->kind === 'expired'
            ? 'Booking Request Expired'
            : 'Booking Past Scheduled Time';

        return new Envelope(
            subject: "[{$this->details['reference_code']}] {$label}: {$this->details['client_name']} — {$this->details['service_name']}",
            using: [
                function (Email $message): void {
                    CommunicationLogService::applyHeaders($message, [
                        'org_id' => $this->details['organization_id'],
                        'category' => CommunicationLog::CATEGORY_REMINDERS,
                        'template_key' => 'online_booking.missed_alert',
                    ]);
                },
            ],
        );
    }

    public function content(): Content
    {
        return new Content(
            markdown: 'emails.online-booking-missed-alert',
            with: [
                'kind' => $this->kind,
                'details' => $this->details,
            ],
        );
    }
}
