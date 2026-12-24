<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Organization;
use App\Models\User;
use App\Notifications\WorkspaceNotification;
use App\Notifications\WorkspaceTestNotification;
use App\Services\WorkspaceNotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\DatabaseNotification;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class NotificationsTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithOwnerAndStaff(string $name = 'Smile Studio'): array
    {
        $org = Organization::query()->create([
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(5)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'accepts_third_party_payers' => true,
        ]);

        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        return [$org, $owner, $staff];
    }

    /**
     * @param  array<string, mixed>  $overrides
     */
    private function insertDatabaseNotification(
        User $user,
        Organization $org,
        array $overrides = [],
    ): DatabaseNotification {
        $dataOverrides = is_array($overrides['data'] ?? null) ? $overrides['data'] : [];
        $data = array_merge([
            'organization_id' => $org->id,
            'type_key' => 'sample_alert',
            'dedupe_key' => null,
            'category' => WorkspaceNotification::CATEGORY_OPERATIONS,
            'severity' => WorkspaceNotification::SEVERITY_INFO,
            'title' => 'Sample Alert',
            'body' => 'Body copy',
            'action_url' => '/dashboard',
            'action_label' => 'Open',
        ], $dataOverrides);

        /** @var DatabaseNotification $notification */
        $notification = $user->notifications()->create([
            'id' => (string) Str::uuid(),
            'type' => WorkspaceTestNotification::class,
            'data' => $data,
            'read_at' => $overrides['read_at'] ?? null,
        ]);

        return $notification;
    }

    public function test_inbox_and_shared_bell_props_are_scoped_to_user_and_current_organization(): void
    {
        [$orgA, $ownerA, $staffA] = $this->createOrgWithOwnerAndStaff('Clinic Alpha');
        [$orgB, $ownerB] = $this->createOrgWithOwnerAndStaff('Clinic Beta');

        $visible = $this->insertDatabaseNotification($ownerA, $orgA, [
            'data' => ['title' => 'Visible Alert'],
        ]);
        $this->insertDatabaseNotification($ownerA, $orgA, [
            'data' => ['title' => 'Already Read Alert'],
            'read_at' => now(),
        ]);
        $this->insertDatabaseNotification($ownerA, $orgB, [
            'data' => ['title' => 'Other Org Alert'],
        ]);
        $this->insertDatabaseNotification($staffA, $orgA, [
            'data' => ['title' => 'Other User Alert'],
        ]);
        $this->insertDatabaseNotification($ownerB, $orgB, [
            'data' => ['title' => 'Completely Different Alert'],
        ]);

        $this->actingAs($ownerA)
            ->get('/workspace/notifications')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/notifications/index')
                ->where('unreadCount', 1)
                ->has('notificationsPage.data', 2)
                ->where('notifications.unread_count', 1)
                ->has('notifications.recent', 2)
                ->where('notifications.recent.0.title', fn (string $t): bool => in_array($t, ['Visible Alert', 'Already Read Alert'], true))
            );

        $this->actingAs($ownerA)
            ->get('/workspace/notifications?filter=unread')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->has('notificationsPage.data', 1)
                ->where('notificationsPage.data.0.id', $visible->id)
            );
    }

    public function test_mark_read_updates_own_notification_and_returns_404_for_other_user_or_org(): void
    {
        [$orgA, $ownerA, $staffA] = $this->createOrgWithOwnerAndStaff('Clinic Alpha');
        [$orgB] = $this->createOrgWithOwnerAndStaff('Clinic Beta');

        $own = $this->insertDatabaseNotification($ownerA, $orgA);
        $otherUser = $this->insertDatabaseNotification($staffA, $orgA);
        $otherOrg = $this->insertDatabaseNotification($ownerA, $orgB);

        $this->actingAs($ownerA)
            ->post("/workspace/notifications/{$own->id}/read")
            ->assertRedirect();

        $this->assertNotNull($own->fresh()?->read_at);

        $this->actingAs($ownerA)
            ->post("/workspace/notifications/{$otherUser->id}/read")
            ->assertNotFound();

        $this->actingAs($ownerA)
            ->post("/workspace/notifications/{$otherOrg->id}/read")
            ->assertNotFound();

        $this->assertNull($otherUser->fresh()?->read_at);
        $this->assertNull($otherOrg->fresh()?->read_at);
    }

    public function test_mark_all_read_and_clear_read_only_affect_current_user_and_org(): void
    {
        [$orgA, $ownerA, $staffA] = $this->createOrgWithOwnerAndStaff('Clinic Alpha');
        [$orgB] = $this->createOrgWithOwnerAndStaff('Clinic Beta');

        $ownUnread = $this->insertDatabaseNotification($ownerA, $orgA);
        $otherOrgUnread = $this->insertDatabaseNotification($ownerA, $orgB);
        $otherUserUnread = $this->insertDatabaseNotification($staffA, $orgA);

        $this->actingAs($ownerA)
            ->post('/workspace/notifications/read-all')
            ->assertRedirect();

        $this->assertNotNull($ownUnread->fresh()?->read_at);
        $this->assertNull($otherOrgUnread->fresh()?->read_at);
        $this->assertNull($otherUserUnread->fresh()?->read_at);

        $otherOrgRead = $this->insertDatabaseNotification($ownerA, $orgB, ['read_at' => now()]);
        $otherUserRead = $this->insertDatabaseNotification($staffA, $orgA, ['read_at' => now()]);

        $this->actingAs($ownerA)
            ->delete('/workspace/notifications/read')
            ->assertRedirect();

        $this->assertFalse(DatabaseNotification::query()->whereKey($ownUnread->id)->exists());
        $this->assertTrue(DatabaseNotification::query()->whereKey($otherOrgRead->id)->exists());
        $this->assertTrue(DatabaseNotification::query()->whereKey($otherUserRead->id)->exists());
    }

    public function test_notification_preferences_persist_for_owner_and_preserve_owner_defaults_for_staff(): void
    {
        [, $owner, $staff] = $this->createOrgWithOwnerAndStaff('Clinic Alpha');

        $this->actingAs($owner)
            ->get('/settings/notifications')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('settings/notifications')
                ->where('isOwner', true)
                ->where('acceptsThirdPartyPayers', true)
            );

        $this->actingAs($owner)
            ->patch('/settings/notifications', [
                'in_app_intake_submissions' => false,
                'in_app_follow_up_digest' => true,
                'in_app_team_invites' => false,
                'email_monthly_report' => false,
                'email_trial_reminders' => true,
                'email_aged_receivables' => false,
            ])
            ->assertRedirect('/settings/notifications');

        $this->assertSame([
            'email_monthly_report' => false,
            'email_trial_reminders' => true,
            'email_aged_receivables' => false,
            'in_app_intake_submissions' => false,
            'in_app_follow_up_digest' => true,
            'in_app_team_invites' => false,
        ], $owner->fresh()?->resolvedNotificationPreferences());

        $this->actingAs($staff)
            ->patch('/settings/notifications', [
                'in_app_intake_submissions' => false,
                'in_app_follow_up_digest' => true,
                'in_app_team_invites' => true,
                'email_monthly_report' => false,
                'email_trial_reminders' => false,
                'email_aged_receivables' => false,
            ])
            ->assertRedirect('/settings/notifications');

        $this->assertSame([
            'email_monthly_report' => true,
            'email_trial_reminders' => true,
            'email_aged_receivables' => true,
            'in_app_intake_submissions' => false,
            'in_app_follow_up_digest' => true,
            'in_app_team_invites' => true,
        ], $staff->fresh()?->resolvedNotificationPreferences());
    }

    public function test_send_test_notification_and_dedupe_key_detection(): void
    {
        Notification::fake();

        [$orgA, $ownerA] = $this->createOrgWithOwnerAndStaff('Clinic Alpha');
        [$orgB] = $this->createOrgWithOwnerAndStaff('Clinic Beta');

        $this->actingAs($ownerA)
            ->post('/settings/notifications/test')
            ->assertRedirect();

        Notification::assertSentTo(
            $ownerA,
            WorkspaceTestNotification::class,
            fn (WorkspaceTestNotification $notification, array $channels): bool => $notification->organizationId === $orgA->id
                && in_array('database', $channels, true)
                && in_array('mail', $channels, true),
        );

        $this->insertDatabaseNotification($ownerA, $orgA, [
            'data' => ['dedupe_key' => 'monthly-report:2026-11'],
        ]);

        $service = app(WorkspaceNotificationService::class);
        $this->assertTrue($service->hasAlreadySent($ownerA, $orgA, 'monthly-report:2026-11'));
        $this->assertFalse($service->hasAlreadySent($ownerA, $orgB, 'monthly-report:2026-11'));
        $this->assertFalse($service->hasAlreadySent($ownerA, $orgA, 'monthly-report:2026-12'));
    }
}
