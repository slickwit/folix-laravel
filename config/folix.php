<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Signature Storage Disk
    |--------------------------------------------------------------------------
    |
    | Private filesystem disk used to store and stream signed intake images.
    | Defaults to "local" (storage/app/private). Set to "s3" (or a configured
    | Cloudflare R2 disk) in cloud deployments.
    |
    */
    'signatures_disk' => env('FOLIX_SIGNATURES_DISK', 'local'),

    /*
    |--------------------------------------------------------------------------
    | Private Media Storage Disk
    |--------------------------------------------------------------------------
    |
    | Private filesystem disk used by spatie/laravel-medialibrary for client
    | attachments and other tenant documents. Never point this at "public".
    |
    */
    'media_disk' => env('FOLIX_MEDIA_DISK', env('FOLIX_SIGNATURES_DISK', 'local')),

    /*
    |--------------------------------------------------------------------------
    | Public Organization Logo Disk
    |--------------------------------------------------------------------------
    |
    | Public filesystem disk used for organization logos rendered on public
    | intake forms, QR sheets, and printed summaries. Keep separate from the
    | private signatures/attachments disk.
    |
    */
    'logos_disk' => env('FOLIX_LOGOS_DISK', 'public'),

    /*
    |--------------------------------------------------------------------------
    | Public Registration
    |--------------------------------------------------------------------------
    |
    | Controls whether the public /register route is enabled. Set to false on
    | pilot or production deployments to prevent strangers from creating users.
    |
    */
    'allow_registration' => filter_var(env('FOLIX_ALLOW_REGISTRATION', true), FILTER_VALIDATE_BOOLEAN),

    /*
    |--------------------------------------------------------------------------
    | Support Contact Email
    |--------------------------------------------------------------------------
    |
    | Contact email displayed in add-on upgrade / access request dialogs.
    |
    */
    'support_email' => env('FOLIX_SUPPORT_EMAIL', env('MAIL_FROM_ADDRESS', 'support@folix.app')),

    /*
    |--------------------------------------------------------------------------
    | Self-Serve Free Trial Signup
    |--------------------------------------------------------------------------
    |
    | Settings for the public trial request API (CORS allowlist, founder
    | notification emails, reply-to headers, and activation link TTL).
    |
    */
    'trial' => [
        'allowed_origins' => array_values(array_unique(array_filter(array_map(
            static fn (string $origin): string => rtrim(strtolower(trim($origin)), '/'),
            explode(',', (string) env(
                'TRIAL_ALLOWED_ORIGINS',
                env('APP_ENV', 'production') === 'local'
                    ? 'https://folixdesk.com,https://www.folixdesk.com,http://localhost:4321,http://127.0.0.1:4321'
                    : 'https://folixdesk.com,https://www.folixdesk.com',
            )),
        )))),
        'notification_email' => env('TRIAL_NOTIFICATION_EMAIL', 'kenneth@folixdesk.com'),
        'reply_to_address' => env('MAIL_REPLY_TO_ADDRESS', 'kenneth@folixdesk.com'),
        'reply_to_name' => env('MAIL_REPLY_TO_NAME', 'Kenneth from Folix'),
        'token_ttl_hours' => max(1, (int) env('TRIAL_TOKEN_TTL_HOURS', 24)),
        'default_duration_days' => max(7, (int) env('TRIAL_DEFAULT_DURATION_DAYS', 30)),
        'marketing_url' => rtrim((string) env('FOLIX_MARKETING_URL', 'https://folixdesk.com'), '/'),
    ],
];
