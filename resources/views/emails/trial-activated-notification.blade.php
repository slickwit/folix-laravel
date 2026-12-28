<x-mail::message>
# Trial activated

**{{ $ownerName }}** just set their password and launched the **{{ $businessName }}** workspace.

- **Owner:** {{ $ownerName }}
- **Email:** {{ $ownerEmail }}
- **Business:** {{ $businessName }}
@if ($plan)
- **Plan:** {{ $plan }}
@endif
@if ($source)
- **Source:** {{ $source }}
@endif
- **Activated:** {{ $activatedAtFormatted }}

Reply directly to this email to welcome them or offer help with setup.
</x-mail::message>
