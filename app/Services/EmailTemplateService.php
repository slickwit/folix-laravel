<?php

namespace App\Services;

use App\Models\EmailTemplate;
use App\Models\Organization;
use App\Models\User;
use App\Support\AuditLog;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Mail\Markdown;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

final class EmailTemplateService
{
    public const LOGO_MODE_FOLIX = 'folix';

    public const LOGO_MODE_FOLIX_ICON = 'folix_icon';

    public const LOGO_MODE_ORGANIZATION = 'organization';

    public const LOGO_MODE_NONE = 'none';

    /**
     * @var list<string>
     */
    public const LOGO_MODES = [
        self::LOGO_MODE_FOLIX,
        self::LOGO_MODE_FOLIX_ICON,
        self::LOGO_MODE_ORGANIZATION,
        self::LOGO_MODE_NONE,
    ];

    private const CACHE_TTL_SECONDS = 600;

    private ?string $folixWordmarkDataUri = null;

    private ?string $folixIconDataUri = null;

    private ?string $previewFontFaceStyle = null;

    /**
     * @var array<string, EmailTemplateDefinition>|null
     */
    private ?array $definitionsCache = null;

    /**
     * Single source of truth for all platform/system email triggers.
     *
     * @return array<string, EmailTemplateDefinition>
     */
    public function definitions(): array
    {
        if ($this->definitionsCache !== null) {
            return $this->definitionsCache;
        }

        $appName = (string) config('app.name', 'Folix');
        $marketingUrl = rtrim((string) config('folix.trial.marketing_url', 'https://folixdesk.com'), '/');
        $appUrl = rtrim((string) config('app.url', 'https://app.folixdesk.com'), '/');
        $replyTo = (string) config('folix.trial.reply_to_address', 'kenneth@folixdesk.com');

        $list = [
            new EmailTemplateDefinition(
                key: 'trial.activation',
                name: 'Trial Activation Link',
                category: 'Onboarding & Trials',
                description: 'Fires immediately when someone submits the free trial form on the marketing website. Contains their one-time password setup link.',
                recipientType: 'Applicant',
                isRequired: true,
                hasCta: true,
                allowedVariables: [
                    'name' => 'Applicant full name',
                    'business_name' => 'Submitted business name',
                    'expires_hours' => 'Link expiration window in hours',
                    'app_name' => 'Application brand name',
                ],
                sampleVariables: [
                    'name' => 'Maria Santos',
                    'business_name' => 'Santos Studio',
                    'expires_hours' => '24',
                    'app_name' => $appName,
                ],
                defaultSubject: 'Activate your Folix workspace — {{ business_name }}',
                defaultGreeting: 'Hi {{ name }},',
                defaultBodyMarkdown: "Your Folix workspace for **{{ business_name }}** is almost ready.\n\nClick the button below to choose your password and jump straight into your workspace:",
                defaultCtaLabel: 'Activate Workspace',
                defaultFooterMarkdown: "This link will stay active for **{{ expires_hours }} hours** and can only be used once.\n\nJust a quick note from me — if you'd like help setting up your services, inventory, intake forms, or anything specific for your business, feel free to reply directly to this email. I read and answer every message personally.\n\nIf you didn't request a Folix trial, you can safely ignore this email and no account will be created.\n\nWarmly,\nKenneth\nFolix",
                sampleActionUrl: "{$appUrl}/trial/activate/sample-preview-token",
                replyToPreview: $replyTo !== '' ? $replyTo : null,
            ),
            new EmailTemplateDefinition(
                key: 'trial.request_notification',
                name: 'New Trial Request Alert',
                category: 'Internal Alerts',
                description: 'Fires when a new self-serve trial request is submitted so the founder can review the lead and reply in one click.',
                recipientType: 'Founder / Admin',
                isRequired: false,
                hasCta: false,
                allowedVariables: [
                    'applicant_name' => 'Applicant full name',
                    'applicant_email' => 'Applicant email address',
                    'business_name' => 'Submitted business name',
                    'plan' => 'Selected plan or interest',
                    'source' => 'Marketing CTA source tag',
                    'requested_at' => 'Formatted request timestamp (PHT)',
                    'expires_hours' => 'Activation link TTL in hours',
                    'app_name' => 'Application brand name',
                ],
                sampleVariables: [
                    'applicant_name' => 'Maria Santos',
                    'applicant_email' => 'maria@santosstudio.ph',
                    'business_name' => 'Santos Studio',
                    'plan' => 'All-Inclusive Plan',
                    'source' => 'Pricing Hero CTA',
                    'requested_at' => 'Dec 28, 2026 9:15 AM PHT',
                    'expires_hours' => '24',
                    'app_name' => $appName,
                ],
                defaultSubject: 'New Folix Trial Request — {{ business_name }}',
                defaultGreeting: 'New trial request',
                defaultBodyMarkdown: "Someone just requested a free trial for **{{ business_name }}**.\n\n- **Name:** {{ applicant_name }}\n- **Email:** {{ applicant_email }}\n- **Business:** {{ business_name }}\n- **Plan:** {{ plan }}\n- **Source:** {{ source }}\n- **Requested:** {{ requested_at }}\n\nReply directly to this email to reach {{ applicant_name }}.",
                defaultCtaLabel: null,
                defaultFooterMarkdown: "They've been sent a {{ expires_hours }}-hour activation link. You'll get a short follow-up email if they set their password and launch their workspace.",
                replyToPreview: 'Applicant email',
            ),
            new EmailTemplateDefinition(
                key: 'trial.activated_notification',
                name: 'Trial Activated Alert',
                category: 'Internal Alerts',
                description: 'Fires when an applicant clicks their activation link, sets a password, and enters their new workspace.',
                recipientType: 'Founder / Admin',
                isRequired: false,
                hasCta: false,
                allowedVariables: [
                    'owner_name' => 'Workspace owner name',
                    'owner_email' => 'Workspace owner email',
                    'business_name' => 'Workspace business name',
                    'plan' => 'Selected plan or interest',
                    'source' => 'Marketing CTA source tag',
                    'activated_at' => 'Formatted activation timestamp (PHT)',
                    'app_name' => 'Application brand name',
                ],
                sampleVariables: [
                    'owner_name' => 'Maria Santos',
                    'owner_email' => 'maria@santosstudio.ph',
                    'business_name' => 'Santos Studio',
                    'plan' => 'All-Inclusive Plan',
                    'source' => 'Pricing Hero CTA',
                    'activated_at' => 'Dec 28, 2026 9:22 AM PHT',
                    'app_name' => $appName,
                ],
                defaultSubject: 'Folix Trial Activated — {{ business_name }}',
                defaultGreeting: 'Trial activated',
                defaultBodyMarkdown: "**{{ owner_name }}** just set their password and launched the **{{ business_name }}** workspace.\n\n- **Owner:** {{ owner_name }}\n- **Email:** {{ owner_email }}\n- **Business:** {{ business_name }}\n- **Plan:** {{ plan }}\n- **Source:** {{ source }}\n- **Activated:** {{ activated_at }}",
                defaultCtaLabel: null,
                defaultFooterMarkdown: 'Reply directly to this email to welcome them or offer help with setup.',
                replyToPreview: 'Owner email',
            ),
            new EmailTemplateDefinition(
                key: 'onboarding.owner_workspace_invitation',
                name: 'Admin-Provisioned Owner Invite',
                category: 'Onboarding & Trials',
                description: 'Fires when a Super Admin manually provisions a workspace or resends temporary owner credentials from /admin.',
                recipientType: 'Workspace Owner',
                isRequired: true,
                hasCta: true,
                allowedVariables: [
                    'owner_name' => 'Owner full name',
                    'organization_name' => 'Provisioned workspace name',
                    'owner_email' => 'Owner login email',
                    'temporary_password' => 'One-time temporary password',
                    'trial_duration_days' => 'Free trial length in days',
                    'app_name' => 'Application brand name',
                ],
                sampleVariables: [
                    'owner_name' => 'Alex Reyes',
                    'organization_name' => 'Reyes Grooming Co.',
                    'owner_email' => 'alex@reyesgrooming.ph',
                    'temporary_password' => 'TempPass2026',
                    'trial_duration_days' => '30',
                    'app_name' => $appName,
                ],
                defaultSubject: 'Your {{ organization_name }} workspace on {{ app_name }} is ready',
                defaultGreeting: 'Welcome to {{ app_name }}, {{ owner_name }}',
                defaultBodyMarkdown: "Your workspace **{{ organization_name }}** has been created and is ready for initial setup.\n\n**Sign-in details:**\n- **Email:** {{ owner_email }}\n- **Temporary Password:** `{{ temporary_password }}`\n\nYour **{{ trial_duration_days }}-day free trial** will begin when you click **Start {{ trial_duration_days }}-Day Free Trial** inside the setup screen.\n\nFor security, you will be asked to set a new password when you sign in.",
                defaultCtaLabel: 'Sign In & Set Up Workspace',
                defaultFooterMarkdown: "If you were not expecting this email, you can safely ignore it.\n\nThanks,\n{{ app_name }}",
                sampleActionUrl: "{$appUrl}/login",
                supportsOrgLogo: true,
            ),
            new EmailTemplateDefinition(
                key: 'team.organization_invitation',
                name: 'Team Member Invitation',
                category: 'Onboarding & Trials',
                description: 'Fires when a workspace owner invites a new staff member or co-owner to join their organization.',
                recipientType: 'Invited Team Member',
                isRequired: true,
                hasCta: true,
                allowedVariables: [
                    'organization_name' => 'Workspace name',
                    'role_label' => 'Assigned workspace role',
                    'inviter_name' => 'Person who sent the invite',
                    'expires_at' => 'Formatted expiry timestamp',
                    'app_name' => 'Application brand name',
                ],
                sampleVariables: [
                    'organization_name' => 'Santos Studio',
                    'role_label' => 'Staff',
                    'inviter_name' => 'Maria Santos',
                    'expires_at' => 'Jan 4, 2027 5:00 PM',
                    'app_name' => $appName,
                ],
                defaultSubject: 'Invitation to join {{ organization_name }}',
                defaultGreeting: 'You have been invited',
                defaultBodyMarkdown: '{{ inviter_name }} invited you to join **{{ organization_name }}** as **{{ role_label }}**.',
                defaultCtaLabel: 'Accept Invitation',
                defaultFooterMarkdown: 'This single-use link expires on {{ expires_at }}.',
                sampleActionUrl: "{$appUrl}/invites/sample-invite-token",
                supportsOrgLogo: true,
            ),
            new EmailTemplateDefinition(
                key: 'auth.reset_password',
                name: 'Password Reset Link',
                category: 'Authentication & Security',
                description: 'Fires when a user requests a password reset from the Forgot Password screen.',
                recipientType: 'Workspace User',
                isRequired: true,
                hasCta: true,
                allowedVariables: [
                    'name' => 'User full name',
                    'email' => 'User email address',
                    'expires_minutes' => 'Reset link lifetime in minutes',
                    'app_name' => 'Application brand name',
                ],
                sampleVariables: [
                    'name' => 'Maria Santos',
                    'email' => 'maria@santosstudio.ph',
                    'expires_minutes' => '60',
                    'app_name' => $appName,
                ],
                defaultSubject: 'Reset your {{ app_name }} password',
                defaultGreeting: 'Hello {{ name }},',
                defaultBodyMarkdown: 'You are receiving this email because we received a password reset request for your {{ app_name }} account ({{ email }}).',
                defaultCtaLabel: 'Reset Password',
                defaultFooterMarkdown: "This password reset link will expire in {{ expires_minutes }} minutes.\n\nIf you did not request a password reset, no further action is required.",
                sampleActionUrl: "{$appUrl}/reset-password/sample-token?email=maria%40santosstudio.ph",
            ),
            new EmailTemplateDefinition(
                key: 'auth.verify_email',
                name: 'Email Verification Link',
                category: 'Authentication & Security',
                description: 'Fires when an unverified user registers or requests a fresh verification link.',
                recipientType: 'Workspace User',
                isRequired: true,
                hasCta: true,
                allowedVariables: [
                    'name' => 'User full name',
                    'email' => 'User email address',
                    'app_name' => 'Application brand name',
                ],
                sampleVariables: [
                    'name' => 'Maria Santos',
                    'email' => 'maria@santosstudio.ph',
                    'app_name' => $appName,
                ],
                defaultSubject: 'Verify your email address — {{ app_name }}',
                defaultGreeting: 'Hello {{ name }},',
                defaultBodyMarkdown: 'Please click the button below to verify your email address (**{{ email }}**) and finish activating access to {{ app_name }}.',
                defaultCtaLabel: 'Verify Email Address',
                defaultFooterMarkdown: 'If you did not create an account, no further action is required.',
                sampleActionUrl: "{$appUrl}/email/verify/1/sample-hash",
            ),
            new EmailTemplateDefinition(
                key: 'alerts.trial_ending_soon',
                name: 'Trial Ending Soon Reminder',
                category: 'Workspace Alerts',
                description: 'Scheduled owner email sent at 7-day, 3-day, and 1-day milestones before a free trial expires.',
                recipientType: 'Workspace Owner',
                isRequired: false,
                hasCta: true,
                allowedVariables: [
                    'organization_name' => 'Workspace name',
                    'days_remaining' => 'Days remaining in trial',
                    'day_word' => 'Singular or plural ("day" / "days")',
                    'expiry_date' => 'Formatted expiry date',
                    'app_name' => 'Application brand name',
                ],
                sampleVariables: [
                    'organization_name' => 'Santos Studio',
                    'days_remaining' => '3',
                    'day_word' => 'days',
                    'expiry_date' => 'Dec 31, 2026',
                    'app_name' => $appName,
                ],
                defaultSubject: '[{{ organization_name }}] Trial ends in {{ days_remaining }} {{ day_word }}',
                defaultGreeting: 'Your trial ends in {{ days_remaining }} {{ day_word }}',
                defaultBodyMarkdown: "Your free trial for **{{ organization_name }}** is scheduled to end on **{{ expiry_date }}**.\n\nAll of your workspace records, history, and settings stay completely safe even if the trial expires.",
                defaultCtaLabel: 'View Workspace Details',
                defaultFooterMarkdown: 'Reach out to your {{ app_name }} administrator whenever you are ready to activate your plan.',
                sampleActionUrl: "{$appUrl}/settings/organization",
                replyToPreview: $replyTo !== '' ? $replyTo : null,
                supportsOrgLogo: true,
            ),
            new EmailTemplateDefinition(
                key: 'alerts.monthly_report_ready',
                name: 'Monthly Financial Report Ready',
                category: 'Workspace Alerts',
                description: 'Scheduled monthly summary email sent to workspace owners when the previous month closes.',
                recipientType: 'Workspace Owner',
                isRequired: false,
                hasCta: true,
                allowedVariables: [
                    'organization_name' => 'Workspace name',
                    'month_label' => 'Reporting month label',
                    'date_from' => 'Report start date',
                    'date_to' => 'Report end date',
                    'confirmed_total' => 'Formatted confirmed collections total',
                    'visit_count' => 'Number of logged visits',
                    'visit_word' => 'Singular or plural ("visit" / "visits")',
                    'app_name' => 'Application brand name',
                ],
                sampleVariables: [
                    'organization_name' => 'Santos Studio',
                    'month_label' => 'November 2026',
                    'date_from' => '2026-11-01',
                    'date_to' => '2026-11-30',
                    'confirmed_total' => '₱84,500.00',
                    'visit_count' => '112',
                    'visit_word' => 'visits',
                    'app_name' => $appName,
                ],
                defaultSubject: '[{{ organization_name }}] {{ month_label }} Monthly Report Ready',
                defaultGreeting: 'Your {{ month_label }} report is ready',
                defaultBodyMarkdown: "The monthly summary for **{{ organization_name }}** ({{ date_from }} to {{ date_to }}) is ready to review, print, or save as PDF.\n\n- **Confirmed collections:** {{ confirmed_total }}\n- **Logged visits:** {{ visit_count }} {{ visit_word }}",
                defaultCtaLabel: 'Open Monthly Report',
                defaultFooterMarkdown: 'You can adjust your alert preferences anytime in Settings → Notifications.',
                sampleActionUrl: "{$appUrl}/workspace/reports",
                supportsOrgLogo: true,
            ),
            new EmailTemplateDefinition(
                key: 'alerts.aged_pending_receivables',
                name: 'Aged Pending Receivables Alert',
                category: 'Workspace Alerts',
                description: 'Weekly owner email when pending third-party payer receivables remain open past 14 days.',
                recipientType: 'Workspace Owner',
                isRequired: false,
                hasCta: true,
                allowedVariables: [
                    'organization_name' => 'Workspace name',
                    'claim_count' => 'Count of pending claims',
                    'claim_word' => 'Singular or plural ("claim" / "claims")',
                    'total_amount' => 'Formatted total pending amount',
                    'receivables_label' => 'Org-configured receivables label',
                    'app_name' => 'Application brand name',
                ],
                sampleVariables: [
                    'organization_name' => 'Santos Studio',
                    'claim_count' => '4',
                    'claim_word' => 'claims',
                    'total_amount' => '₱12,400.00',
                    'receivables_label' => 'Payer Receivables',
                    'app_name' => $appName,
                ],
                defaultSubject: '[{{ organization_name }}] {{ claim_count }} Pending {{ receivables_label }} Over 14 Days',
                defaultGreeting: 'Aged pending {{ receivables_label }}',
                defaultBodyMarkdown: "**{{ organization_name }}** has **{{ claim_count }} pending {{ claim_word }}** totaling **{{ total_amount }}** open for more than 14 days.\n\nReview open claims in your workspace to update approval references or confirm payouts.",
                defaultCtaLabel: 'Review {{ receivables_label }}',
                defaultFooterMarkdown: 'You can manage email alerts anytime in Settings → Notifications.',
                sampleActionUrl: "{$appUrl}/workspace/receivables",
                supportsOrgLogo: true,
            ),
            new EmailTemplateDefinition(
                key: 'system.workspace_test_notification',
                name: 'Workspace Test Notification',
                category: 'System & Diagnostics',
                description: 'Fires when a workspace user clicks Send Test Notification inside Settings → Notifications.',
                recipientType: 'Workspace User',
                isRequired: false,
                hasCta: true,
                allowedVariables: [
                    'organization_name' => 'Workspace name',
                    'app_name' => 'Application brand name',
                ],
                sampleVariables: [
                    'organization_name' => 'Santos Studio',
                    'app_name' => $appName,
                ],
                defaultSubject: '[{{ organization_name }}] Test Notification',
                defaultGreeting: 'Notifications are working!',
                defaultBodyMarkdown: "This is a test notification from **{{ organization_name }}** on {{ app_name }}.\n\nBoth your in-app notification bell and email delivery are configured correctly.",
                defaultCtaLabel: 'Notification Preferences',
                defaultFooterMarkdown: "You can adjust which alerts you receive at any time in Settings → Notifications.\n\nVisit {$marketingUrl} for product updates.",
                sampleActionUrl: "{$appUrl}/settings/notifications",
                supportsOrgLogo: true,
            ),
        ];

        $indexed = [];
        foreach ($list as $definition) {
            $indexed[$definition->key] = $definition;
        }

        $this->definitionsCache = $indexed;

        return $this->definitionsCache;
    }

    public function definition(string $key): ?EmailTemplateDefinition
    {
        return $this->definitions()[$key] ?? null;
    }

    public function requireDefinition(string $key): EmailTemplateDefinition
    {
        $definition = $this->definition($key);

        if (! $definition instanceof EmailTemplateDefinition) {
            throw new NotFoundHttpException("Unknown email template key [{$key}].");
        }

        return $definition;
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listForAdmin(): array
    {
        /** @var Collection<int, EmailTemplate> $records */
        $records = EmailTemplate::query()
            ->with('updatedBy:id,name,email')
            ->get();

        /** @var array<string, EmailTemplate> $overrides */
        $overrides = [];
        foreach ($records as $record) {
            $overrides[$record->key] = $record;
        }

        $items = [];
        foreach ($this->definitions() as $definition) {
            $override = $overrides[$definition->key] ?? null;
            $items[] = $this->formatResolvedPayload($definition, $override);
        }

        return $items;
    }

    /**
     * @return array{
     *     definition: EmailTemplateDefinition,
     *     subject: string,
     *     greeting: string,
     *     body_markdown: string,
     *     cta_label: string,
     *     footer_markdown: string,
     *     logo_mode: string,
     *     is_enabled: bool,
     *     is_customized: bool,
     *     updated_at: string|null,
     *     updated_by: array{id: int, name: string, email: string}|null
     * }
     */
    public function resolve(string $key): array
    {
        $definition = $this->requireDefinition($key);
        $overrideData = $this->cachedOverride($key);

        if ($overrideData === null) {
            return [
                'definition' => $definition,
                'subject' => $definition->defaultSubject,
                'greeting' => $definition->defaultGreeting,
                'body_markdown' => $definition->defaultBodyMarkdown,
                'cta_label' => $definition->defaultCtaLabel ?? '',
                'footer_markdown' => $definition->defaultFooterMarkdown,
                'logo_mode' => $definition->defaultLogoMode,
                'is_enabled' => true,
                'is_customized' => false,
                'updated_at' => null,
                'updated_by' => null,
            ];
        }

        $logoMode = $this->normalizeLogoMode($overrideData['logo_mode'], $definition);

        return [
            'definition' => $definition,
            'subject' => $overrideData['subject'],
            'greeting' => $overrideData['greeting'],
            'body_markdown' => $overrideData['body_markdown'],
            'cta_label' => $definition->hasCta ? $overrideData['cta_label'] : '',
            'footer_markdown' => $overrideData['footer_markdown'],
            'logo_mode' => $logoMode,
            'is_enabled' => $definition->isRequired ? true : $overrideData['is_enabled'],
            'is_customized' => true,
            'updated_at' => $overrideData['updated_at'],
            'updated_by' => $overrideData['updated_by'],
        ];
    }

    public function isEnabled(string $key): bool
    {
        $definition = $this->definition($key);

        if (! $definition instanceof EmailTemplateDefinition) {
            return true;
        }

        if ($definition->isRequired) {
            return true;
        }

        return $this->resolve($key)['is_enabled'];
    }

    /**
     * @param  array<string, string|null>  $fields
     * @return list<string>
     */
    public function detectUnknownVariables(string $key, array $fields): array
    {
        $definition = $this->requireDefinition($key);
        $allowedKeys = array_keys($definition->allowedVariables);
        $unknown = [];

        $keysToScan = ['subject', 'greeting', 'body_markdown', 'cta_label', 'footer_markdown'];

        foreach ($keysToScan as $fieldKey) {
            $value = $fields[$fieldKey] ?? '';
            if ($value === '') {
                continue;
            }

            if (preg_match_all('/\{\{\s*([^}]+?)\s*\}\}/', $value, $matches) > 0) {
                foreach ($matches[1] as $rawToken) {
                    $token = trim($rawToken);
                    if (! in_array($token, $allowedKeys, true)) {
                        $unknown[$token] = true;
                    }
                }
            }
        }

        return array_keys($unknown);
    }

    /**
     * Neutralize dangerous Markdown link schemes (javascript:, vbscript:, data:).
     */
    public function sanitizeMarkdown(string $markdown): string
    {
        $sanitized = preg_replace_callback(
            '/(\[[^\]]*\]\(\s*)((?:javascript|vbscript|data)\s*:[^()]*(?:\([^()]*\)[^()]*)*)(\))/i',
            static fn (array $match): string => $match[1].'#'.$match[3],
            $markdown,
        );

        return is_string($sanitized) ? $sanitized : $markdown;
    }

    /**
     * Preserve intentional single line breaks (e.g., "Warmly,\nKenneth\nFolix")
     * using CommonMark hard-break trailing spaces outside block structures.
     */
    public function preserveLineBreaks(string $markdown): string
    {
        $normalized = str_replace(["\r\n", "\r"], "\n", $markdown);
        $lines = explode("\n", $normalized);
        $count = count($lines);

        for ($i = 0; $i < $count - 1; $i++) {
            $current = $lines[$i];
            $next = $lines[$i + 1];

            if (trim($current) === '' || trim($next) === '') {
                continue;
            }

            if ($this->isMarkdownBlockLine($current) || $this->isMarkdownBlockLine($next)) {
                continue;
            }

            if (! str_ends_with($current, '  ')) {
                $lines[$i] = rtrim($current).'  ';
            }
        }

        return implode("\n", $lines);
    }

    private function isMarkdownBlockLine(string $line): bool
    {
        $trimmed = ltrim($line);

        return preg_match('/^(#{1,6}\s|[-*+]\s|\d+\.\s|>\s?|```|---|[*]{3,}|_{3,})/', $trimmed) === 1;
    }

    /**
     * Return a raster (non-SVG) header logo URL suitable for email clients.
     */
    public function organizationEmailLogoUrl(?Organization $organization): ?string
    {
        if (! $organization instanceof Organization) {
            return null;
        }

        $organization->loadMissing('media');
        $media = $organization->getFirstMedia(Organization::MEDIA_COLLECTION_LOGO);

        if ($media === null || in_array($media->mime_type, Organization::SVG_MIMES, true)) {
            return null;
        }

        return $organization->logoHeaderUrl();
    }

    public function organizationEmailLogoUrlById(?string $organizationId): ?string
    {
        if ($organizationId === null || trim($organizationId) === '') {
            return null;
        }

        $organization = Organization::query()->with('media')->find($organizationId);

        return $this->organizationEmailLogoUrl($organization);
    }

    /**
     * @return array{headerLogoUrl: string|null, headerLogoAlt: string, headerBrandName: string}
     */
    public function resolveHeaderBranding(
        EmailTemplateDefinition $definition,
        string $logoMode,
        ?string $organizationLogoUrl = null,
        ?string $organizationName = null,
        bool $inlineFolixLogoForPreview = false,
    ): array {
        $appName = (string) config('app.name', 'Folix');
        $normalizedMode = $this->normalizeLogoMode($logoMode, $definition);

        if ($normalizedMode === self::LOGO_MODE_NONE) {
            $brandName = $definition->supportsOrgLogo && is_string($organizationName) && trim($organizationName) !== ''
                ? trim($organizationName)
                : $appName;

            return [
                'headerLogoUrl' => null,
                'headerLogoAlt' => $brandName,
                'headerBrandName' => $brandName,
            ];
        }

        if ($normalizedMode === self::LOGO_MODE_FOLIX_ICON) {
            $iconUrl = $inlineFolixLogoForPreview
                ? $this->folixIconPreviewDataUri()
                : asset('brand/folix-icon.png');

            return [
                'headerLogoUrl' => $iconUrl,
                'headerLogoAlt' => $appName,
                'headerBrandName' => $appName,
            ];
        }

        if ($normalizedMode === self::LOGO_MODE_ORGANIZATION && $definition->supportsOrgLogo) {
            if (is_string($organizationLogoUrl) && trim($organizationLogoUrl) !== '') {
                $alt = is_string($organizationName) && trim($organizationName) !== ''
                    ? trim($organizationName)
                    : $appName;

                return [
                    'headerLogoUrl' => trim($organizationLogoUrl),
                    'headerLogoAlt' => $alt,
                    'headerBrandName' => $alt,
                ];
            }
        }

        $folixUrl = $inlineFolixLogoForPreview
            ? $this->folixWordmarkPreviewDataUri()
            : asset('brand/folix-wordmark.png');

        return [
            'headerLogoUrl' => $folixUrl,
            'headerLogoAlt' => $appName,
            'headerBrandName' => $appName,
        ];
    }

    private function normalizeLogoMode(?string $logoMode, EmailTemplateDefinition $definition): string
    {
        if (! is_string($logoMode) || ! in_array($logoMode, self::LOGO_MODES, true)) {
            return $definition->defaultLogoMode;
        }

        if ($logoMode === self::LOGO_MODE_ORGANIZATION && ! $definition->supportsOrgLogo) {
            return self::LOGO_MODE_FOLIX;
        }

        return $logoMode;
    }

    private function folixWordmarkPreviewDataUri(): string
    {
        if ($this->folixWordmarkDataUri !== null) {
            return $this->folixWordmarkDataUri;
        }

        $path = public_path('brand/folix-wordmark.png');
        if (! is_file($path)) {
            return asset('brand/folix-wordmark.png');
        }

        $bytes = file_get_contents($path);
        if (! is_string($bytes) || $bytes === '') {
            return asset('brand/folix-wordmark.png');
        }

        $this->folixWordmarkDataUri = 'data:image/png;base64,'.base64_encode($bytes);

        return $this->folixWordmarkDataUri;
    }

    private function folixIconPreviewDataUri(): string
    {
        if ($this->folixIconDataUri !== null) {
            return $this->folixIconDataUri;
        }

        $path = public_path('brand/folix-icon.png');
        if (! is_file($path)) {
            return asset('brand/folix-icon.png');
        }

        $bytes = file_get_contents($path);
        if (! is_string($bytes) || $bytes === '') {
            return asset('brand/folix-icon.png');
        }

        $this->folixIconDataUri = 'data:image/png;base64,'.base64_encode($bytes);

        return $this->folixIconDataUri;
    }

    private function previewFontFaceStyleTag(): string
    {
        if ($this->previewFontFaceStyle !== null) {
            return $this->previewFontFaceStyle;
        }

        $rules = [];
        foreach ([400, 500, 600] as $weight) {
            $path = public_path("brand/fonts/instrument-sans-{$weight}.woff2");
            if (! is_file($path)) {
                continue;
            }
            $bytes = file_get_contents($path);
            if (! is_string($bytes) || $bytes === '') {
                continue;
            }
            $dataUri = 'data:font/woff2;base64,'.base64_encode($bytes);
            $rules[] = "@font-face{font-family:'Instrument Sans';font-style:normal;font-weight:{$weight};font-display:swap;src:url('{$dataUri}') format('woff2');}";
        }

        $this->previewFontFaceStyle = $rules !== []
            ? '<style id="folix-email-fonts">'.implode('', $rules).'</style>'
            : '';

        return $this->previewFontFaceStyle;
    }

    private function sampleBusinessLogoDataUri(string $businessName): string
    {
        $label = htmlspecialchars($businessName !== '' ? $businessName : 'Sample Business', ENT_QUOTES | ENT_XML1, 'UTF-8');
        $svg = <<<SVG
<svg xmlns="http://www.w3.org/2000/svg" width="220" height="44" viewBox="0 0 220 44">
  <rect x="2" y="4" width="36" height="36" rx="10" fill="#00a76f"/>
  <path d="M13 22l5 5 10-10" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="48" y="28" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#18181b">{$label}</text>
</svg>
SVG;

        return 'data:image/svg+xml;base64,'.base64_encode($svg);
    }

    /**
     * Replace only whitelisted {{ variable }} tokens with caller-provided strings.
     *
     * @param  array<string, string|int|float|null>  $variables
     * @param  list<string>  $allowedKeys
     */
    public function interpolate(string $text, array $variables, array $allowedKeys): string
    {
        $result = preg_replace_callback(
            '/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/',
            static function (array $matches) use ($variables, $allowedKeys): string {
                $varName = $matches[1];

                if (! in_array($varName, $allowedKeys, true) || ! array_key_exists($varName, $variables)) {
                    return $matches[0];
                }

                $value = $variables[$varName];

                return $value === null ? '' : (string) $value;
            },
            $text,
        );

        return is_string($result) ? $result : $text;
    }

    /**
     * @param  array<string, string|int|float|null>  $variables
     * @param  array{subject?: string|null, greeting?: string|null, body_markdown?: string|null, cta_label?: string|null, footer_markdown?: string|null, logo_mode?: string|null}|null  $overrideDraft
     * @return array{
     *     subject: string,
     *     greeting: string,
     *     body_markdown: string,
     *     cta_label: string,
     *     footer_markdown: string,
     *     logo_mode: string,
     *     action_url: string|null,
     *     view_data: array{greeting: string, bodyMarkdown: string, ctaLabel: string, footerMarkdown: string, actionUrl: string|null, headerLogoUrl: string|null, headerLogoAlt: string, headerBrandName: string}
     * }
     */
    public function render(
        string $key,
        array $variables,
        ?string $actionUrl = null,
        ?array $overrideDraft = null,
        ?string $organizationLogoUrl = null,
        ?string $organizationName = null,
        bool $inlineFolixLogoForPreview = false,
    ): array {
        $resolved = $this->resolve($key);
        $definition = $resolved['definition'];
        $allowedKeys = array_keys($definition->allowedVariables);

        $rawSubject = $overrideDraft !== null && array_key_exists('subject', $overrideDraft)
            ? (string) ($overrideDraft['subject'] ?? '')
            : $resolved['subject'];
        $rawGreeting = $overrideDraft !== null && array_key_exists('greeting', $overrideDraft)
            ? (string) ($overrideDraft['greeting'] ?? '')
            : $resolved['greeting'];
        $rawBody = $overrideDraft !== null && array_key_exists('body_markdown', $overrideDraft)
            ? (string) ($overrideDraft['body_markdown'] ?? '')
            : $resolved['body_markdown'];
        $rawCtaLabel = $overrideDraft !== null && array_key_exists('cta_label', $overrideDraft)
            ? (string) ($overrideDraft['cta_label'] ?? '')
            : $resolved['cta_label'];
        $rawFooter = $overrideDraft !== null && array_key_exists('footer_markdown', $overrideDraft)
            ? (string) ($overrideDraft['footer_markdown'] ?? '')
            : $resolved['footer_markdown'];
        $rawLogoMode = $overrideDraft !== null && array_key_exists('logo_mode', $overrideDraft)
            ? $overrideDraft['logo_mode']
            : $resolved['logo_mode'];

        $logoMode = $this->normalizeLogoMode($rawLogoMode, $definition);
        $subject = trim(preg_replace('/\s+/', ' ', $this->interpolate($rawSubject, $variables, $allowedKeys)) ?? '');
        $greeting = trim($this->interpolate($rawGreeting, $variables, $allowedKeys));
        $bodyMarkdown = $this->preserveLineBreaks($this->sanitizeMarkdown(trim($this->interpolate($rawBody, $variables, $allowedKeys))));
        $ctaLabel = $definition->hasCta
            ? trim($this->interpolate($rawCtaLabel, $variables, $allowedKeys))
            : '';
        $footerMarkdown = $this->preserveLineBreaks($this->sanitizeMarkdown(trim($this->interpolate($rawFooter, $variables, $allowedKeys))));
        $resolvedActionUrl = $definition->hasCta ? $actionUrl : null;
        $branding = $this->resolveHeaderBranding(
            definition: $definition,
            logoMode: $logoMode,
            organizationLogoUrl: $organizationLogoUrl,
            organizationName: $organizationName,
            inlineFolixLogoForPreview: $inlineFolixLogoForPreview,
        );

        return [
            'subject' => $subject !== '' ? $subject : $definition->defaultSubject,
            'greeting' => $greeting,
            'body_markdown' => $bodyMarkdown,
            'cta_label' => $ctaLabel,
            'footer_markdown' => $footerMarkdown,
            'logo_mode' => $logoMode,
            'action_url' => $resolvedActionUrl,
            'view_data' => [
                'greeting' => $greeting,
                'bodyMarkdown' => $bodyMarkdown,
                'ctaLabel' => $ctaLabel,
                'footerMarkdown' => $footerMarkdown,
                'actionUrl' => $resolvedActionUrl,
                'headerLogoUrl' => $branding['headerLogoUrl'],
                'headerLogoAlt' => $branding['headerLogoAlt'],
                'headerBrandName' => $branding['headerBrandName'],
            ],
        ];
    }

    /**
     * @param  array{subject?: string|null, greeting?: string|null, body_markdown?: string|null, cta_label?: string|null, footer_markdown?: string|null, logo_mode?: string|null}|null  $overrideDraft
     * @return array{subject: string, html: string, unknown_variables: list<string>, logo_mode: string, logo_fallback_active: bool}
     */
    public function renderHtmlPreview(
        string $key,
        ?array $overrideDraft = null,
        bool $simulateBusinessLogo = true,
    ): array {
        $definition = $this->requireDefinition($key);
        $resolved = $this->resolve($key);

        $fieldsToInspect = [
            'subject' => $overrideDraft !== null && array_key_exists('subject', $overrideDraft)
                ? (string) ($overrideDraft['subject'] ?? '')
                : $resolved['subject'],
            'greeting' => $overrideDraft !== null && array_key_exists('greeting', $overrideDraft)
                ? (string) ($overrideDraft['greeting'] ?? '')
                : $resolved['greeting'],
            'body_markdown' => $overrideDraft !== null && array_key_exists('body_markdown', $overrideDraft)
                ? (string) ($overrideDraft['body_markdown'] ?? '')
                : $resolved['body_markdown'],
            'cta_label' => $overrideDraft !== null && array_key_exists('cta_label', $overrideDraft)
                ? (string) ($overrideDraft['cta_label'] ?? '')
                : $resolved['cta_label'],
            'footer_markdown' => $overrideDraft !== null && array_key_exists('footer_markdown', $overrideDraft)
                ? (string) ($overrideDraft['footer_markdown'] ?? '')
                : $resolved['footer_markdown'],
            'logo_mode' => $overrideDraft !== null && array_key_exists('logo_mode', $overrideDraft)
                ? $overrideDraft['logo_mode']
                : $resolved['logo_mode'],
        ];

        $logoMode = $this->normalizeLogoMode($fieldsToInspect['logo_mode'], $definition);
        $sampleOrgName = $definition->sampleVariables['organization_name']
            ?? $definition->sampleVariables['business_name']
            ?? (string) config('app.name', 'Folix');
        $simulatedLogoUrl = ($logoMode === self::LOGO_MODE_ORGANIZATION && $definition->supportsOrgLogo && $simulateBusinessLogo)
            ? $this->sampleBusinessLogoDataUri($sampleOrgName)
            : null;

        $rendered = $this->render(
            key: $key,
            variables: $definition->sampleVariables,
            actionUrl: $definition->sampleActionUrl,
            overrideDraft: $fieldsToInspect,
            organizationLogoUrl: $simulatedLogoUrl,
            organizationName: $sampleOrgName,
            inlineFolixLogoForPreview: true,
        );

        $html = app(Markdown::class)
            ->render('emails.managed-markdown', $rendered['view_data'])
            ->toHtml();

        // Swap self-hosted font URLs for base64 data URIs inside the sandboxed preview iframe only.
        $previewFonts = $this->previewFontFaceStyleTag();
        if ($previewFonts !== '') {
            $replaced = preg_replace('/<style\s+id="folix-email-fonts">.*?<\/style>/s', $previewFonts, $html);
            if (is_string($replaced)) {
                $html = $replaced;
            }
        }

        // Inject sleek scrollbar styling strictly in the live preview iframe (never in sent emails).
        $scrollbarStyle = '<style>html,body{scrollbar-width:thin;scrollbar-color:rgba(100,116,139,0.45) transparent;}::-webkit-scrollbar{width:6px;height:6px;}::-webkit-scrollbar-track{background:transparent;}::-webkit-scrollbar-thumb{background-color:rgba(100,116,139,0.45);border-radius:9999px;}::-webkit-scrollbar-thumb:hover{background-color:rgba(71,85,105,0.65);}</style>';
        $html = str_contains($html, '</head>')
            ? str_replace('</head>', $scrollbarStyle.'</head>', $html)
            : $scrollbarStyle.$html;

        return [
            'subject' => $rendered['subject'],
            'html' => $html,
            'unknown_variables' => $this->detectUnknownVariables($key, $fieldsToInspect),
            'logo_mode' => $rendered['logo_mode'],
            'logo_fallback_active' => $logoMode === self::LOGO_MODE_ORGANIZATION && $definition->supportsOrgLogo && ! $simulateBusinessLogo,
        ];
    }

    /**
     * @param  array<string, string|int|float|null>  $variables
     */
    public function buildMailMessage(
        string $key,
        array $variables,
        ?string $actionUrl = null,
        ?string $organizationLogoUrl = null,
        ?string $organizationName = null,
    ): MailMessage {
        $rendered = $this->render(
            key: $key,
            variables: $variables,
            actionUrl: $actionUrl,
            organizationLogoUrl: $organizationLogoUrl,
            organizationName: $organizationName,
        );

        return (new MailMessage)
            ->subject($rendered['subject'])
            ->markdown('emails.managed-markdown', $rendered['view_data']);
    }

    /**
     * @param  array{subject: string, greeting?: string|null, body_markdown: string, cta_label?: string|null, footer_markdown?: string|null, logo_mode?: string|null, is_enabled: bool}  $data
     */
    public function save(string $key, array $data, User $actor): EmailTemplate
    {
        $definition = $this->requireDefinition($key);

        $greeting = isset($data['greeting']) && trim($data['greeting']) !== ''
            ? trim($data['greeting'])
            : null;
        $ctaLabel = $definition->hasCta && isset($data['cta_label']) && trim($data['cta_label']) !== ''
            ? trim($data['cta_label'])
            : null;
        $footerMarkdown = isset($data['footer_markdown']) && trim($data['footer_markdown']) !== ''
            ? trim($data['footer_markdown'])
            : null;
        $logoMode = $this->normalizeLogoMode($data['logo_mode'] ?? null, $definition);
        $isEnabled = $definition->isRequired ? true : (bool) $data['is_enabled'];

        $template = EmailTemplate::query()->updateOrCreate(
            ['key' => $key],
            [
                'subject' => trim($data['subject']),
                'greeting' => $greeting,
                'body_markdown' => trim($data['body_markdown']),
                'cta_label' => $ctaLabel,
                'footer_markdown' => $footerMarkdown,
                'logo_mode' => $logoMode,
                'is_enabled' => $isEnabled,
                'updated_by_user_id' => $actor->id,
            ],
        );

        $this->forgetCache($key);

        AuditLog::record(
            'email_template',
            'updated',
            "Updated email template {$definition->name} ({$key}).",
            $template,
            [
                'template_key' => $key,
                'logo_mode' => $logoMode,
                'is_enabled' => $isEnabled,
            ],
            causer: $actor,
        );

        return $template;
    }

    public function reset(string $key, User $actor): void
    {
        $definition = $this->requireDefinition($key);

        $template = EmailTemplate::query()->where('key', $key)->first();
        if ($template instanceof EmailTemplate) {
            AuditLog::record(
                'email_template',
                'reset',
                "Reset email template {$definition->name} ({$key}) to defaults.",
                $template,
                ['template_key' => $key],
                causer: $actor,
            );

            $template->delete();
        }

        $this->forgetCache($key);
    }

    public function forgetCache(string $key): void
    {
        Cache::forget($this->cacheKey($key));
    }

    private function cacheKey(string $key): string
    {
        return "email_template:{$key}";
    }

    /**
     * @return array{
     *     subject: string,
     *     greeting: string,
     *     body_markdown: string,
     *     cta_label: string,
     *     footer_markdown: string,
     *     logo_mode: string,
     *     is_enabled: bool,
     *     updated_at: string|null,
     *     updated_by: array{id: int, name: string, email: string}|null
     * }|null
     */
    private function cachedOverride(string $key): ?array
    {
        /** @var array{subject: string, greeting: string, body_markdown: string, cta_label: string, footer_markdown: string, logo_mode: string, is_enabled: bool, updated_at: string|null, updated_by: array{id: int, name: string, email: string}|null}|null $cached */
        $cached = Cache::remember(
            $this->cacheKey($key),
            self::CACHE_TTL_SECONDS,
            static function () use ($key): ?array {
                if (! Schema::hasTable('email_templates')) {
                    return null;
                }

                $record = EmailTemplate::query()
                    ->with('updatedBy:id,name,email')
                    ->where('key', $key)
                    ->first();

                if (! $record instanceof EmailTemplate) {
                    return null;
                }

                $updatedBy = $record->updatedBy;

                return [
                    'subject' => $record->subject,
                    'greeting' => $record->greeting ?? '',
                    'body_markdown' => $record->body_markdown,
                    'cta_label' => $record->cta_label ?? '',
                    'footer_markdown' => $record->footer_markdown ?? '',
                    'logo_mode' => $record->logo_mode !== ''
                        ? $record->logo_mode
                        : self::LOGO_MODE_FOLIX,
                    'is_enabled' => (bool) $record->is_enabled,
                    'updated_at' => $record->updated_at?->toIso8601String(),
                    'updated_by' => $updatedBy instanceof User ? [
                        'id' => $updatedBy->id,
                        'name' => $updatedBy->name,
                        'email' => $updatedBy->email,
                    ] : null,
                ];
            },
        );

        return $cached;
    }

    /**
     * @return array<string, mixed>
     */
    private function formatResolvedPayload(EmailTemplateDefinition $definition, ?EmailTemplate $override): array
    {
        $base = $definition->toArray();
        $updatedBy = $override?->updatedBy;

        $base['subject'] = $override instanceof EmailTemplate ? $override->subject : $definition->defaultSubject;
        $base['greeting'] = $override instanceof EmailTemplate ? ($override->greeting ?? '') : $definition->defaultGreeting;
        $base['body_markdown'] = $override instanceof EmailTemplate ? $override->body_markdown : $definition->defaultBodyMarkdown;
        $base['cta_label'] = $definition->hasCta
            ? ($override instanceof EmailTemplate ? ($override->cta_label ?? '') : ($definition->defaultCtaLabel ?? ''))
            : '';
        $base['footer_markdown'] = $override instanceof EmailTemplate
            ? ($override->footer_markdown ?? '')
            : $definition->defaultFooterMarkdown;
        $base['logo_mode'] = $override instanceof EmailTemplate
            ? $this->normalizeLogoMode($override->logo_mode, $definition)
            : $definition->defaultLogoMode;
        $base['is_enabled'] = $definition->isRequired
            ? true
            : ($override instanceof EmailTemplate ? (bool) $override->is_enabled : true);
        $base['isCustomized'] = $override instanceof EmailTemplate;
        $base['updatedAt'] = $override?->updated_at?->toIso8601String();
        $base['updatedBy'] = $updatedBy instanceof User ? [
            'id' => $updatedBy->id,
            'name' => $updatedBy->name,
            'email' => $updatedBy->email,
        ] : null;

        return $base;
    }
}
