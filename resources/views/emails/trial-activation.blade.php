<x-mail::message>
# Hi {{ $name }},

Your Folix workspace for **{{ $businessName }}** is almost ready.

Click the button below to choose your password and jump straight into your workspace:

<x-mail::button :url="$activationUrl">
Set Password &amp; Launch Workspace
</x-mail::button>

This link will stay active for **{{ $expiresInHours }} hours** and can only be used once.

---

Just a quick note from me — if you'd like help setting up your services, inventory, intake forms, or anything specific for your business, feel free to reply directly to this email. I read and answer every message personally.

If you didn't request a Folix trial, you can safely ignore this email and no account will be created.

Warmly,<br>
Kenneth<br>
Folix
</x-mail::message>
