<?php

namespace App\Services;

use App\Mail\ResentCommunicationMail;
use App\Models\CommunicationLog;
use App\Models\Organization;
use App\Models\User;
use App\Support\AuditLog;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Mail\Events\MessageSending;
use Illuminate\Mail\Events\MessageSent;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;
use WeakMap;

final class CommunicationLogService
{
    public const HEADER_ORG_ID = 'X-Folix-Org-Id';

    public const HEADER_CLIENT_ID = 'X-Folix-Client-Id';

    public const HEADER_CATEGORY = 'X-Folix-Category';

    public const HEADER_TEMPLATE_KEY = 'X-Folix-Template-Key';

    public const HEADER_TRIGGERED_BY = 'X-Folix-Triggered-By';

    public const HEADER_SENSITIVE = 'X-Folix-Sensitive';

    public const HEADER_RESENT_FROM = 'X-Folix-Resent-From';

    /**
     * @var list<string>
     */
    private const INTERNAL_HEADERS = [
        self::HEADER_ORG_ID,
        self::HEADER_CLIENT_ID,
        self::HEADER_CATEGORY,
        self::HEADER_TEMPLATE_KEY,
        self::HEADER_TRIGGERED_BY,
        self::HEADER_SENSITIVE,
        self::HEADER_RESENT_FROM,
    ];

    /**
     * @var list<string>
     */
    private const SENSITIVE_TEMPLATE_KEYS = [
        'trial.activation',
        'auth.reset_password',
        'auth.verify_email',
        'onboarding.owner_workspace_invitation',
        'team.organization_invitation',
    ];

    /**
     * @var list<string>
     */
    private const SENSITIVE_URL_PATTERNS = [
        '#https?://[^\s"\'<>]*(?:/trial/activate/|/reset-password/|/email/verify/|/invites/)[^\s"\'<>]*#i',
        '#https?://[^\s"\'<>]*(?:[?&](?:signature|token|expires)=)[^\s"\'<>]*#i',
    ];

    /**
     * Holds stripped X-Folix-* headers between MessageSending and MessageSent
     * without keeping stale references in memory.
     *
     * @var WeakMap<Email, array<string, string>>|null
     */
    private static ?WeakMap $capturedHeaders = null;

    /**
     * Attach internal tracking headers onto a Symfony Email.
     *
     * @param  array{org_id?: string|null, client_id?: string|null, category?: string|null, template_key?: string|null, triggered_by?: int|string|null, sensitive?: bool, resent_from?: string|null}  $meta
     */
    public static function applyHeaders(Email $message, array $meta): void
    {
        $headers = $message->getHeaders();

        $map = [
            self::HEADER_ORG_ID => isset($meta['org_id']) ? trim((string) $meta['org_id']) : '',
            self::HEADER_CLIENT_ID => isset($meta['client_id']) ? trim((string) $meta['client_id']) : '',
            self::HEADER_CATEGORY => isset($meta['category']) ? trim((string) $meta['category']) : '',
            self::HEADER_TEMPLATE_KEY => isset($meta['template_key']) ? trim((string) $meta['template_key']) : '',
            self::HEADER_TRIGGERED_BY => isset($meta['triggered_by']) ? trim((string) $meta['triggered_by']) : '',
            self::HEADER_RESENT_FROM => isset($meta['resent_from']) ? trim((string) $meta['resent_from']) : '',
        ];

        foreach ($map as $name => $value) {
            if ($value !== '') {
                $headers->remove($name);
                $headers->addTextHeader($name, $value);
            }
        }

        if (($meta['sensitive'] ?? false) === true) {
            $headers->remove(self::HEADER_SENSITIVE);
            $headers->addTextHeader(self::HEADER_SENSITIVE, '1');
        }
    }

    /**
     * Capture internal X-Folix-* headers and strip them before transport dispatch.
     */
    public function captureAndStripHeaders(MessageSending $event): void
    {
        $message = $event->message;
        $headers = $message->getHeaders();
        $captured = [];

        foreach (self::INTERNAL_HEADERS as $headerName) {
            $header = $headers->get($headerName);
            if ($header !== null) {
                $captured[$headerName] = trim($header->getBodyAsString());
                $headers->remove($headerName);
            }
        }

        if ($captured !== []) {
            self::headerStore()[$message] = $captured;
        }
    }

    public function recordFromSentMessage(MessageSent $event): ?CommunicationLog
    {
        try {
            $message = $event->message;
            $meta = $this->extractHeaders($message);

            $recipients = $message->getTo();
            $primaryRecipient = $recipients[0] ?? null;
            $recipientAddress = $primaryRecipient instanceof Address ? $primaryRecipient->getAddress() : '';
            $recipientName = $primaryRecipient instanceof Address && $primaryRecipient->getName() !== ''
                ? Str::limit($primaryRecipient->getName(), 160, '')
                : null;

            if ($recipientAddress === '') {
                $recipientAddress = 'unknown@invalid';
            }

            $from = $message->getFrom()[0] ?? null;
            $replyTo = $message->getReplyTo()[0] ?? null;
            $subject = Str::limit((string) ($message->getSubject() ?? '(No subject)'), 255, '');

            $rawHtml = $message->getHtmlBody();
            $rawText = $message->getTextBody();
            $htmlBody = is_string($rawHtml) ? $rawHtml : null;
            $textBody = is_string($rawText) ? $rawText : null;

            $templateKey = $this->nullIfEmpty($meta[self::HEADER_TEMPLATE_KEY] ?? null);
            $headerSensitive = ($meta[self::HEADER_SENSITIVE] ?? '') === '1';

            $isSensitive = $headerSensitive
                || $this->isSensitiveContent($templateKey, $subject, $htmlBody, $textBody);

            if ($isSensitive) {
                $htmlBody = $htmlBody !== null ? $this->redactSensitiveHtml($htmlBody) : null;
                $textBody = $textBody !== null ? $this->redactSensitiveText($textBody) : null;
            }

            $category = $this->normalizeCategory($meta[self::HEADER_CATEGORY] ?? null, $templateKey);
            $organizationId = $this->validUlidOrNull($meta[self::HEADER_ORG_ID] ?? null);
            $clientId = $this->validUlidOrNull($meta[self::HEADER_CLIENT_ID] ?? null);
            $resentFromId = $this->validUlidOrNull($meta[self::HEADER_RESENT_FROM] ?? null);
            $triggeredByUserId = isset($meta[self::HEADER_TRIGGERED_BY]) && ctype_digit($meta[self::HEADER_TRIGGERED_BY])
                ? (int) $meta[self::HEADER_TRIGGERED_BY]
                : null;

            if ($organizationId !== null && ! Organization::query()->whereKey($organizationId)->exists()) {
                $organizationId = null;
            }

            $mailer = isset($event->data['mailer']) && is_string($event->data['mailer']) && $event->data['mailer'] !== ''
                ? Str::limit($event->data['mailer'], 60, '')
                : Str::limit((string) config('mail.default', 'smtp'), 60, '');

            $messageIdHeader = $message->getHeaders()->get('Message-ID');
            $providerMessageId = $messageIdHeader !== null
                ? Str::limit(trim($messageIdHeader->getBodyAsString(), '<> '), 255, '')
                : null;

            $metadata = [];
            if (count($recipients) > 1) {
                $metadata['additional_recipients'] = array_values(array_map(
                    static fn (Address $addr): string => $addr->getAddress(),
                    array_slice($recipients, 1),
                ));
            }
            $cc = $message->getCc();
            if ($cc !== []) {
                $metadata['cc'] = array_values(array_map(static fn (Address $addr): string => $addr->getAddress(), $cc));
            }

            return CommunicationLog::query()->create([
                'organization_id' => $organizationId,
                'client_id' => $clientId,
                'triggered_by_user_id' => $triggeredByUserId,
                'resent_from_id' => $resentFromId,
                'channel' => CommunicationLog::CHANNEL_EMAIL,
                'category' => $category,
                'template_key' => $templateKey,
                'status' => CommunicationLog::STATUS_SENT,
                'recipient_name' => $recipientName,
                'recipient_address' => Str::limit($recipientAddress, 255, ''),
                'from_address' => $from instanceof Address ? Str::limit($from->toString(), 255, '') : null,
                'reply_to_address' => $replyTo instanceof Address ? Str::limit($replyTo->toString(), 255, '') : null,
                'subject' => $subject,
                'excerpt' => $this->buildExcerpt($textBody, $htmlBody, $isSensitive),
                'html_body' => $htmlBody,
                'text_body' => $textBody,
                'is_sensitive' => $isSensitive,
                'mailer' => $mailer,
                'provider_message_id' => $this->nullIfEmpty($providerMessageId),
                'error_message' => null,
                'metadata' => $metadata !== [] ? $metadata : null,
                'sent_at' => now(),
            ]);
        } catch (\Throwable $e) {
            report($e);

            return null;
        }
    }

    /**
     * Record a failed mail attempt safely (never throwing).
     *
     * @param  array<string, mixed>  $attributes
     */
    public function recordFailure(array $attributes): ?CommunicationLog
    {
        try {
            $rawSubject = isset($attributes['subject']) && is_string($attributes['subject'])
                ? $attributes['subject']
                : 'Queued email failed';
            $rawError = isset($attributes['error_message']) && is_string($attributes['error_message'])
                ? $attributes['error_message']
                : 'Delivery failed.';
            $templateKey = isset($attributes['template_key']) && is_string($attributes['template_key'])
                ? $this->nullIfEmpty($attributes['template_key'])
                : null;
            $rawRecipient = isset($attributes['recipient_address']) && is_string($attributes['recipient_address'])
                ? trim($attributes['recipient_address'])
                : '';

            $sanitizedError = Str::limit($this->redactSensitiveText($rawError), 2000, '');
            $isSensitive = (bool) ($attributes['is_sensitive'] ?? false)
                || $this->isSensitiveContent($templateKey, $rawSubject, null, null);

            $rawText = isset($attributes['text_body']) && is_string($attributes['text_body'])
                ? $attributes['text_body']
                : null;
            if ($isSensitive && $rawText !== null) {
                $rawText = $this->redactSensitiveText($rawText);
            }

            return CommunicationLog::query()->create([
                'organization_id' => isset($attributes['organization_id']) && is_string($attributes['organization_id'])
                    ? $this->validUlidOrNull($attributes['organization_id'])
                    : null,
                'client_id' => isset($attributes['client_id']) && is_string($attributes['client_id'])
                    ? $this->validUlidOrNull($attributes['client_id'])
                    : null,
                'triggered_by_user_id' => isset($attributes['triggered_by_user_id']) && is_int($attributes['triggered_by_user_id'])
                    ? $attributes['triggered_by_user_id']
                    : null,
                'resent_from_id' => isset($attributes['resent_from_id']) && is_string($attributes['resent_from_id'])
                    ? $this->validUlidOrNull($attributes['resent_from_id'])
                    : null,
                'channel' => CommunicationLog::CHANNEL_EMAIL,
                'category' => $this->normalizeCategory(
                    isset($attributes['category']) && is_string($attributes['category']) ? $attributes['category'] : null,
                    $templateKey,
                ),
                'template_key' => $templateKey,
                'status' => CommunicationLog::STATUS_FAILED,
                'recipient_name' => isset($attributes['recipient_name']) && is_string($attributes['recipient_name'])
                    ? Str::limit($attributes['recipient_name'], 160, '')
                    : null,
                'recipient_address' => Str::limit($rawRecipient !== '' ? $rawRecipient : 'unknown@invalid', 255, ''),
                'from_address' => isset($attributes['from_address']) && is_string($attributes['from_address'])
                    ? Str::limit($attributes['from_address'], 255, '')
                    : null,
                'reply_to_address' => isset($attributes['reply_to_address']) && is_string($attributes['reply_to_address'])
                    ? Str::limit($attributes['reply_to_address'], 255, '')
                    : null,
                'subject' => Str::limit($rawSubject, 255, ''),
                'excerpt' => $this->buildExcerpt($rawText, null, $isSensitive),
                'html_body' => null,
                'text_body' => $rawText,
                'is_sensitive' => $isSensitive,
                'mailer' => Str::limit((string) config('mail.default', 'smtp'), 60, ''),
                'provider_message_id' => null,
                'error_message' => $sanitizedError,
                'metadata' => isset($attributes['metadata']) && is_array($attributes['metadata']) ? $attributes['metadata'] : null,
                'sent_at' => now(),
            ]);
        } catch (\Throwable $e) {
            report($e);

            return null;
        }
    }

    /**
     * Log non-email client outreach (e.g., SMS link launch or Messenger/Viber copy).
     *
     * @param  array<string, mixed>  $metadata
     */
    public function logChannelMessage(
        Organization $organization,
        string $channel,
        string $category,
        ?string $clientId,
        ?string $recipientName,
        string $recipientAddress,
        string $subject,
        string $body,
        ?User $actor = null,
        ?string $templateKey = null,
        array $metadata = [],
    ): ?CommunicationLog {
        try {
            $normalizedChannel = in_array($channel, [CommunicationLog::CHANNEL_SMS, CommunicationLog::CHANNEL_COPY], true)
                ? $channel
                : CommunicationLog::CHANNEL_COPY;

            return CommunicationLog::query()->create([
                'organization_id' => $organization->id,
                'client_id' => $this->validUlidOrNull($clientId),
                'triggered_by_user_id' => $actor?->id,
                'channel' => $normalizedChannel,
                'category' => $this->normalizeCategory($category, $templateKey),
                'template_key' => $templateKey,
                'status' => CommunicationLog::STATUS_SENT,
                'recipient_name' => $recipientName !== null ? Str::limit($recipientName, 160, '') : null,
                'recipient_address' => Str::limit(trim($recipientAddress) !== '' ? trim($recipientAddress) : 'not-provided', 255, ''),
                'from_address' => $organization->name,
                'reply_to_address' => null,
                'subject' => Str::limit($subject, 255, ''),
                'excerpt' => $this->buildExcerpt($body, null, false),
                'html_body' => null,
                'text_body' => $body,
                'is_sensitive' => false,
                'mailer' => $normalizedChannel === CommunicationLog::CHANNEL_SMS ? 'sms-link' : 'clipboard',
                'provider_message_id' => null,
                'error_message' => null,
                'metadata' => $metadata !== [] ? $metadata : null,
                'sent_at' => now(),
            ]);
        } catch (\Throwable $e) {
            report($e);

            return null;
        }
    }

    public function resend(CommunicationLog $log, User $actor): void
    {
        if ($log->channel !== CommunicationLog::CHANNEL_EMAIL) {
            throw ValidationException::withMessages([
                'resend' => 'Only email messages can be resent from Sent Mail.',
            ]);
        }

        if ($log->is_sensitive) {
            throw ValidationException::withMessages([
                'resend' => 'Sensitive emails containing passwords or one-time links cannot be resent from the archive. Trigger a fresh email from its workflow instead.',
            ]);
        }

        if ($log->body_pruned_at !== null || ($log->html_body === null && $log->text_body === null)) {
            throw ValidationException::withMessages([
                'resend' => 'This message body was pruned under retention policy and can no longer be resent.',
            ]);
        }

        Mail::to($log->recipient_address)->queue(new ResentCommunicationMail(
            subjectLine: $log->subject,
            htmlBody: $log->html_body,
            textBody: $log->text_body,
            resentFromId: $log->id,
            organizationId: $log->organization_id,
            clientId: $log->client_id,
            category: $log->category,
            templateKey: $log->template_key,
            triggeredByUserId: $actor->id,
            replyToEmail: $this->extractBareEmail($log->reply_to_address),
            recipientName: $log->recipient_name,
        ));

        if ($log->organization_id !== null) {
            AuditLog::record(
                'communication_log',
                'message_resent',
                "Resent email \"{$log->subject}\" to {$log->recipient_address}.",
                $log,
                [
                    'communication_log_id' => $log->id,
                    'recipient_address' => $log->recipient_address,
                    'category' => $log->category,
                ],
                causer: $actor,
            );
        }
    }

    public function pruneBodies(int $days = 90): int
    {
        $cutoff = CarbonImmutable::now()->subDays(max(1, $days));

        return CommunicationLog::query()
            ->whereNull('body_pruned_at')
            ->where('sent_at', '<', $cutoff)
            ->update([
                'html_body' => null,
                'text_body' => null,
                'body_pruned_at' => now(),
            ]);
    }

    public function isSensitiveContent(
        ?string $templateKey,
        string $subject,
        ?string $htmlBody,
        ?string $textBody,
    ): bool {
        if ($templateKey !== null && in_array($templateKey, self::SENSITIVE_TEMPLATE_KEYS, true)) {
            return true;
        }

        $haystack = $subject."\n".($htmlBody ?? '')."\n".($textBody ?? '');

        if (stripos($haystack, 'temporary password') !== false) {
            return true;
        }

        foreach (self::SENSITIVE_URL_PATTERNS as $pattern) {
            if (preg_match($pattern, $haystack) === 1) {
                return true;
            }
        }

        return false;
    }

    public function redactSensitiveHtml(string $html): string
    {
        $redacted = $html;

        foreach (self::SENSITIVE_URL_PATTERNS as $pattern) {
            $redacted = preg_replace($pattern, '#redacted', $redacted) ?? $redacted;
        }

        // Replace href links pointing to sensitive paths while preserving visible layout.
        $redacted = preg_replace(
            '~(href\s*=\s*["\'])(?:#redacted|[^"\']*(?:/trial/activate/|/reset-password/|/email/verify/|/invites/|[?&](?:signature|token)=)[^"\']*)(["\'])~i',
            '$1#redacted$2',
            $redacted,
        ) ?? $redacted;

        return $this->redactTemporaryPasswordValue($redacted);
    }

    public function redactSensitiveText(string $text): string
    {
        $redacted = $text;

        foreach (self::SENSITIVE_URL_PATTERNS as $pattern) {
            $redacted = preg_replace($pattern, '[secure-link-redacted]', $redacted) ?? $redacted;
        }

        return $this->redactTemporaryPasswordValue($redacted);
    }

    public function buildExcerpt(?string $textBody, ?string $htmlBody, bool $isSensitive): ?string
    {
        $source = '';
        if (is_string($textBody) && trim($textBody) !== '') {
            $source = $textBody;
        } elseif (is_string($htmlBody) && trim($htmlBody) !== '') {
            $stripped = preg_replace('#<(script|style)\b[^>]*>.*?</\1>#is', ' ', $htmlBody) ?? $htmlBody;
            $source = html_entity_decode(strip_tags($stripped), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }

        $collapsed = trim(preg_replace('/\s+/', ' ', $source) ?? '');
        if ($collapsed === '') {
            return $isSensitive ? 'Sensitive message content redacted.' : null;
        }

        return Str::limit($collapsed, 237, '...');
    }

    /**
     * Query paginated list rows strictly omitting html_body & text_body.
     *
     * @param  array{scope?: string|null, status?: string|null, category?: string|null, search?: string|null, per_page?: int|null}  $filters
     * @param  list<string>|null  $allowedCategories
     * @return LengthAwarePaginator<int, CommunicationLog>
     */
    public function paginate(
        ?string $organizationId,
        bool $isSuperAdminView,
        array $filters,
        ?array $allowedCategories = null,
    ): LengthAwarePaginator {
        $query = $this->baseScopedQuery($organizationId, $isSuperAdminView, $filters['scope'] ?? null, $allowedCategories)
            ->with([
                'organization:id,name,slug',
                'triggeredBy:id,name',
            ])
            ->select([
                'id',
                'organization_id',
                'client_id',
                'triggered_by_user_id',
                'resent_from_id',
                'channel',
                'category',
                'template_key',
                'status',
                'recipient_name',
                'recipient_address',
                'from_address',
                'reply_to_address',
                'subject',
                'excerpt',
                'is_sensitive',
                'mailer',
                'provider_message_id',
                'error_message',
                'sent_at',
                'body_pruned_at',
                'created_at',
            ]);

        $status = $filters['status'] ?? null;
        if (in_array($status, [CommunicationLog::STATUS_SENT, CommunicationLog::STATUS_FAILED], true)) {
            $query->where('status', $status);
        }

        $category = $filters['category'] ?? null;
        if (is_string($category) && $category !== '' && $category !== 'all') {
            $query->where('category', $category);
        }

        $search = isset($filters['search']) ? trim((string) $filters['search']) : '';
        if ($search !== '') {
            $like = '%'.str_replace(['%', '_'], ['\\%', '\\_'], $search).'%';
            $query->where(static function (Builder $sub) use ($like): void {
                $sub->where('subject', 'like', $like)
                    ->orWhere('recipient_address', 'like', $like)
                    ->orWhere('recipient_name', 'like', $like)
                    ->orWhere('excerpt', 'like', $like)
                    ->orWhere('template_key', 'like', $like);
            });
        }

        $perPage = min(50, max(10, (int) ($filters['per_page'] ?? 25)));

        return $query
            ->orderByDesc('sent_at')
            ->orderByDesc('id')
            ->paginate($perPage)
            ->withQueryString();
    }

    /**
     * @param  list<string>|null  $allowedCategories
     * @return array{all: int, sent: int, failed: int, categories: array<string, int>}
     */
    public function counts(
        ?string $organizationId,
        bool $isSuperAdminView,
        ?string $scope = null,
        ?array $allowedCategories = null,
    ): array {
        $base = $this->baseScopedQuery($organizationId, $isSuperAdminView, $scope, $allowedCategories);

        $all = (clone $base)->count();
        $failed = (clone $base)->where('status', CommunicationLog::STATUS_FAILED)->count();

        $categoryRows = (clone $base)
            ->selectRaw('category, count(*) as total')
            ->groupBy('category')
            ->pluck('total', 'category')
            ->all();

        $categories = [];
        foreach (CommunicationLog::ALL_CATEGORIES as $cat) {
            if ($allowedCategories !== null && ! in_array($cat, $allowedCategories, true)) {
                continue;
            }
            $categories[$cat] = (int) ($categoryRows[$cat] ?? 0);
        }

        return [
            'all' => $all,
            'sent' => max(0, $all - $failed),
            'failed' => $failed,
            'categories' => $categories,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function serializeListItem(CommunicationLog $log): array
    {
        return [
            'id' => $log->id,
            'organization_id' => $log->organization_id,
            'organization_name' => $log->organization?->name,
            'client_id' => $log->client_id,
            'triggered_by_name' => $log->triggeredBy?->name,
            'resent_from_id' => $log->resent_from_id,
            'channel' => $log->channel,
            'category' => $log->category,
            'template_key' => $log->template_key,
            'status' => $log->status,
            'recipient_name' => $log->recipient_name,
            'recipient_address' => $log->recipient_address,
            'from_address' => $log->from_address,
            'reply_to_address' => $log->reply_to_address,
            'subject' => $log->subject,
            'excerpt' => $log->excerpt,
            'is_sensitive' => $log->is_sensitive,
            'mailer' => $log->mailer,
            'provider_message_id' => $log->provider_message_id,
            'error_message' => $log->error_message,
            'sent_at' => $log->sent_at?->toIso8601String(),
            'body_pruned_at' => $log->body_pruned_at?->toIso8601String(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function serializeDetail(CommunicationLog $log): array
    {
        $log->loadMissing([
            'organization:id,name,slug',
            'triggeredBy:id,name',
            'resentFrom:id,subject,sent_at',
        ]);

        return [
            ...$this->serializeListItem($log),
            'html_body' => $log->html_body,
            'text_body' => $log->text_body,
            'metadata' => $log->metadata,
            'can_resend' => $log->canResend(),
            'resent_from_summary' => $log->resentFrom !== null
                ? [
                    'id' => $log->resentFrom->id,
                    'subject' => $log->resentFrom->subject,
                    'sent_at' => $log->resentFrom->sent_at?->toIso8601String(),
                ]
                : null,
        ];
    }

    /**
     * @param  list<string>|null  $allowedCategories
     * @return Builder<CommunicationLog>
     */
    private function baseScopedQuery(
        ?string $organizationId,
        bool $isSuperAdminView,
        ?string $scope,
        ?array $allowedCategories,
    ): Builder {
        $query = CommunicationLog::query();

        if (! $isSuperAdminView) {
            $query->where('organization_id', $organizationId);
        } elseif ($scope === 'platform') {
            $query->whereNull('organization_id');
        } elseif (is_string($scope) && $scope !== '' && $scope !== 'all') {
            $query->where('organization_id', $scope);
        }

        if ($allowedCategories !== null) {
            $query->whereIn('category', $allowedCategories);
        }

        return $query;
    }

    /**
     * @return array<string, string>
     */
    private function extractHeaders(Email $message): array
    {
        $store = self::headerStore();
        $captured = isset($store[$message]) ? $store[$message] : [];

        // Fallback if headers were not stripped by MessageSending (e.g. direct unit event dispatch).
        $headers = $message->getHeaders();
        foreach (self::INTERNAL_HEADERS as $headerName) {
            if (! isset($captured[$headerName])) {
                $header = $headers->get($headerName);
                if ($header !== null) {
                    $captured[$headerName] = trim($header->getBodyAsString());
                }
            }
        }

        return $captured;
    }

    /**
     * @return WeakMap<Email, array<string, string>>
     */
    private static function headerStore(): WeakMap
    {
        if (self::$capturedHeaders === null) {
            /** @var WeakMap<Email, array<string, string>> $map */
            $map = new WeakMap;
            self::$capturedHeaders = $map;
        }

        return self::$capturedHeaders;
    }

    private function normalizeCategory(?string $raw, ?string $templateKey): string
    {
        $candidate = is_string($raw) ? strtolower(trim($raw)) : '';
        if (in_array($candidate, CommunicationLog::ALL_CATEGORIES, true)) {
            return $candidate;
        }

        if ($templateKey !== null) {
            return match (true) {
                str_starts_with($templateKey, 'trial.') => CommunicationLog::CATEGORY_ONBOARDING,
                str_starts_with($templateKey, 'onboarding.') => CommunicationLog::CATEGORY_ONBOARDING,
                str_starts_with($templateKey, 'auth.') => CommunicationLog::CATEGORY_AUTH,
                str_starts_with($templateKey, 'team.') => CommunicationLog::CATEGORY_TEAM,
                str_starts_with($templateKey, 'billing.') => CommunicationLog::CATEGORY_BILLING,
                str_starts_with($templateKey, 'alerts.') => CommunicationLog::CATEGORY_SYSTEM,
                str_starts_with($templateKey, 'reminders.') => CommunicationLog::CATEGORY_REMINDERS,
                str_starts_with($templateKey, 'follow_ups.') => CommunicationLog::CATEGORY_FOLLOW_UPS,
                default => CommunicationLog::CATEGORY_GENERAL,
            };
        }

        return CommunicationLog::CATEGORY_GENERAL;
    }

    private function redactTemporaryPasswordValue(string $content): string
    {
        return preg_replace(
            '/(temporary\s+password\s*(?:<[^>]+>|\s|:|\*\*)*)([A-Za-z0-9!@#$%^&*_\-+=.?]{6,64})/i',
            '$1[password-redacted]',
            $content,
        ) ?? $content;
    }

    private function nullIfEmpty(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed !== '' ? $trimmed : null;
    }

    private function validUlidOrNull(?string $value): ?string
    {
        if ($value === null) {
            return null;
        }

        $trimmed = trim($value);

        return Str::isUlid($trimmed) ? $trimmed : null;
    }

    private function extractBareEmail(?string $formatted): ?string
    {
        if ($formatted === null || trim($formatted) === '') {
            return null;
        }

        if (preg_match('/<([^>]+)>/', $formatted, $matches) === 1) {
            $candidate = trim($matches[1]);

            return filter_var($candidate, FILTER_VALIDATE_EMAIL) !== false ? $candidate : null;
        }

        $candidate = trim($formatted);

        return filter_var($candidate, FILTER_VALIDATE_EMAIL) !== false ? $candidate : null;
    }
}
