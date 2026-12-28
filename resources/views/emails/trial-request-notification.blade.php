<x-mail::message>
# New trial request

Someone just requested a free trial for **{{ $businessName }}**.

- **Name:** {{ $applicantName }}
- **Email:** {{ $applicantEmail }}
- **Business:** {{ $businessName }}
@if ($plan)
- **Plan:** {{ $plan }}
@endif
@if ($source)
- **Source:** {{ $source }}
@endif
- **Requested:** {{ $requestedAtFormatted }}

Reply directly to this email to reach {{ $applicantName }}.

They've been sent a 24-hour activation link. You'll get a short follow-up email if they set their password and launch their workspace.
</x-mail::message>
