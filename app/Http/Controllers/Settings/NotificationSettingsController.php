<?php

namespace App\Http\Controllers\Settings;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Notifications\WorkspaceTestNotification;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class NotificationSettingsController extends Controller
{
    public function edit(Request $request, WorkspaceOrganization $workspace): Response
    {
        $user = $request->user();
        abort_if($user === null, 403);

        $organization = $workspace->requireModel();

        return Inertia::render('settings/notifications', [
            'preferences' => $user->resolvedNotificationPreferences(),
            'isOwner' => $user->isOwnerOf($organization),
            'acceptsThirdPartyPayers' => (bool) $organization->accepts_third_party_payers,
        ]);
    }

    public function update(Request $request, WorkspaceOrganization $workspace): RedirectResponse
    {
        $user = $request->user();
        abort_if($user === null, 403);

        $organization = $workspace->requireModel();
        $isOwner = $user->isOwnerOf($organization);

        $rules = [
            'in_app_intake_submissions' => ['required', 'boolean'],
            'in_app_follow_up_digest' => ['required', 'boolean'],
            'in_app_team_invites' => ['required', 'boolean'],
        ];

        if ($isOwner) {
            $rules['email_monthly_report'] = ['sometimes', 'boolean'];
            $rules['email_trial_reminders'] = ['sometimes', 'boolean'];
            $rules['email_aged_receivables'] = ['sometimes', 'boolean'];
        }

        /** @var array<string, bool> $validated */
        $validated = $request->validate($rules);

        $current = $user->resolvedNotificationPreferences();

        foreach (User::STAFF_NOTIFICATION_PREFERENCE_KEYS as $key) {
            $current[$key] = (bool) $validated[$key];
        }

        if ($isOwner) {
            foreach (User::OWNER_NOTIFICATION_PREFERENCE_KEYS as $key) {
                if (array_key_exists($key, $validated)) {
                    $current[$key] = (bool) $validated[$key];
                }
            }
        }

        $user->forceFill([
            'notification_preferences' => $current,
        ])->save();

        return to_route('settings.notifications.edit')
            ->with('success', 'Notification preferences saved.');
    }

    public function sendTest(Request $request, WorkspaceOrganization $workspace): RedirectResponse
    {
        $user = $request->user();
        abort_if($user === null, 403);

        $organization = $workspace->requireModel();

        $user->notify(new WorkspaceTestNotification(
            organizationId: $organization->id,
            organizationName: $organization->name,
        ));

        return back()->with('success', 'Test notification sent to your bell and email.');
    }
}
