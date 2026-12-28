<?php

namespace App\Notifications;

use App\Services\EmailTemplateService;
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

    protected function emailTemplateKey(): string
    {
        return 'system.workspace_test_notification';
    }

    public function toMail(object $notifiable): MailMessage
    {
        $templates = app(EmailTemplateService::class);
        $orgLogoUrl = $templates->resolve('system.workspace_test_notification')['logo_mode'] === EmailTemplateService::LOGO_MODE_ORGANIZATION
            ? $templates->organizationEmailLogoUrlById($this->organizationId)
            : null;

        return $templates->buildMailMessage(
            key: 'system.workspace_test_notification',
            variables: [
                'organization_name' => $this->organizationName,
                'app_name' => (string) config('app.name', 'Folix'),
            ],
            actionUrl: route('settings.notifications.edit'),
            organizationLogoUrl: $orgLogoUrl,
            organizationName: $this->organizationName,
        );
    }
}
