<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $renderedSubject }}</title>
</head>
<body style="margin:0;padding:24px 16px;background-color:#ffffff;color:#1e293b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55;">
    <div style="max-width:600px;margin:0 auto;">
        {!! $safeHtmlBody !!}
        @if (filled($safeCtaLabel ?? null) && \App\Services\OutreachTemplateRenderer::isValidHttpUrl($safeCtaUrl ?? null))
            <div style="margin:20px 0 8px 0;">
                <a href="{{ $safeCtaUrl }}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#059669;color:#ffffff;border-radius:8px;padding:10px 18px;text-decoration:none;font-weight:600;font-size:14px;line-height:1.4;">{{ $safeCtaLabel }}</a>
            </div>
        @endif
    </div>
</body>
</html>
