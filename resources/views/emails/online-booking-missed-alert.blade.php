<x-mail::message>
# {{ $kind === 'expired' ? 'Booking request expired' : 'Booking past scheduled time' }}

@if ($kind === 'expired')
An unanswered online booking request for **{{ $details['organization_name'] }}** has passed its scheduled window and was automatically marked **Expired** so the slot stays clean. No email was sent to the client.
@else
A confirmed booking for **{{ $details['organization_name'] }}** has passed its scheduled end time and is still open. It was **not** automatically marked as a no-show, and no email was sent to the client.

**Past scheduled time — mark Completed, No-Show, or Reschedule.**
@endif

<x-mail::panel>
**Reference:** {{ $details['reference_code'] }}

**Client:** {{ $details['client_name'] }} ({{ $details['client_phone'] }})

**Service:** {{ $details['service_name'] }} ({{ $details['duration_minutes'] }} min)

**Scheduled:** {{ $details['when_formatted'] }}
</x-mail::panel>

<x-mail::button :url="$details['dashboard_url']">
{{ $kind === 'expired' ? 'Review Expired Request' : 'Review Past-Due Booking' }}
</x-mail::button>

@if ($kind === 'expired')
You can reschedule this request to a new slot, decline it, or copy a friendly follow-up reply for SMS, Messenger, or Viber.
@endif

Thanks,<br>
{{ config('app.name') }}
</x-mail::message>
