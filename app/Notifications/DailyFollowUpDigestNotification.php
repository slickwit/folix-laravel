<?php

namespace App\Notifications;

/**
 * Daily in-app bell digest of overdue and due-today incomplete follow-ups.
 */
final class DailyFollowUpDigestNotification extends WorkspaceNotification
{
    public function __construct(
        string $organizationId,
        private readonly string $dateKey,
        private readonly int $overdueCount,
        private readonly int $dueTodayCount,
    ) {
        parent::__construct($organizationId, ['database']);
    }

    public function typeKey(): string
    {
        return 'follow_up_digest';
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
        return "follow_up_digest:{$this->organizationId}:{$this->dateKey}";
    }

    public function title(): string
    {
        $total = $this->overdueCount + $this->dueTodayCount;
        $itemWord = $total === 1 ? 'follow-up needs' : 'follow-ups need';

        return "{$total} {$itemWord} attention today";
    }

    public function body(): string
    {
        $parts = [];

        if ($this->overdueCount > 0) {
            $parts[] = "{$this->overdueCount} overdue";
        }

        if ($this->dueTodayCount > 0) {
            $parts[] = "{$this->dueTodayCount} due today";
        }

        return ucfirst(implode(' and ', $parts)).'.';
    }

    public function actionUrl(): string
    {
        $tab = match (true) {
            $this->overdueCount > 0 => 'overdue',
            $this->dueTodayCount > 0 => 'due_today',
            default => 'all_open',
        };

        return route('workspace.follow-ups.index', ['tab' => $tab], absolute: false);
    }

    public function actionLabel(): string
    {
        return match (true) {
            $this->overdueCount > 0 => 'Review Overdue',
            $this->dueTodayCount > 0 => 'Review Due Today',
            default => 'Open Follow-Ups',
        };
    }
}
