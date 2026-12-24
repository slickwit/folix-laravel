<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;

/**
 * Sample notification for verifying in-app bell and email delivery.
 */
final class WorkspaceTestNotification extends WorkspaceNotification
{
    /**
     * @param  list<string>  $channels
     */
    public function __construct(
        string $organizationId,
        private readonly string $organizationName,
        array $channels = ['database', 'mail'],
    ) {
        parent::__construct($organizationId, $channels);
    }

    public function typeKey(): string
    {
        return 'test_notification';
    }

    public function category(): string
    {
        return self::CATEGORY_SYSTEM;
    }

    public function severity(): string
    {
        return self::SEVERITY_SUCCESS;
    }

    public function title(): string
    {
        return 'Test notification delivered';
    }

    public function body(): string
    {
        return "Notifications are working for {$this->organizationName}.";
    }

    public function actionUrl(): string
    {
        return route('settings.notifications.edit', absolute: false);
    }

    public function actionLabel(): string
    {
        return 'Open preferences';
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject("[{$this->organizationName}] Test Notification")
            ->greeting('Notifications are working!')
            ->line("This is a test notification from **{$this->organizationName}** on Folix.")
            ->line('Both your in-app notification bell and email delivery are configured correctly.')
            ->action('Manage Notification Preferences', route('settings.notifications.edit'))
            ->line('You can adjust which alerts you receive at any time in Settings → Notifications.');
    }
}
