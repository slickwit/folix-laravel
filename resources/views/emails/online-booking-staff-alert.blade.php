<x-mail::message>
# {{ $details['status_label'] }}

A new online booking came in for **{{ $details['organization_name'] }}**.

<x-mail::panel>
**Reference:** `{{ $details['reference_code'] }}`  
**Service:** {{ $details['service_name'] }} ({{ $details['duration_minutes'] }} min)  
**When:** {{ $details['when_formatted'] }}  
**Client:** {{ $details['client_name'] }}  
**Mobile:** {{ $details['client_phone'] }}
@if ($details['client_email'])
  
**Email:** {{ $details['client_email'] }}
@endif
@if ($details['source_channel'])
  
**Source:** {{ strtoupper($details['source_channel']) }}
@endif
@if ($details['client_notes'])
  
**Notes:** {{ $details['client_notes'] }}
@endif
</x-mail::panel>

<x-mail::button :url="$details['dashboard_url']">
Review Online Bookings
</x-mail::button>

Thanks,<br>
{{ config('app.name', 'Folix') }}
</x-mail::message>
