<?php

namespace App\Notifications;

/**
 * Real-time in-app bell alert for org owners when a team member accepts an invite.
 */
final class TeamInviteAcceptedNotification extends WorkspaceNotification
{
    public function __construct(
        string $organizationId,
        private readonly string $inviteId,
        private readonly string $memberName,
        private readonly string $roleLabel,
        private readonly ?int $memberUserId = null,
    ) {
        parent::__construct($organizationId, ['database']);
    }

    public function typeKey(): string
    {
        return 'team_invite_accepted';
    }

    public function category(): string
    {
        return self::CATEGORY_ACCOUNT;
    }

    public function severity(): string
    {
        return self::SEVERITY_SUCCESS;
    }

    public function dedupeKey(): string
    {
        return "team_invite_accepted:{$this->organizationId}:{$this->inviteId}";
    }

    public function title(): string
    {
        return 'Team member joined workspace';
    }

    public function body(): string
    {
        return "{$this->memberName} ({$this->roleLabel}) joined the workspace.";
    }

    public function actionUrl(): string
    {
        return route(
            'team.index',
            $this->memberUserId !== null ? ['highlight' => $this->memberUserId] : [],
            absolute: false,
        );
    }

    public function actionLabel(): string
    {
        return 'View Team';
    }
}
