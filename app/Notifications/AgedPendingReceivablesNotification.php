<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;

/**
 * Owner alert sent weekly when pending third-party receivables exceed 14 days.
 */
final class AgedPendingReceivablesNotification extends WorkspaceNotification
{
    /**
     * @param  list<string>  $channels
     */
    public function __construct(
        string $organizationId,
        private readonly string $organizationName,
        private readonly string $isoYearWeek,
        private readonly int $claimCount,
        private readonly string $totalFormatted,
        private readonly string $receivablesLabel = 'Payer Receivables',
        array $channels = ['database', 'mail'],
    ) {
        parent::__construct($organizationId, $channels);
    }

    public function typeKey(): string
    {
        return 'aged_pending_receivables';
    }

    public function category(): string
    {
        return self::CATEGORY_FINANCE;
    }

    public function severity(): string
    {
        return self::SEVERITY_WARNING;
    }

    public function dedupeKey(): string
    {
        return "aged_receivables:{$this->organizationId}:{$this->isoYearWeek}";
    }

    public function title(): string
    {
        $claimWord = $this->claimCount === 1 ? 'claim is' : 'claims are';

        return "{$this->claimCount} pending {$claimWord} over 14 days old";
    }

    public function body(): string
    {
        $claimWord = $this->claimCount === 1 ? 'claim' : 'claims';

        return "{$this->claimCount} pending third-party {$claimWord} totaling {$this->totalFormatted} have been open for more than 14 days.";
    }

    public function actionUrl(): string
    {
        return route('workspace.receivables.index', absolute: false);
    }

    public function actionLabel(): string
    {
        return "Review {$this->receivablesLabel}";
    }

    public function toMail(object $notifiable): MailMessage
    {
        $claimWord = $this->claimCount === 1 ? 'claim' : 'claims';

        return (new MailMessage)
            ->subject("[{$this->organizationName}] {$this->claimCount} Pending {$this->receivablesLabel} Over 14 Days")
            ->greeting("Aged pending {$this->receivablesLabel}")
            ->line("**{$this->organizationName}** has **{$this->claimCount} pending {$claimWord}** totaling **{$this->totalFormatted}** open for more than 14 days.")
            ->line('Review open claims in your workspace to update approval references or confirm payouts.')
            ->action("Review {$this->receivablesLabel}", route('workspace.receivables.index'))
            ->line('You can manage email alerts anytime in Settings → Notifications.');
    }
}
