<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}" @class(['dark' => ($appearance ?? 'light') == 'dark'])>
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <meta name="theme-color" content="#0f172a">
        <meta name="application-name" content="{{ config('app.name', 'Folix') }}">
        <meta name="apple-mobile-web-app-capable" content="yes">
        <meta name="mobile-web-app-capable" content="yes">
        <meta name="apple-mobile-web-app-title" content="{{ config('app.name', 'Folix') }}">
        <meta property="og:type" content="website">
        <meta property="og:site_name" content="{{ config('app.name', 'Folix') }}">
        @if (! empty($ogMeta['title']))
            <meta property="og:title" content="{{ $ogMeta['title'] }}">
        @endif
        @if (! empty($ogMeta['description']))
            <meta property="og:description" content="{{ $ogMeta['description'] }}">
        @endif
        @if (! empty($ogMeta['url']))
            <meta property="og:url" content="{{ $ogMeta['url'] }}">
        @endif
        <meta property="og:image" content="{{ $ogMeta['image'] ?? asset('images/folix-logo.png') }}">
        <link rel="manifest" href="/site.webmanifest">
        <meta name="robots" content="noindex, nofollow" />

        {{-- Inline script to apply persisted UI preferences immediately (prevents FOUC) --}}
        <script>
            (function() {
                let storedTheme = null;
                let storedWidth = null;

                try {
                    const raw = localStorage.getItem('folix-ui-preferences');
                    if (raw) {
                        const parsed = JSON.parse(raw);
                        if (parsed && parsed.state) {
                            storedTheme = parsed.state.theme;
                            storedWidth = parsed.state.contentWidth;
                        }
                    }
                } catch (_) {
                    // Ignore malformed localStorage entries.
                }

                const appearance =
                    storedTheme === 'light' ||
                    storedTheme === 'dark' ||
                    storedTheme === 'system'
                        ? storedTheme
                        : '{{ $appearance ?? "system" }}';

                const isDark =
                    appearance === 'dark' ||
                    (appearance === 'system' &&
                        window.matchMedia('(prefers-color-scheme: dark)').matches);

                document.documentElement.classList.toggle('dark', isDark);
                document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';

                const contentWidth =
                    storedWidth === 'standard' ||
                    storedWidth === 'wide' ||
                    storedWidth === 'full'
                        ? storedWidth
                        : 'wide';
                document.documentElement.dataset.contentWidth = contentWidth;
            })();
        </script>

        {{-- Inline style to set the HTML background color based on our theme in app.css --}}
        <style>
            html {
                background-color: #f9fafb;
            }

            html.dark {
                background-color: #141a21;
            }
        </style>

        <link rel="icon" href="/favicon.ico" sizes="any">
        <link rel="icon" href="/favicon.svg" type="image/svg+xml">
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">

        @fonts

        @viteReactRefresh
        @vite(['resources/css/app.css', 'resources/js/app.tsx', "resources/js/pages/{$page['component']}.tsx"])
        <x-inertia::head>
            <title>{{ config('app.name', 'Folix') }}</title>
        </x-inertia::head>
    </head>
    <body class="font-sans antialiased">
        <x-inertia::app />
    </body>
</html>
