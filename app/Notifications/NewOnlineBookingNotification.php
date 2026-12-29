<?php

namespace App\Notifications;

/**
 * Real-time in-app bell alert fired when a client submits an online booking.
 */
final class NewOnlineBookingNotification extends WorkspaceNotification
{
    public function __construct(
        string $organizationId,
        private readonly string $bookingRequestId,
        private readonly string $clientName,
        private readonly string $serviceName,
        private readonly string $whenFormatted,
        private readonly bool $isInstantConfirmed = false,
    ) {
        parent::__construct($organizationId, ['database']);
    }

    public function typeKey(): string
    {
        return 'online_booking_received';
    }

    public function category(): string
    {
        return self::CATEGORY_OPERATIONS;
    }

    public function severity(): string
    {
        return self::SEVERITY_INFO;
    }

    public function dedupeKey(): string
    {
        return "online_booking_received:{$this->organizationId}:{$this->bookingRequestId}";
    }

    public function title(): string
    {
        return $this->isInstantConfirmed
            ? 'New online booking confirmed'
            : 'New online booking request';
    }

    public function body(): string
    {
        return "{$this->clientName} booked {$this->serviceName} for {$this->whenFormatted}.";
    }

    public function actionUrl(): string
    {
        return route('workspace.online-booking.index', absolute: false);
    }

    public function actionLabel(): string
    {
        return 'Review Bookings';
    }
}
