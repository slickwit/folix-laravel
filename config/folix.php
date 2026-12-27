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
];
