<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <title>{{ $subjectLine }}</title>
</head>
<body style="margin: 0; padding: 24px; background-color: #f4f6f8; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #1c252e;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
        <tr>
            <td style="padding: 20px 24px; border-bottom: 1px solid #e2e8f0; background-color: #f8fafc;">
                <p style="margin: 0; font-size: 16px; font-weight: 700; color: #0f172a;">{{ $organizationName }}</p>
            </td>
        </tr>
        <tr>
            <td style="padding: 24px; font-size: 14px; line-height: 1.65; color: #334155;">
                {!! nl2br(e($messageBody)) !!}
            </td>
        </tr>
        <tr>
            <td style="padding: 16px 24px; border-top: 1px solid #e2e8f0; background-color: #f8fafc; font-size: 11px; color: #64748b; line-height: 1.5;">
                Acknowledgment Receipt &mdash; Supplementary proof of payment only. Not an Official BIR Sales/Service Invoice and not valid for claiming input tax.
            </td>
        </tr>
    </table>
</body>
</html>
