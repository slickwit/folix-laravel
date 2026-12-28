<x-mail::message :headerLogoUrl="$headerLogoUrl ?? null" :headerLogoAlt="$headerLogoAlt ?? config('app.name')" :headerBrandName="$headerBrandName ?? config('app.name')">
@if ($greeting !== '')
# {{ $greeting }}

@endif
{{ $bodyMarkdown }}

@if ($actionUrl !== null && $ctaLabel !== '')
<x-mail::button :url="$actionUrl">
{{ $ctaLabel }}
</x-mail::button>

@endif
@if ($footerMarkdown !== '')
---

{{ $footerMarkdown }}
@endif
</x-mail::message>
