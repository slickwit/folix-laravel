<?php

namespace App\Notifications;

use App\Enums\OrganizationRole;
use App\Models\Organization;
use App\Models\OrganizationInvitation;
use App\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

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

        $message = (new MailMessage)
            ->subject("Invitation to join {$this->organization->name}")
            ->greeting('You have been invited');

        if ($this->inviter !== null) {
            $message->line("{$this->inviter->name} invited you to join {$this->organization->name} as {$roleLabel}.");
        } else {
            $message->line("You have been invited to join {$this->organization->name} as {$roleLabel}.");
        }

        return $message
            ->action('Accept Invitation', $inviteUrl)
            ->line("This single-use link expires on {$this->invitation->expires_at->timezone($this->organization->timezone)->format('M j, Y g:i A')}.");
    }
}
