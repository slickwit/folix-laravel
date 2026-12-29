<?php

namespace App\Notifications;

/**
 * In-app bell notification sent to workspace staff/owners when an online
 * booking request expires unanswered or a confirmed booking passes its window.
 */
final class MissedOnlineBookingNotification extends WorkspaceNotification
{
    /**
     * @param  'expired'|'past_due'  $kind
     */
    public function __construct(
        string $organizationId,
        private readonly string $bookingRequestId,
        private readonly string $clientName,
        private readonly string $serviceName,
        private readonly string $whenFormatted,
        private readonly string $kind,
        private readonly string $referenceCode = '',
    ) {
        parent::__construct($organizationId, ['database']);
    }

    public function typeKey(): string
    {
        return 'online_booking_missed';
    }

    public function category(): string
    {
        return self::CATEGORY_OPERATIONS;
    }

    public function severity(): string
    {
        return self::SEVERITY_WARNING;
    }

    public function dedupeKey(): string
    {
        return "online_booking_missed:{$this->organizationId}:{$this->bookingRequestId}";
    }

    public function title(): string
    {
        return $this->kind === 'expired'
            ? 'Booking request expired'
            : 'Booking past scheduled time';
    }

    public function body(): string
    {
        $prefix = $this->referenceCode !== '' ? "[{$this->referenceCode}] " : '';

        if ($this->kind === 'expired') {
            return "{$prefix}{$this->clientName}'s {$this->serviceName} request ({$this->whenFormatted}) expired without confirmation. Reschedule or send a rebook reply.";
        }

        return "{$prefix}{$this->clientName}'s {$this->serviceName} booking ({$this->whenFormatted}) is past its scheduled time. Mark Completed, No-Show, or Reschedule.";
    }

    public function actionUrl(): string
    {
        if ($this->referenceCode !== '') {
            return route('workspace.online-booking.index', [
                'status' => 'all',
                'search' => $this->referenceCode,
            ], absolute: false);
        }

        $status = $this->kind === 'expired' ? 'expired' : 'past_due';

        return route('workspace.online-booking.index', ['status' => $status], absolute: false);
    }

    public function actionLabel(): string
    {
        if ($this->referenceCode !== '') {
            return "Open {$this->referenceCode}";
        }

        return $this->kind === 'expired' ? 'Review Expired' : 'Review Past Due';
    }
}
