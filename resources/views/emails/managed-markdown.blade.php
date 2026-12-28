<x-mail::message>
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
