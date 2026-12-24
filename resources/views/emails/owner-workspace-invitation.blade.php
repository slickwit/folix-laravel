<x-mail::message>
# Welcome to Folix, {{ $ownerName }}

Your workspace **{{ $organizationName }}** has been created and is ready for initial setup.

**Sign-in details:**
- **Email:** {{ $ownerEmail }}
- **Temporary Password:** `{{ $temporaryPassword }}`

Your **{{ $trialDurationDays }}-day free trial** will begin when you click **Start {{ $trialDurationDays }}-Day Free Trial** inside the setup screen.

For security, you will be asked to set a new password when you sign in.

<x-mail::button :url="$loginUrl">
Sign In &amp; Set Up Workspace
</x-mail::button>

If you were not expecting this email, you can safely ignore it.

Thanks,<br>
{{ config('app.name') }}
</x-mail::message>
