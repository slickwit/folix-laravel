<?php

namespace App\Notifications;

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

    public function toMail(object $notifiable): MailMessage
    {
        $dayWord = $this->daysRemaining === 1 ? 'day' : 'days';

        return (new MailMessage)
            ->subject("[{$this->organizationName}] Trial ends in {$this->daysRemaining} {$dayWord}")
            ->greeting("Your trial ends in {$this->daysRemaining} {$dayWord}")
            ->line("Your free trial for **{$this->organizationName}** is scheduled to end on **{$this->expiryDateLabel}**.")
            ->line('All of your workspace records, history, and settings stay completely safe even if the trial expires.')
            ->action('View Workspace Details', route('organization.edit'))
            ->line('Reach out to your Folix administrator whenever you are ready to activate your plan.');
    }
}
