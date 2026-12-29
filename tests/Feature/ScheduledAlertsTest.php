<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\Organization;
use App\Models\OrganizationInvitation;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Notifications\AgedPendingReceivablesNotification;
use App\Notifications\DailyFollowUpDigestNotification;
use App\Notifications\MonthlyReportReadyNotification;
use App\Notifications\NewIntakeSubmissionNotification;
use App\Notifications\TeamInviteAcceptedNotification;
use App\Notifications\TrialEndingSoonNotification;
use App\Services\ScheduledAlertDispatchService;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Tests\TestCase;

class ScheduledAlertsTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    /**
     * @param  array<string, mixed>  $orgOverrides
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithMembers(array $orgOverrides = []): array
    {
        $name = is_string($orgOverrides['name'] ?? null) ? $orgOverrides['name'] : 'Alert Clinic';

        $org = Organization::query()->create(array_merge([
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(5)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'accepts_third_party_payers' => true,
        ], $orgOverrides));

        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        return [$org, $owner, $staff];
    }

    public function test_monthly_report_notifies_owners_only_deep_links_and_deduplicates(): void
    {
        Mail::fake();
        CarbonImmutable::setTestNow(CarbonImmutable::create(2026, 12, 1, 8, 30, 0, 'Asia/Manila'));

        [$org, $owner, $staff] = $this->createOrgWithMembers(['name' => 'Pearl Dental']);
        $context = app(OrganizationContext::class);

        $context->run($org->id, function () use ($owner): void {
            $client = Client::factory()->create();
            $record = ServiceRecord::factory()->for($client)->create([
                'recorded_by' => $owner->id,
                'occurred_at' => CarbonImmutable::create(2026, 11, 15, 10, 0, 0, 'Asia/Manila')->utc(),
            ]);
            Payment::factory()->confirmed()->for($client)->create([
                'service_record_id' => $record->id,
                'amount_minor' => 250000,
                'paid_at' => CarbonImmutable::create(2026, 11, 15, 10, 30, 0, 'Asia/Manila')->utc(),
            ]);
        });

        $dispatcher = app(ScheduledAlertDispatchService::class);
        $first = $dispatcher->dispatchMonthlyReports($org->id);

        $this->assertSame(1, $first['sent']);
        $this->assertSame(1, $owner->fresh()?->notifications()->count());
        $this->assertSame(0, $staff->fresh()?->notifications()->count());

        $stored = $owner->fresh()?->notifications()->first();
        $this->assertNotNull($stored);
        $actionUrl = (string) ($stored->data['action_url'] ?? '');
        $this->assertStringContainsString('date_from=2026-11-01', $actionUrl);
        $this->assertStringContainsString('date_to=2026-11-30', $actionUrl);

        $this->actingAs($owner)->get($actionUrl)->assertOk();

        // Running again in the same month must not duplicate.
        $second = $dispatcher->dispatchMonthlyReports($org->id);
        $this->assertSame(0, $second['sent']);
        $this->assertSame(1, $owner->fresh()?->notifications()->count());

        // Preference email_monthly_report = false keeps database bell only.
        Notification::fake();
        [$org2, $owner2] = $this->createOrgWithMembers(['name' => 'No Email Clinic']);
        $owner2->forceFill([
            'notification_preferences' => array_merge(User::DEFAULT_NOTIFICATION_PREFERENCES, [
                'email_monthly_report' => false,
            ]),
        ])->save();

        $dispatcher->dispatchMonthlyReports($org2->id);
        Notification::assertSentTo(
            $owner2,
            MonthlyReportReadyNotification::class,
            fn (MonthlyReportReadyNotification $n, array $channels): bool => $channels === ['database'],
        );
    }

    public function test_trial_reminders_fire_only_at_milestones_and_are_idempotent(): void
    {
        Mail::fake();
        $now = CarbonImmutable::create(2026, 12, 10, 8, 0, 0, 'Asia/Manila');
        CarbonImmutable::setTestNow($now);

        [$org7, $owner7] = $this->createOrgWithMembers([
            'name' => 'Trial 7d',
            'plan_tier' => Organization::PLAN_FREE_TRIAL,
            'subscription_status' => Organization::SUBSCRIPTION_TRIALING,
            'trial_started_at' => $now->subDays(23)->utc(),
            'trial_ends_at' => $now->addDays(7)->endOfDay()->utc(),
        ]);
        [$org15, $owner15] = $this->createOrgWithMembers([
            'name' => 'Trial 15d',
            'plan_tier' => Organization::PLAN_FREE_TRIAL,
            'subscription_status' => Organization::SUBSCRIPTION_TRIALING,
            'trial_started_at' => $now->subDays(15)->utc(),
            'trial_ends_at' => $now->addDays(15)->endOfDay()->utc(),
        ]);
        [$orgActive, $ownerActive] = $this->createOrgWithMembers([
            'name' => 'Active Org',
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'trial_ends_at' => $now->addDays(3)->endOfDay()->utc(),
        ]);

        $dispatcher = app(ScheduledAlertDispatchService::class);
        $first = $dispatcher->dispatchTrialReminders();

        $this->assertSame(1, $first['sent']);
        $this->assertSame(1, $owner7->fresh()?->notifications()->count());
        $this->assertSame(0, $owner15->fresh()?->notifications()->count());
        $this->assertSame(0, $ownerActive->fresh()?->notifications()->count());

        $second = $dispatcher->dispatchTrialReminders($org7->id);
        $this->assertSame(0, $second['sent']);

        // Preference disabled skips mail while keeping database alert.
        Notification::fake();
        [$org3, $owner3] = $this->createOrgWithMembers([
            'name' => 'Trial 3d',
            'plan_tier' => Organization::PLAN_FREE_TRIAL,
            'subscription_status' => Organization::SUBSCRIPTION_TRIALING,
            'trial_started_at' => $now->subDays(27)->utc(),
            'trial_ends_at' => $now->addDays(3)->endOfDay()->utc(),
        ]);
        $owner3->forceFill([
            'notification_preferences' => array_merge(User::DEFAULT_NOTIFICATION_PREFERENCES, [
                'email_trial_reminders' => false,
            ]),
        ])->save();

        $dispatcher->dispatchTrialReminders($org3->id);
        Notification::assertSentTo(
            $owner3,
            TrialEndingSoonNotification::class,
            fn (TrialEndingSoonNotification $n, array $channels): bool => $channels === ['database'],
        );

        // Suppress unused warnings.
        $this->assertNotNull($org15->id);
        $this->assertNotNull($orgActive->id);
    }

    public function test_aged_pending_receivables_respects_payer_setting_age_cutoff_and_dedupe(): void
    {
        Mail::fake();
        $monday = CarbonImmutable::create(2026, 12, 14, 8, 15, 0, 'Asia/Manila');
        CarbonImmutable::setTestNow($monday);

        [$orgHmo, $ownerHmo] = $this->createOrgWithMembers([
            'name' => 'HMO Clinic',
            'accepts_third_party_payers' => true,
        ]);
        [$orgCash, $ownerCash] = $this->createOrgWithMembers([
            'name' => 'Cash Salon',
            'accepts_third_party_payers' => false,
        ]);

        $context = app(OrganizationContext::class);
        $context->run($orgHmo->id, function () use ($monday): void {
            $client = Client::factory()->create();
            $oldPayment = Payment::factory()->fromThirdParty('Maxicare')->for($client)->create([
                'method' => 'hmo',
                'amount_minor' => 150000,
            ]);
            $oldPayment->forceFill(['created_at' => $monday->subDays(20)->utc()])->save();

            $recentPayment = Payment::factory()->fromThirdParty('PhilCare')->for($client)->create([
                'method' => 'hmo',
                'amount_minor' => 80000,
            ]);
            $recentPayment->forceFill(['created_at' => $monday->subDays(5)->utc()])->save();
        });

        $context->run($orgCash->id, function () use ($monday): void {
            $client = Client::factory()->create();
            $oldPayment = Payment::factory()->fromThirdParty('Maxicare')->for($client)->create([
                'method' => 'hmo',
                'amount_minor' => 100000,
            ]);
            $oldPayment->forceFill(['created_at' => $monday->subDays(25)->utc()])->save();
        });

        $dispatcher = app(ScheduledAlertDispatchService::class);
        $first = $dispatcher->dispatchAgedReceivables();

        $this->assertSame(1, $first['sent']);
        $this->assertSame(1, $ownerHmo->fresh()?->notifications()->count());
        $this->assertSame(0, $ownerCash->fresh()?->notifications()->count());

        $stored = $ownerHmo->fresh()?->notifications()->first();
        $this->assertNotNull($stored);
        $this->assertStringContainsString('1 pending third-party claim', (string) ($stored->data['body'] ?? ''));
        $receivablesUrl = (string) ($stored->data['action_url'] ?? '');
        $this->assertStringContainsString('status=pending', $receivablesUrl);
        $this->assertStringContainsString('aging=over_14', $receivablesUrl);
        $this->actingAs($ownerHmo)->get($receivablesUrl)->assertOk();

        $second = $dispatcher->dispatchAgedReceivables($orgHmo->id);
        $this->assertSame(0, $second['sent']);

        // Ignore day guard flag on non-Monday of a new week still works via artisan command.
        CarbonImmutable::setTestNow($monday->addDays(8));
        Notification::fake();
        $this->artisan('folix:dispatch-alerts', ['--only' => 'receivables', '--org' => $orgHmo->id, '--ignore-day-guard' => true])
            ->assertSuccessful();
        Notification::assertSentTo($ownerHmo, AgedPendingReceivablesNotification::class);
    }

    public function test_daily_follow_up_digest_notifies_owner_and_staff_via_database_only_and_deduplicates(): void
    {
        $now = CarbonImmutable::create(2026, 12, 15, 8, 0, 0, 'Asia/Manila');
        CarbonImmutable::setTestNow($now);

        [$org, $owner, $staff] = $this->createOrgWithMembers(['name' => 'Digest Clinic']);
        [$emptyOrg, $emptyOwner] = $this->createOrgWithMembers(['name' => 'Empty Clinic']);

        $staff->forceFill([
            'notification_preferences' => array_merge(User::DEFAULT_NOTIFICATION_PREFERENCES, [
                'in_app_follow_up_digest' => false,
            ]),
        ])->save();

        app(OrganizationContext::class)->run($org->id, function () use ($owner, $now): void {
            $client = Client::factory()->create();
            ServiceRecord::factory()->for($client)->create([
                'recorded_by' => $owner->id,
                'next_follow_up_at' => $now->subDays(2)->format('Y-m-d'),
                'follow_up_completed_at' => null,
            ]);
            ServiceRecord::factory()->for($client)->create([
                'recorded_by' => $owner->id,
                'next_follow_up_at' => $now->format('Y-m-d'),
                'follow_up_completed_at' => null,
            ]);
        });

        $dispatcher = app(ScheduledAlertDispatchService::class);
        $first = $dispatcher->dispatchFollowUpDigests();

        $this->assertSame(1, $first['sent']);
        $this->assertSame(1, $owner->fresh()?->notifications()->count());
        $this->assertSame(0, $staff->fresh()?->notifications()->count());
        $this->assertSame(0, $emptyOwner->fresh()?->notifications()->count());

        $digestStored = $owner->fresh()?->notifications()->first();
        $this->assertNotNull($digestStored);
        $digestUrl = (string) ($digestStored->data['action_url'] ?? '');
        $this->assertStringContainsString('tab=overdue', $digestUrl);
        $this->actingAs($owner)->get($digestUrl)->assertOk();

        $second = $dispatcher->dispatchFollowUpDigests($org->id);
        $this->assertSame(0, $second['sent']);

        $this->assertNotNull($emptyOrg->id);
    }

    public function test_real_time_intake_submission_and_team_invite_hooks_respect_org_isolation(): void
    {
        Notification::fake();

        [$orgA, $ownerA, $staffA] = $this->createOrgWithMembers(['name' => 'Org Alpha']);
        [$orgB, $ownerB] = $this->createOrgWithMembers(['name' => 'Org Beta']);

        [$form, $versionId] = app(OrganizationContext::class)->run($orgA->id, function (): array {
            $form = IntakeForm::query()->create([
                'name' => 'New Client Intake',
                'definition' => [
                    'sections' => [[
                        'id' => 'personal',
                        'title' => 'Personal',
                        'fields' => [
                            ['id' => 'full_name', 'type' => 'text', 'label' => 'Full name', 'required' => true],
                        ],
                    ]],
                ],
                'consent_config' => [
                    'title' => 'Consent',
                    'text' => 'I agree.',
                    'required' => false,
                    'signature_required' => false,
                ],
            ]);
            $version = $form->publish();

            return [$form, $version->id];
        });

        $this->post("/intake/{$form->public_token}", [
            'form_version_id' => $versionId,
            'answers' => ['full_name' => 'Juan Dela Cruz'],
        ])->assertSessionHasNoErrors()->assertRedirect();

        Notification::assertSentTo($ownerA, NewIntakeSubmissionNotification::class, function (NewIntakeSubmissionNotification $n): bool {
            return str_contains($n->actionUrl(), 'inspect=');
        });
        $namedIntakeUrl = (new NewIntakeSubmissionNotification($orgA->id, '01TESTSUB', 'Juan Dela Cruz', 'New Client Intake'))->actionUrl();
        $this->assertStringContainsString('inspect=01TESTSUB', $namedIntakeUrl);
        $this->assertStringContainsString('Juan', $namedIntakeUrl);
        Notification::assertSentTo($staffA, NewIntakeSubmissionNotification::class);
        Notification::assertNotSentTo($ownerB, NewIntakeSubmissionNotification::class);

        // Team invite accepted notifies Org A owner only.
        $invitation = app(OrganizationContext::class)->run($orgA->id, fn (): OrganizationInvitation => OrganizationInvitation::query()->create([
            'email' => 'newstaff@example.com',
            'role' => OrganizationRole::Staff->value,
            'token' => Str::random(40),
            'invited_by' => $ownerA->id,
            'expires_at' => now()->addDays(7),
        ]));

        $this->post("/invites/{$invitation->token}", [
            'name' => 'Ana Staff',
            'password' => 'StrongPass123!',
            'password_confirmation' => 'StrongPass123!',
        ])->assertRedirect('/dashboard');

        Notification::assertSentTo($ownerA, TeamInviteAcceptedNotification::class, function (TeamInviteAcceptedNotification $n): bool {
            return str_contains($n->actionUrl(), 'highlight=');
        });
        Notification::assertNotSentTo($ownerB, TeamInviteAcceptedNotification::class);

        // Suppress unused warnings.
        $this->assertNotNull($orgB->id);
        $this->assertTrue(class_exists(DailyFollowUpDigestNotification::class));
    }
}
