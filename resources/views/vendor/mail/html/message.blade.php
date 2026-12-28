@props([
    'headerLogoUrl' => null,
    'headerLogoAlt' => null,
    'headerBrandName' => null,
])
<x-mail::layout>
<x-slot:head>
<style id="folix-email-fonts">
@font-face {
    font-family: 'Instrument Sans';
    font-style: normal;
    font-weight: 400;
    font-display: swap;
    src: url('{{ asset('brand/fonts/instrument-sans-400.woff2') }}') format('woff2');
}
@font-face {
    font-family: 'Instrument Sans';
    font-style: normal;
    font-weight: 500;
    font-display: swap;
    src: url('{{ asset('brand/fonts/instrument-sans-500.woff2') }}') format('woff2');
}
@font-face {
    font-family: 'Instrument Sans';
    font-style: normal;
    font-weight: 600;
    font-display: swap;
    src: url('{{ asset('brand/fonts/instrument-sans-600.woff2') }}') format('woff2');
}
</style>
</x-slot:head>

{{-- Header --}}
<x-slot:header>
<x-mail::header :url="config('app.url')">
@if (! empty($headerLogoUrl))
<img src="{{ $headerLogoUrl }}" alt="{{ $headerLogoAlt ?: config('app.name') }}" class="email-brand-logo">
@else
{{ $headerBrandName ?: config('app.name') }}
@endif
</x-mail::header>
</x-slot:header>

{{-- Body --}}
{!! $slot !!}

{{-- Subcopy --}}
@isset($subcopy)
<x-slot:subcopy>
<x-mail::subcopy>
{!! $subcopy !!}
</x-mail::subcopy>
</x-slot:subcopy>
@endisset

{{-- Footer --}}
<x-slot:footer>
<x-mail::footer>
© {{ date('Y') }} {{ config('app.name') }}. {{ __('All rights reserved.') }}
</x-mail::footer>
</x-slot:footer>
</x-mail::layout>
