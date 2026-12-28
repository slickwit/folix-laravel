<?php

namespace App\Notifications;

use App\Services\EmailTemplateService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Notifications\Notification;

/**
 * Base notification with a standardized org-scoped database payload.
 */
abstract class WorkspaceNotification extends Notification implements ShouldQueue, ShouldQueueAfterCommit
{
    use Queueable;

    public int $tries = 3;

    /**
     * @var list<int>
     */
    public array $backoff = [10, 60, 300];

    public const CATEGORY_OPERATIONS = 'operations';

    public const CATEGORY_FINANCE = 'finance';

    public const CATEGORY_ACCOUNT = 'account';

    public const CATEGORY_SYSTEM = 'system';

    public const SEVERITY_INFO = 'info';

    public const SEVERITY_WARNING = 'warning';

    public const SEVERITY_SUCCESS = 'success';

    /**
     * @param  list<string>  $channels
     */
    public function __construct(
        public readonly string $organizationId,
        protected array $channels = ['database'],
    ) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        $templateKey = $this->emailTemplateKey();

        if ($templateKey !== null
            && in_array('mail', $this->channels, true)
            && ! app(EmailTemplateService::class)->isEnabled($templateKey)) {
            return array_values(array_filter(
                $this->channels,
                static fn (string $channel): bool => $channel !== 'mail',
            ));
        }

        return $this->channels;
    }

    protected function emailTemplateKey(): ?string
    {
        return null;
    }

    /**
     * @return 'operations'|'finance'|'account'|'system'
     */
    abstract public function category(): string;

    /**
     * @return 'info'|'warning'|'success'
     */
    abstract public function severity(): string;

    abstract public function typeKey(): string;

    abstract public function title(): string;

    abstract public function body(): string;

    public function dedupeKey(): ?string
    {
        return null;
    }

    public function actionUrl(): ?string
    {
        return null;
    }

    public function actionLabel(): ?string
    {
        return null;
    }

    /**
     * @return array{
     *     organization_id: string,
     *     type_key: string,
     *     dedupe_key: ?string,
     *     category: 'operations'|'finance'|'account'|'system',
     *     severity: 'info'|'warning'|'success',
     *     title: string,
     *     body: string,
     *     action_url: ?string,
     *     action_label: ?string
     * }
     */
    public function toDatabase(object $notifiable): array
    {
        return [
            'organization_id' => $this->organizationId,
            'type_key' => $this->typeKey(),
            'dedupe_key' => $this->dedupeKey(),
            'category' => $this->category(),
            'severity' => $this->severity(),
            'title' => $this->title(),
            'body' => $this->body(),
            'action_url' => $this->actionUrl(),
            'action_label' => $this->actionLabel(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function toArray(object $notifiable): array
    {
        return $this->toDatabase($notifiable);
    }
}
