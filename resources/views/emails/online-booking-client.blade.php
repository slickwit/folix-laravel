<x-mail::message>
# {{ $details['headline'] }}

Hi {{ $details['client_name'] }},

{{ $details['message'] }}

<x-mail::panel>
**Reference:** `{{ $details['reference_code'] }}`  
**Status:** {{ $details['status_label'] }}  
**Service:** {{ $details['service_name'] }} ({{ $details['duration_minutes'] }} min)  
**When:** {{ $details['when_formatted'] }}
@if ($details['organization_address'])
  
**Location:** {{ $details['organization_address'] }}
@endif
@if ($details['organization_phone'])
  
**Contact:** {{ $details['organization_phone'] }}
@endif
</x-mail::panel>

@if ($details['note'])
{{ $details['note'] }}

@endif
@if ($details['ics_url'] && in_array($eventType, ['confirmed', 'rescheduled'], true))
<x-mail::button :url="$details['ics_url']">
Add to Calendar (.ics)
</x-mail::button>
@else
<x-mail::button :url="$details['booking_url']">
View Booking Page
</x-mail::button>
@endif

Warmly,<br>
{{ $details['organization_name'] }}
</x-mail::message>
