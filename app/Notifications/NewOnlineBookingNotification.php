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
        private readonly string $referenceCode = '',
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
        $prefix = $this->referenceCode !== '' ? "[{$this->referenceCode}] " : '';

        return "{$prefix}{$this->clientName} booked {$this->serviceName} for {$this->whenFormatted}.";
    }

    public function actionUrl(): string
    {
        if ($this->referenceCode !== '') {
            return route('workspace.online-booking.index', [
                'status' => 'all',
                'search' => $this->referenceCode,
            ], absolute: false);
        }

        return route('workspace.online-booking.index', [
            'status' => $this->isInstantConfirmed ? 'confirmed' : 'pending',
        ], absolute: false);
    }

    public function actionLabel(): string
    {
        return $this->referenceCode !== '' ? "Open {$this->referenceCode}" : 'Review Bookings';
    }
}
