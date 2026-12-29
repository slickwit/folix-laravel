<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Folix Owner Guidelines ({{ $docs['docs_version'] }})</title>
    <style>
        @page { margin: 18mm 14mm 18mm 14mm; }
        body {
            font-family: "DejaVu Sans", sans-serif;
            font-size: 9.5pt;
            color: #111827;
            line-height: 1.45;
            margin: 0;
        }
        .header {
            border-bottom: 2px solid #059669;
            padding-bottom: 10px;
            margin-bottom: 16px;
        }
        .brand {
            font-size: 16pt;
            font-weight: bold;
            color: #065f46;
            margin: 0 0 2px 0;
        }
        .subtitle {
            font-size: 9pt;
            color: #4b5563;
            margin: 0;
        }
        .meta {
            font-size: 8pt;
            color: #6b7280;
            margin-top: 4px;
        }
        h2 {
            font-size: 12pt;
            color: #065f46;
            border-bottom: 1px solid #d1d5db;
            padding-bottom: 4px;
            margin: 18px 0 8px 0;
            page-break-after: avoid;
        }
        h3 {
            font-size: 10pt;
            color: #111827;
            margin: 10px 0 4px 0;
            page-break-after: avoid;
        }
        .card {
            border: 1px solid #e5e7eb;
            border-radius: 6px;
            padding: 9px 11px;
            margin-bottom: 8px;
            background: #f9fafb;
            page-break-inside: avoid;
        }
        .card p { margin: 2px 0 5px 0; }
        ul, ol { margin: 4px 0 0 0; padding-left: 18px; }
        li { margin-bottom: 3px; }
        table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 10px;
            font-size: 8.5pt;
        }
        thead { display: table-header-group; }
        tr { page-break-inside: avoid; }
        .notice {
            border: 1px solid #fcd34d;
            background: #fffbeb;
            color: #78350f;
            border-radius: 6px;
            padding: 8px 11px;
            margin-bottom: 12px;
            font-size: 8.5pt;
            page-break-inside: avoid;
        }
        .notice strong {
            color: #78350f;
        }
        th, td {
            border: 1px solid #d1d5db;
            padding: 5px 7px;
            text-align: left;
            vertical-align: top;
        }
        th {
            background: #f3f4f6;
            font-weight: bold;
            color: #111827;
        }
        .pill {
            display: inline-block;
            padding: 2px 6px;
            border-radius: 999px;
            font-size: 7.5pt;
            font-weight: bold;
            border: 1px solid #d1d5db;
            background: #f3f4f6;
            color: #374151;
        }
        .pill-success { background: #ecfdf5; border-color: #6ee7b7; color: #065f46; }
        .pill-warning { background: #fffbeb; border-color: #fcd34d; color: #92400e; }
        .pill-danger  { background: #fef2f2; border-color: #fca5a5; color: #991b1b; }
        .pill-info    { background: #eff6ff; border-color: #93c5fd; color: #1e40af; }
        .footer {
            position: fixed;
            bottom: -12mm;
            left: 0;
            right: 0;
            font-size: 7.5pt;
            color: #6b7280;
            border-top: 1px solid #e5e7eb;
            padding-top: 4px;
        }
    </style>
</head>
<body>
    <div class="footer">
        Folix Owner Guidelines ({{ $docs['docs_version'] }}) &middot; {{ $docs['organization_name'] }} &middot; Updated {{ $docs['last_updated'] }}
    </div>

    <div class="header">
        <p class="brand">Folix &mdash; Complete Owner Guidelines &amp; Operations Manual</p>
        <p class="subtitle">{{ $docs['organization_name'] }} &middot; Timezone: {{ $docs['timezone'] }}</p>
        <p class="meta">Version {{ $docs['docs_version'] }} &middot; Last updated {{ $docs['last_updated'] }}</p>
    </div>

    <div class="notice">
        <strong>BIR EOPT Supplementary Document Notice:</strong>
        Folix payment receipts and Counter Checkout printouts are supplementary Order / Acknowledgment Slips only &mdash;
        <strong>{{ $docs['eopt_notice'] ?? 'THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.' }}</strong>
        Continue issuing official BIR Sales or Service Invoices alongside Folix records.
    </div>

    <h2>1. Owner Playbook</h2>
    <div class="card">
        <ol>
            @foreach($docs['owner_checklist'] as $item)
                <li>{{ $item }}</li>
            @endforeach
        </ol>
    </div>

    <h2>2. End-to-End Daily Workflow</h2>
    @foreach($docs['workflow'] as $step)
        <div class="card">
            <h3>Step {{ $step['step'] }}: {{ $step['title'] }}</h3>
            <p style="font-size:8pt; color:#6b7280;"><strong>Where:</strong> {{ $step['page'] }} &middot; <strong>Who:</strong> {{ $step['audience'] }}</p>
            <p>{{ $step['summary'] }}</p>
            <ul>
                @foreach($step['actions'] as $action)
                    <li>{{ $action }}</li>
                @endforeach
            </ul>
        </div>
    @endforeach

    @if(!empty($docs['online_booking_workflow']))
        <h3>Online Booking Setup &amp; Daily Workflow</h3>
        @foreach($docs['online_booking_workflow'] as $section)
            <div class="card">
                <h3>{{ $section['title'] }} <span style="font-size:8pt; font-weight:normal; color:#6b7280;">({{ $section['audience'] }})</span></h3>
                <p>{{ $section['summary'] }}</p>
                <ul>
                    @foreach($section['steps'] as $obStep)
                        <li>{{ $obStep }}</li>
                    @endforeach
                </ul>
            </div>
        @endforeach
    @endif

    <h2>3. Status, Badge &amp; Warning Glossary</h2>
    @foreach($docs['status_groups'] as $group)
        <h3>{{ $group['module'] }}</h3>
        <table>
            <thead>
                <tr>
                    <th style="width:20%;">Status / Badge</th>
                    <th style="width:40%;">What It Means</th>
                    <th style="width:40%;">What To Do Next</th>
                </tr>
            </thead>
            <tbody>
                @foreach($group['items'] as $item)
                    @php
                        $pillClass = match($item['variant']) {
                            'success' => 'pill pill-success',
                            'warning' => 'pill pill-warning',
                            'danger' => 'pill pill-danger',
                            'info' => 'pill pill-info',
                            default => 'pill',
                        };
                    @endphp
                    <tr>
                        <td><span class="{{ $pillClass }}">{{ $item['label'] }}</span></td>
                        <td>{{ $item['meaning'] }}</td>
                        <td>{{ $item['next_action'] }}</td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @endforeach

    <h2>4. Complete Page-by-Page &amp; Settings Guide</h2>
    @foreach($docs['pages'] as $page)
        <div class="card">
            <h3>{{ $page['name'] }} <span style="font-size:8pt; font-weight:normal; color:#6b7280;">({{ $page['path'] }} &middot; {{ $page['access'] }})</span></h3>
            <p>{{ $page['summary'] }}</p>
            <ul>
                @foreach($page['highlights'] as $highlight)
                    <li>{{ $highlight }}</li>
                @endforeach
            </ul>
        </div>
    @endforeach

    <h2>5. Roles &amp; Permissions Matrix (Owner vs. Staff)</h2>
    <table>
        <thead>
            <tr>
                <th style="width:54%;">Capability</th>
                <th style="width:23%;">Owner</th>
                <th style="width:23%;">Staff</th>
            </tr>
        </thead>
        <tbody>
            @foreach($docs['permissions_matrix'] as $row)
                <tr>
                    <td>{{ $row['capability'] }}</td>
                    <td>{{ $row['owner'] }}</td>
                    <td>{{ $row['staff'] }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <h2>6. Complete FAQ &amp; Troubleshooting</h2>
    @foreach($docs['faqs'] as $faq)
        <div class="card">
            <h3>{{ $faq['question'] }}</h3>
            <p>{{ $faq['answer'] }}</p>
        </div>
    @endforeach

    <h2>7. Staff Quick Reference Checklist</h2>
    <div class="card">
        <ol>
            @foreach($docs['staff_checklist'] as $item)
                <li>{{ $item }}</li>
            @endforeach
        </ol>
    </div>
</body>
</html>
