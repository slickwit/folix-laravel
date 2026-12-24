<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;

/**
 * Owner alert sent when the previous calendar month's financial report is ready.
 */
final class MonthlyReportReadyNotification extends WorkspaceNotification
{
    /**
     * @param  list<string>  $channels
     */
    public function __construct(
        string $organizationId,
        private readonly string $organizationName,
        private readonly string $monthKey,
        private readonly string $monthLabel,
        private readonly string $dateFrom,
        private readonly string $dateTo,
        private readonly string $confirmedTotalFormatted,
        private readonly int $visitCount,
        array $channels = ['database', 'mail'],
    ) {
        parent::__construct($organizationId, $channels);
    }

    public function typeKey(): string
    {
        return 'monthly_report_ready';
    }

    public function category(): string
    {
        return self::CATEGORY_FINANCE;
    }

    public function severity(): string
    {
        return self::SEVERITY_INFO;
    }

    public function dedupeKey(): string
    {
        return "monthly_report:{$this->organizationId}:{$this->monthKey}";
    }

    public function title(): string
    {
        return "{$this->monthLabel} monthly report is ready";
    }

    public function body(): string
    {
        $visitWord = $this->visitCount === 1 ? 'visit' : 'visits';

        return "Your {$this->monthLabel} monthly report is ready to review and print/save as PDF. Confirmed collections: {$this->confirmedTotalFormatted} ({$this->visitCount} {$visitWord}).";
    }

    public function actionUrl(): string
    {
        return route('workspace.reports.index', [
            'preset' => 'custom',
            'date_from' => $this->dateFrom,
            'date_to' => $this->dateTo,
        ], absolute: false);
    }

    public function actionLabel(): string
    {
        return 'Open Monthly Report';
    }

    public function toMail(object $notifiable): MailMessage
    {
        $visitWord = $this->visitCount === 1 ? 'visit' : 'visits';
        $url = route('workspace.reports.index', [
            'preset' => 'custom',
            'date_from' => $this->dateFrom,
            'date_to' => $this->dateTo,
        ]);

        return (new MailMessage)
            ->subject("[{$this->organizationName}] {$this->monthLabel} Monthly Report Ready")
            ->greeting("Your {$this->monthLabel} report is ready")
            ->line("The monthly summary for **{$this->organizationName}** ({$this->dateFrom} to {$this->dateTo}) is ready to review, print, or save as PDF.")
            ->line("• **Confirmed collections:** {$this->confirmedTotalFormatted}")
            ->line("• **Logged visits:** {$this->visitCount} {$visitWord}")
            ->action('Open Monthly Report', $url)
            ->line('You can adjust your alert preferences anytime in Settings → Notifications.');
    }
}
