<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Cross-Origin Resource Sharing (CORS) Configuration
    |--------------------------------------------------------------------------
    |
    | Permits Folix Desktop (Tauri WebView) origins to communicate with the
    | stateless Bearer-token API without CSRF cookie dependencies.
    |
    */

    'paths' => ['api/v1/desktop/*', 'api/user'],

    'allowed_methods' => ['*'],

    'allowed_origins' => [
        'tauri://localhost',
        'http://tauri.localhost',
        'https://tauri.localhost',
        'http://localhost:1420',
        'http://127.0.0.1:1420',
    ],

    'allowed_origins_patterns' => [],

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    'max_age' => 0,

    'supports_credentials' => false,

];
