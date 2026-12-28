<?php

namespace App\Notifications;

use App\Services\EmailTemplateService;
use Illuminate\Notifications\Messages\MailMessage;

/**
 * Owner alert sent at 7d, 3d, and 1d milestones before a trial expires.
 */
final class TrialEndingSoonNotification extends WorkspaceNotification
{
    /**
     * @param  list<string>  $channels
     */
    public function __construct(
        string $organizationId,
        private readonly string $organizationName,
        private readonly int $daysRemaining,
        private readonly string $expiryDateKey,
        private readonly string $expiryDateLabel,
        array $channels = ['database', 'mail'],
    ) {
        parent::__construct($organizationId, $channels);
    }

    public function typeKey(): string
    {
        return 'trial_ending_soon';
    }

    public function category(): string
    {
        return self::CATEGORY_ACCOUNT;
    }

    public function severity(): string
    {
        return self::SEVERITY_WARNING;
    }

    public function dedupeKey(): string
    {
        return "trial_ending:{$this->organizationId}:{$this->daysRemaining}d:{$this->expiryDateKey}";
    }

    public function title(): string
    {
        $dayWord = $this->daysRemaining === 1 ? 'day' : 'days';

        return "Free trial ends in {$this->daysRemaining} {$dayWord}";
    }

    public function body(): string
    {
        $dayWord = $this->daysRemaining === 1 ? 'day' : 'days';

        return "Your {$this->organizationName} trial ends in {$this->daysRemaining} {$dayWord} ({$this->expiryDateLabel}). Your workspace data stays completely safe even after the trial ends.";
    }

    public function actionUrl(): string
    {
        return route('organization.edit', absolute: false);
    }

    public function actionLabel(): string
    {
        return 'View Workspace Details';
    }

    protected function emailTemplateKey(): string
    {
        return 'alerts.trial_ending_soon';
    }

    public function toMail(object $notifiable): MailMessage
    {
        $dayWord = $this->daysRemaining === 1 ? 'day' : 'days';

        $templates = app(EmailTemplateService::class);
        $orgLogoUrl = $templates->resolve('alerts.trial_ending_soon')['logo_mode'] === EmailTemplateService::LOGO_MODE_ORGANIZATION
            ? $templates->organizationEmailLogoUrlById($this->organizationId)
            : null;

        return $templates->buildMailMessage(
            key: 'alerts.trial_ending_soon',
            variables: [
                'organization_name' => $this->organizationName,
                'days_remaining' => $this->daysRemaining,
                'day_word' => $dayWord,
                'expiry_date' => $this->expiryDateLabel,
                'app_name' => (string) config('app.name', 'Folix'),
            ],
            actionUrl: route('organization.edit'),
            organizationLogoUrl: $orgLogoUrl,
            organizationName: $this->organizationName,
        );
    }
}
