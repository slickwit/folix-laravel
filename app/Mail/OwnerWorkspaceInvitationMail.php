<?php

namespace App\Mail;

use App\Services\CommunicationLogService;
use App\Services\EmailTemplateService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;
use Symfony\Component\Mime\Email;

class OwnerWorkspaceInvitationMail extends Mailable implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable, SerializesModels;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    public function __construct(
        public string $organizationName,
        public string $ownerName,
        public string $ownerEmail,
        public string $temporaryPassword,
        public string $loginUrl,
        public int $trialDurationDays,
        public ?string $organizationId = null,
        public ?int $triggeredByUserId = null,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: $this->renderTemplate()['subject'],
            using: [
                function (Email $message): void {
                    CommunicationLogService::applyHeaders($message, [
                        'org_id' => $this->organizationId,
                        'category' => 'onboarding',
                        'template_key' => 'onboarding.owner_workspace_invitation',
                        'triggered_by' => $this->triggeredByUserId,
                        'sensitive' => true,
                    ]);
                },
            ],
        );
    }

    public function content(): Content
    {
        return new Content(
            markdown: 'emails.managed-markdown',
            with: $this->renderTemplate()['view_data'],
        );
    }

    /**
     * @return array{subject: string, greeting: string, body_markdown: string, cta_label: string, footer_markdown: string, action_url: string|null, view_data: array{greeting: string, bodyMarkdown: string, ctaLabel: string, footerMarkdown: string, actionUrl: string|null}}
     */
    private function renderTemplate(): array
    {
        return app(EmailTemplateService::class)->render(
            key: 'onboarding.owner_workspace_invitation',
            variables: [
                'owner_name' => $this->ownerName,
                'organization_name' => $this->organizationName,
                'owner_email' => $this->ownerEmail,
                'temporary_password' => $this->temporaryPassword,
                'trial_duration_days' => $this->trialDurationDays,
                'app_name' => (string) config('app.name', 'Folix'),
            ],
            actionUrl: $this->loginUrl,
        );
    }
}
