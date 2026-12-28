<?php

namespace App\Notifications;

use App\Enums\OrganizationRole;
use App\Models\Organization;
use App\Models\OrganizationInvitation;
use App\Models\User;
use App\Services\CommunicationLogService;
use App\Services\EmailTemplateService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Symfony\Component\Mime\Email;

class OrganizationInvitationNotification extends Notification implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    public function __construct(
        public OrganizationInvitation $invitation,
        public Organization $organization,
        public ?User $inviter = null,
    ) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $roleLabel = OrganizationRole::tryFrom($this->invitation->role)?->label() ?? ucfirst($this->invitation->role);
        $inviteUrl = route('invites.show', ['token' => $this->invitation->token]);
        $inviterName = $this->inviter !== null ? $this->inviter->name : 'An administrator';
        $expiresAt = $this->invitation->expires_at->timezone($this->organization->timezone)->format('M j, Y g:i A');

        $templates = app(EmailTemplateService::class);
        $orgLogoUrl = $templates->resolve('team.organization_invitation')['logo_mode'] === EmailTemplateService::LOGO_MODE_ORGANIZATION
            ? $templates->organizationEmailLogoUrl($this->organization)
            : null;

        return $templates->buildMailMessage(
            key: 'team.organization_invitation',
            variables: [
                'organization_name' => $this->organization->name,
                'role_label' => $roleLabel,
                'inviter_name' => $inviterName,
                'expires_at' => $expiresAt,
                'app_name' => (string) config('app.name', 'Folix'),
            ],
            actionUrl: $inviteUrl,
            organizationLogoUrl: $orgLogoUrl,
            organizationName: $this->organization->name,
        )->withSymfonyMessage(function (Email $message): void {
            CommunicationLogService::applyHeaders($message, [
                'org_id' => $this->organization->id,
                'category' => 'team',
                'template_key' => 'team.organization_invitation',
                'triggered_by' => $this->inviter?->id,
                'sensitive' => true,
            ]);
        });
    }
}
