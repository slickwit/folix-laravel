<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>{{ $summary['organization']['name'] }} — {{ $summary['service']['title'] }}</title>
</head>
<body style="margin:0;padding:24px;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.5;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
        <div style="padding:24px 28px;border-bottom:1px solid #e2e8f0;background:#ffffff;">
            <h1 style="margin:0;font-size:20px;color:#0f172a;">{{ $summary['organization']['name'] }}</h1>
            @if(!empty($summary['organization']['slogan']))
                <p style="margin:4px 0 0;font-size:13px;color:#475569;font-style:italic;">{{ $summary['organization']['slogan'] }}</p>
            @endif
            @php
                $contactLine = collect([
                    $summary['organization']['address'] ?? null,
                    $summary['organization']['phone'] ?? null,
                    $summary['organization']['contact_email'] ?? null,
                ])->filter()->implode(' · ');
            @endphp
            @if($contactLine !== '')
                <p style="margin:6px 0 0;font-size:12px;color:#64748b;">{{ $contactLine }}</p>
            @endif
        </div>

        <div style="padding:24px 28px;">
            <p style="margin:0 0 16px;font-size:14px;color:#334155;">
                Hi {{ $summary['client']['name'] }},
            </p>

            @if(!empty($summary['custom_message']))
                <p style="margin:0 0 16px;padding:12px 14px;background:#f1f5f9;border-radius:8px;font-size:14px;color:#0f172a;">
                    {{ $summary['custom_message'] }}
                </p>
            @endif

            <div style="border:1px solid #e2e8f0;border-radius:10px;padding:16px 18px;margin-bottom:18px;">
                <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;font-weight:600;">Visit Summary</p>
                <p style="margin:0;font-size:16px;font-weight:600;color:#0f172a;">{{ $summary['service']['title'] }}</p>
                <p style="margin:4px 0 0;font-size:13px;color:#475569;">
                    {{ $summary['service']['occurred_at_formatted'] }} ({{ $summary['timezone'] }})
                    @if(!empty($summary['service']['provider_name']))
                        · {{ $summary['service']['provider_name'] }}
                    @endif
                </p>

                @if(!empty($summary['service']['summary']))
                    <p style="margin:12px 0 0;font-size:14px;color:#0f172a;">{{ $summary['service']['summary'] }}</p>
                @endif

                @if(!empty($summary['service']['detailed_notes']))
                    <div style="margin:12px 0 0;padding-top:12px;border-top:1px dashed #cbd5e1;">
                        <p style="margin:0 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;font-weight:600;">Detailed Notes</p>
                        <p style="margin:0;font-size:13px;color:#334155;white-space:pre-line;">{{ $summary['service']['detailed_notes'] }}</p>
                    </div>
                @endif
            </div>

            <div style="border:1px solid #e2e8f0;border-radius:10px;padding:16px 18px;margin-bottom:18px;">
                <p style="margin:0 0 10px;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;font-weight:600;">Payment Summary</p>
                <table style="width:100%;border-collapse:collapse;font-size:13px;">
                    <tr>
                        <td style="padding:3px 0;color:#475569;">Billed Amount</td>
                        <td style="padding:3px 0;text-align:right;font-weight:600;color:#0f172a;">{{ $summary['billing']['billed_formatted'] }}</td>
                    </tr>
                    <tr>
                        <td style="padding:3px 0;color:#475569;">Confirmed Paid</td>
                        <td style="padding:3px 0;text-align:right;font-weight:600;color:#047857;">{{ $summary['billing']['confirmed_paid_formatted'] }}</td>
                    </tr>
                    @if($summary['billing']['pending_paid_minor'] > 0)
                        <tr>
                            <td style="padding:3px 0;color:#475569;">Pending Confirmation</td>
                            <td style="padding:3px 0;text-align:right;font-weight:600;color:#b45309;">{{ $summary['billing']['pending_paid_formatted'] }}</td>
                        </tr>
                    @endif
                    <tr>
                        <td style="padding:6px 0 0;border-top:1px solid #e2e8f0;font-weight:600;color:#0f172a;">Remaining Balance</td>
                        <td style="padding:6px 0 0;border-top:1px solid #e2e8f0;text-align:right;font-weight:700;color:#0f172a;">{{ $summary['billing']['remaining_balance_formatted'] }}</td>
                    </tr>
                </table>
            </div>

            @if(!empty($summary['follow_up']['date']))
                <div style="border:1px solid #bae6fd;background:#f0f9ff;border-radius:10px;padding:12px 16px;font-size:13px;color:#0c4a6e;">
                    <strong>Next Follow-Up:</strong> {{ $summary['follow_up']['date'] }}
                    @if(!empty($summary['follow_up']['note']))
                        — {{ $summary['follow_up']['note'] }}
                    @endif
                </div>
            @endif
        </div>

        <div style="padding:14px 28px;border-top:1px solid #e2e8f0;background:#f8fafc;font-size:11px;color:#64748b;text-align:center;">
            Service &amp; Payment Summary — Not an Official Receipt
        </div>
    </div>
</body>
</html>
