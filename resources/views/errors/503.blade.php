<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <title>Scheduled Maintenance — Folix</title>
    <style>
        :root {
            --bg: #f8fafc;
            --card: #ffffff;
            --card-border: #e2e8f0;
            --text: #0f172a;
            --muted: #64748b;
            --subtle-bg: #f1f5f9;
            --badge-bg: rgba(245, 158, 11, 0.14);
            --badge-text: #b45309;
            --badge-border: rgba(245, 158, 11, 0.35);
            --primary: #10b981;
            --primary-hover: #059669;
            --primary-text: #ffffff;
        }

        @media (prefers-color-scheme: dark) {
            :root {
                --bg: #0f1419;
                --card: #161d24;
                --card-border: #25303b;
                --text: #f1f5f9;
                --muted: #94a3b8;
                --subtle-bg: #1e2730;
                --badge-bg: rgba(245, 158, 11, 0.16);
                --badge-text: #fbbf24;
                --badge-border: rgba(245, 158, 11, 0.35);
                --primary: #10b981;
                --primary-hover: #059669;
                --primary-text: #052e16;
            }
        }

        *,
        *::before,
        *::after {
            box-sizing: border-box;
        }

        body {
            margin: 0;
            min-height: 100dvh;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 1.5rem 1rem;
            background-color: var(--bg);
            color: var(--text);
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            -webkit-font-smoothing: antialiased;
        }

        .container {
            width: 100%;
            max-width: 30rem;
        }

        .brand {
            display: inline-flex;
            align-items: center;
            gap: 0.625rem;
            margin-bottom: 1.5rem;
        }

        .brand-mark {
            width: 2rem;
            height: 2rem;
            display: block;
        }

        .brand-name {
            font-size: 1.125rem;
            font-weight: 700;
            letter-spacing: -0.02em;
            color: var(--text);
        }

        .card {
            background-color: var(--card);
            border: 1px solid var(--card-border);
            border-radius: 1rem;
            padding: 2rem 1.75rem;
            text-align: center;
            box-shadow: 0 10px 25px -10px rgba(0, 0, 0, 0.12);
        }

        .badge {
            display: inline-flex;
            align-items: center;
            gap: 0.45rem;
            padding: 0.3rem 0.75rem;
            border-radius: 9999px;
            font-size: 0.75rem;
            font-weight: 600;
            letter-spacing: 0.01em;
            background-color: var(--badge-bg);
            color: var(--badge-text);
            border: 1px solid var(--badge-border);
            margin-bottom: 1rem;
        }

        .pulse-dot {
            width: 0.45rem;
            height: 0.45rem;
            border-radius: 9999px;
            background-color: currentColor;
            animation: pulse 1.8s ease-in-out infinite;
        }

        @keyframes pulse {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.45; transform: scale(0.85); }
        }

        h1 {
            margin: 0 0 0.625rem;
            font-size: 1.5rem;
            font-weight: 700;
            letter-spacing: -0.025em;
            line-height: 1.25;
        }

        .description {
            margin: 0 auto 1.5rem;
            max-width: 24rem;
            font-size: 0.9375rem;
            line-height: 1.6;
            color: var(--muted);
        }

        .note {
            display: flex;
            align-items: flex-start;
            gap: 0.625rem;
            text-align: left;
            padding: 0.875rem 1rem;
            border-radius: 0.75rem;
            background-color: var(--subtle-bg);
            border: 1px solid var(--card-border);
            font-size: 0.8125rem;
            line-height: 1.5;
            color: var(--muted);
            margin-bottom: 1.5rem;
        }

        .note svg {
            flex-shrink: 0;
            width: 1rem;
            height: 1rem;
            margin-top: 0.125rem;
            color: var(--primary);
        }

        .actions {
            display: flex;
            justify-content: center;
        }

        .btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 0.5rem;
            min-height: 2.5rem;
            padding: 0.625rem 1.25rem;
            border: none;
            border-radius: 0.5rem;
            background-color: var(--primary);
            color: var(--primary-text);
            font-family: inherit;
            font-size: 0.875rem;
            font-weight: 600;
            cursor: pointer;
            transition: background-color 150ms ease;
        }

        .btn:hover {
            background-color: var(--primary-hover);
            color: #ffffff;
        }

        .footer {
            margin-top: 1.25rem;
            text-align: center;
            font-size: 0.75rem;
            color: var(--muted);
        }

        @media (max-width: 420px) {
            .card {
                padding: 1.75rem 1.25rem;
            }

            h1 {
                font-size: 1.35rem;
            }

            .btn {
                width: 100%;
            }
        }
    </style>
</head>
<body>
    <main class="container">
        <div style="text-align: center;">
            <div class="brand">
                <svg class="brand-mark" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                    <path d="M30.5 10H55.5L50 21H25L30.5 10Z" fill="#10B981" />
                    <path d="M22 27H45L39.5 38H28L20 54H8.5L22 27Z" fill="#059669" />
                </svg>
                <span class="brand-name">Folix</span>
            </div>
        </div>

        <section class="card" role="status" aria-live="polite">
            <div class="badge">
                <span class="pulse-dot" aria-hidden="true"></span>
                <span>Scheduled Maintenance</span>
            </div>

            <h1>We&apos;ll be right back</h1>

            <p class="description">
                Folix is currently undergoing a quick update to keep everything fast and reliable. Please check back in a few minutes.
            </p>

            <div class="note">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                    <path d="m9 12 2 2 4-4" />
                </svg>
                <span>
                    Your workspace, client records, payments, and signed intake forms are completely safe and unaffected during this update.
                </span>
            </div>

            <div class="actions">
                <button type="button" class="btn" onclick="window.location.reload()">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                        <path d="M3 3v5h5" />
                        <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                        <path d="M16 16h5v5" />
                    </svg>
                    <span>Refresh page</span>
                </button>
            </div>
        </section>

        <p class="footer">Thank you for your patience &middot; HTTP 503</p>
    </main>
</body>
</html>
