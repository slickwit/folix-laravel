<?php

namespace App\Notifications;

use App\Services\EmailTemplateService;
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

    protected function emailTemplateKey(): string
    {
        return 'alerts.monthly_report_ready';
    }

    public function toMail(object $notifiable): MailMessage
    {
        $visitWord = $this->visitCount === 1 ? 'visit' : 'visits';
        $url = route('workspace.reports.index', [
            'preset' => 'custom',
            'date_from' => $this->dateFrom,
            'date_to' => $this->dateTo,
        ]);

        $templates = app(EmailTemplateService::class);
        $orgLogoUrl = $templates->resolve('alerts.monthly_report_ready')['logo_mode'] === EmailTemplateService::LOGO_MODE_ORGANIZATION
            ? $templates->organizationEmailLogoUrlById($this->organizationId)
            : null;

        return $templates->buildMailMessage(
            key: 'alerts.monthly_report_ready',
            variables: [
                'organization_name' => $this->organizationName,
                'month_label' => $this->monthLabel,
                'date_from' => $this->dateFrom,
                'date_to' => $this->dateTo,
                'confirmed_total' => $this->confirmedTotalFormatted,
                'visit_count' => $this->visitCount,
                'visit_word' => $visitWord,
                'app_name' => (string) config('app.name', 'Folix'),
            ],
            actionUrl: $url,
            organizationLogoUrl: $orgLogoUrl,
            organizationName: $this->organizationName,
        );
    }
}
