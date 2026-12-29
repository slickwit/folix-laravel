<?php

namespace App\Notifications;

use App\Models\Payment;
use App\Services\EmailTemplateService;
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
        return route('workspace.receivables.index', [
            'status' => Payment::STATUS_PENDING,
            'aging' => 'over_14',
        ], absolute: false);
    }

    public function actionLabel(): string
    {
        return "Review {$this->receivablesLabel}";
    }

    protected function emailTemplateKey(): string
    {
        return 'alerts.aged_pending_receivables';
    }

    public function toMail(object $notifiable): MailMessage
    {
        $claimWord = $this->claimCount === 1 ? 'claim' : 'claims';

        $templates = app(EmailTemplateService::class);
        $orgLogoUrl = $templates->resolve('alerts.aged_pending_receivables')['logo_mode'] === EmailTemplateService::LOGO_MODE_ORGANIZATION
            ? $templates->organizationEmailLogoUrlById($this->organizationId)
            : null;

        return $templates->buildMailMessage(
            key: 'alerts.aged_pending_receivables',
            variables: [
                'organization_name' => $this->organizationName,
                'claim_count' => $this->claimCount,
                'claim_word' => $claimWord,
                'total_amount' => $this->totalFormatted,
                'receivables_label' => $this->receivablesLabel,
                'app_name' => (string) config('app.name', 'Folix'),
            ],
            actionUrl: route('workspace.receivables.index', [
                'status' => Payment::STATUS_PENDING,
                'aging' => 'over_14',
            ]),
            organizationLogoUrl: $orgLogoUrl,
            organizationName: $this->organizationName,
        );
    }
}
