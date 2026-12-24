<?php

namespace App\Notifications;

/**
 * Real-time in-app bell alert fired when a public intake form is submitted.
 */
final class NewIntakeSubmissionNotification extends WorkspaceNotification
{
    public function __construct(
        string $organizationId,
        private readonly string $submissionId,
        private readonly string $respondentName,
        private readonly string $formName,
    ) {
        parent::__construct($organizationId, ['database']);
    }

    public function typeKey(): string
    {
        return 'intake_submitted';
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
        return "intake_submitted:{$this->organizationId}:{$this->submissionId}";
    }

    public function title(): string
    {
        return 'New intake submission received';
    }

    public function body(): string
    {
        return "{$this->respondentName} submitted {$this->formName}.";
    }

    public function actionUrl(): string
    {
        return route('workspace.check-ins.index', absolute: false);
    }

    public function actionLabel(): string
    {
        return 'Open Intake Queue';
    }
}
