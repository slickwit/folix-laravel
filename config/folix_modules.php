<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Default Modules for Newly Provisioned Workspaces (including Free Trials)
    |--------------------------------------------------------------------------
    |
    | Retail Inventory & Counter Checkout remain Pro Add-On tier modules so they
    | can be locked later simply by removing them here (for new signups) and/or
    | revoking entitlements per organization in Super Admin.
    |
    */
    'default_entitled_addons' => [
        'retail_inventory',
        'counter_checkout',
    ],

    'default_enabled_modules' => [
        'communication_log',
        'retail_inventory',
        'counter_checkout',
    ],

    /*
    |--------------------------------------------------------------------------
    | Folix Module Registry (Single Source of Truth)
    |--------------------------------------------------------------------------
    |
    | Defines every toggleable module across Included (base plan) and Pro
    | Add-On (plan-gated) tiers. Existing keys ("dental", "third_party_payers")
    | must never be renamed to preserve database rows and Desktop Sync API v1.
    |
    */
    'modules' => [
        'dental' => [
            'key' => 'dental',
            'name' => 'Dental FDI Charting & Clinical Fields',
            'tagline' => 'Tooth charting, surfaces, medical alerts, and HMO metadata.',
            'description' => 'Enable interactive Adult & Pediatric FDI tooth charts, tooth surfaces, chairside findings, and dental medical history fields across client profiles and visit records.',
            'industry_hint' => 'Best for Dental Clinics',
            'highlights' => [
                'Interactive FDI Adult (11–48) & Pediatric tooth chart',
                'Tooth surface tags & chairside clinical findings',
                'Dental allergy, medical condition & HMO metadata',
            ],
            'icon' => 'stethoscope',
            'tier' => 'included',
            'tier_badge' => 'Included',
            'availability' => 'available',
            'requires' => [],
        ],

        'third_party_payers' => [
            'key' => 'third_party_payers',
            'name' => 'HMO & Third-Party Payer Receivables',
            'tagline' => 'Track HMO / corporate claims, LOA numbers, and batch payouts.',
            'description' => 'Record third-party payer claims, monitor pending receivables aging by payer, update LOA / approval codes, and confirm batch remittances.',
            'industry_hint' => 'Best for Clinics & Corporate Billing',
            'highlights' => [
                'Payer rollup cards & aging tracker (7d / 30d+)',
                'Inline LOA / approval reference updates',
                'Batch payout confirmation with 15-minute Undo',
            ],
            'icon' => 'building',
            'tier' => 'included',
            'tier_badge' => 'Included',
            'availability' => 'available',
            'requires' => [],
        ],

        'communication_log' => [
            'key' => 'communication_log',
            'name' => 'Sent Mail & Messages',
            'tagline' => 'Read-only outbox for reminders, summaries, receipts, and failures.',
            'description' => 'Inspect every outgoing email and outreach message sent by your workspace in a searchable 3-pane outbox, monitor delivery failures, and safely resend eligible non-sensitive emails.',
            'industry_hint' => 'Best for Any Service Business',
            'highlights' => [
                'Searchable 3-pane outbox with Desktop & Mobile previews',
                'Delivery failure tracking & safe non-sensitive resends',
                'Automatic token redaction & 90-day body retention',
            ],
            'icon' => 'mail',
            'tier' => 'included',
            'tier_badge' => 'Included',
            'availability' => 'available',
            'requires' => [],
        ],

        'retail_inventory' => [
            'key' => 'retail_inventory',
            'name' => 'Retail Inventory & Stock Ledger',
            'tagline' => 'SKU & barcode product catalog with append-only stock tracking.',
            'description' => 'Manage retail products alongside services with SKU/barcode lookup, append-only stock-in and adjustment ledger entries, and automatic low-stock alerts.',
            'industry_hint' => 'Best for Salons, Spas, Pet Shops & Clinics',
            'highlights' => [
                'SKU & barcode product catalog with cost and retail pricing',
                'Append-only stock-in, adjustment & shrinkage audit ledger',
                'Real-time low-stock alerts & restock thresholds',
            ],
            'icon' => 'package',
            'tier' => 'addon',
            'tier_badge' => 'Pro Add-On',
            'availability' => 'available',
            'requires' => [],
        ],

        'counter_checkout' => [
            'key' => 'counter_checkout',
            'name' => 'Counter Checkout & Order Slips',
            'tagline' => 'Unified service + product cart with split payments and thermal slips.',
            'description' => 'Ring up services and retail products in one counter cart with split payments (Cash + GCash/Card), automatic void restocking, and A5 or 58mm/80mm order slips.',
            'industry_hint' => 'Best for Multi-Item Front Desks',
            'highlights' => [
                'Unified service + retail product counter cart',
                'Split payments across Cash, GCash, Card & HMO',
                'Void restocking & supplementary A5 / thermal order slips',
            ],
            'icon' => 'shopping-bag',
            'tier' => 'addon',
            'tier_badge' => 'Pro Add-On',
            'availability' => 'available',
            'requires' => ['retail_inventory'],
        ],

        'desktop_terminal' => [
            'key' => 'desktop_terminal',
            'name' => 'Offline Desktop Terminal',
            'tagline' => 'Standalone Windows/macOS counter app with offline SQLite sync.',
            'description' => 'Keep your front desk running even when your Wi-Fi drops, with local SQLite storage, silent 1-click ESC/POS thermal receipt printing, and cash drawer kick.',
            'industry_hint' => 'Best for High-Volume Front Desks',
            'highlights' => [
                'Offline-first Windows & macOS counter app with SQLite sync',
                'Silent 1-click 58mm / 80mm ESC/POS thermal printing',
                'Automatic cash drawer kick & provisional offline receipts',
            ],
            'icon' => 'monitor',
            'tier' => 'addon',
            'tier_badge' => 'Pro Add-On',
            'availability' => 'available',
            'requires' => [],
        ],
    ],
];
