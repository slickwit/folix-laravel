<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Mail\AppointmentReminderMail;
use App\Mail\ResentCommunicationMail;
use App\Mail\TrialActivationMail;
use App\Models\CommunicationLog;
use App\Models\Organization;
use App\Models\User;
use App\Services\ModuleAccessService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class CommunicationLogTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $orgOverrides
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithMembers(array $orgOverrides = []): array
    {
        $name = is_string($orgOverrides['name'] ?? null) ? $orgOverrides['name'] : 'Outbox Test Business';

        $organization = Organization::query()->create(array_merge([
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(5)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'accepts_third_party_payers' => false,
            'is_vat_registered' => false,
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_STANDARD,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'enabled_modules' => [ModuleAccessService::MODULE_COMMUNICATION_LOG],
        ], $orgOverrides));

        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create([
            'password' => 'secret-pass-123',
        ]);
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create([
            'password' => 'secret-pass-123',
        ]);

        return [$organization, $owner, $staff];
    }

    public function test_sensitive_trial_activation_email_is_redacted_and_cannot_be_resent(): void
    {
        config(['mail.default' => 'array']);

        $superAdmin = User::factory()->create([
            'is_super_admin' => true,
            'password' => 'secret-pass-123',
        ]);

        $secretToken = 'super-secret-one-time-token-xyz987';
        $activationUrl = "https://app.folixdesk.com/trial/activate/{$secretToken}";

        Mail::to('applicant@example.com')->sendNow(new TrialActivationMail(
            name: 'Maria Santos',
            businessName: 'Santos Studio',
            activationUrl: $activationUrl,
            expiresInHours: 24,
        ));

        $log = CommunicationLog::query()->latest('sent_at')->firstOrFail();

        $this->assertNull($log->organization_id);
        $this->assertTrue($log->is_sensitive);
        $this->assertSame('onboarding', $log->category);
        $this->assertSame('trial.activation', $log->template_key);
        $this->assertSame('sent', $log->status);
        $this->assertStringNotContainsString($secretToken, (string) $log->html_body);
        $this->assertStringNotContainsString($secretToken, (string) $log->text_body);
        $this->assertFalse($log->canResend());

        // Super Admin resend attempt must be rejected with 422.
        $this->actingAs($superAdmin)
            ->postJson("/admin/sent-mail/{$log->id}/resend")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['resend']);
    }

    public function test_non_sensitive_tenant_email_is_logged_list_omits_bodies_and_resend_tracks_lineage(): void
    {
        config(['mail.default' => 'array']);

        [$org, $owner] = $this->createOrgWithMembers();

        Mail::to('client@example.com')->sendNow(new AppointmentReminderMail(
            organizationName: $org->name,
            subjectLine: 'Appointment Reminder for Tomorrow',
            messageBody: 'Hi Alex, see you tomorrow at 10:00 AM.',
            replyToEmail: 'desk@example.com',
            organizationId: $org->id,
            triggeredByUserId: $owner->id,
        ));

        $log = CommunicationLog::query()->where('organization_id', $org->id)->firstOrFail();

        $this->assertSame('reminders', $log->category);
        $this->assertFalse($log->is_sensitive);
        $this->assertSame($owner->id, $log->triggered_by_user_id);
        $this->assertTrue($log->canResend());

        // List endpoint MUST NOT include html_body or text_body.
        $this->actingAs($owner)
            ->get('/workspace/sent-mail')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/sent-mail/index')
                ->has('messages.data', 1)
                ->missing('messages.data.0.html_body')
                ->missing('messages.data.0.text_body')
                ->where('initialSelected.id', $log->id)
            );

        // Detail endpoint includes bodies and can_resend = true.
        $this->actingAs($owner)
            ->getJson("/workspace/sent-mail/{$log->id}")
            ->assertOk()
            ->assertJsonPath('message.id', $log->id)
            ->assertJsonPath('message.can_resend', true);

        // Resend queues ResentCommunicationMail with resent_from_id lineage.
        Mail::fake();

        $this->actingAs($owner)
            ->postJson("/workspace/sent-mail/{$log->id}/resend")
            ->assertOk();

        Mail::assertQueued(ResentCommunicationMail::class, function (ResentCommunicationMail $mail) use ($log, $org, $owner): bool {
            return $mail->resentFromId === $log->id
                && $mail->organizationId === $org->id
                && $mail->triggeredByUserId === $owner->id
                && $mail->subjectLine === $log->subject;
        });
    }

    public function test_strict_tenant_isolation_and_staff_category_scoping(): void
    {
        [$orgA, $ownerA, $staffA] = $this->createOrgWithMembers(['name' => 'Org Alpha']);
        [$orgB] = $this->createOrgWithMembers(['name' => 'Org Beta']);

        $orgBLog = CommunicationLog::query()->create([
            'organization_id' => $orgB->id,
            'channel' => CommunicationLog::CHANNEL_EMAIL,
            'category' => CommunicationLog::CATEGORY_REMINDERS,
            'status' => CommunicationLog::STATUS_SENT,
            'recipient_address' => 'beta@example.com',
            'subject' => 'Org Beta Private',
            'text_body' => 'Private body',
            'sent_at' => now(),
        ]);

        $platformLog = CommunicationLog::query()->create([
            'organization_id' => null,
            'channel' => CommunicationLog::CHANNEL_EMAIL,
            'category' => CommunicationLog::CATEGORY_ONBOARDING,
            'status' => CommunicationLog::STATUS_SENT,
            'recipient_address' => 'lead@example.com',
            'subject' => 'Platform Only Trial Lead',
            'text_body' => 'Internal lead',
            'sent_at' => now(),
        ]);

        $orgATeamLog = CommunicationLog::query()->create([
            'organization_id' => $orgA->id,
            'channel' => CommunicationLog::CHANNEL_EMAIL,
            'category' => CommunicationLog::CATEGORY_TEAM,
            'status' => CommunicationLog::STATUS_SENT,
            'recipient_address' => 'invite@example.com',
            'subject' => 'Team Invite Notice',
            'text_body' => 'Sensitive team email',
            'sent_at' => now(),
        ]);

        $orgAReminderLog = CommunicationLog::query()->create([
            'organization_id' => $orgA->id,
            'channel' => CommunicationLog::CHANNEL_EMAIL,
            'category' => CommunicationLog::CATEGORY_REMINDERS,
            'status' => CommunicationLog::STATUS_SENT,
            'recipient_address' => 'clienta@example.com',
            'subject' => 'Org Alpha Reminder',
            'text_body' => 'See you soon',
            'sent_at' => now(),
        ]);

        // Owner A cannot access Org B log or platform log.
        $this->actingAs($ownerA)->getJson("/workspace/sent-mail/{$orgBLog->id}")->assertNotFound();
        $this->actingAs($ownerA)->postJson("/workspace/sent-mail/{$orgBLog->id}/resend")->assertNotFound();
        $this->actingAs($ownerA)->getJson("/workspace/sent-mail/{$platformLog->id}")->assertNotFound();

        // Staff A cannot access team category log, but CAN view reminders.
        $this->actingAs($staffA)->getJson("/workspace/sent-mail/{$orgATeamLog->id}")->assertForbidden();
        $this->actingAs($staffA)->getJson("/workspace/sent-mail/{$orgAReminderLog->id}")->assertOk();

        // Staff A list only returns reminders.
        $this->actingAs($staffA)
            ->get('/workspace/sent-mail')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->has('messages.data', 1)
                ->where('messages.data.0.id', $orgAReminderLog->id)
            );
    }

    public function test_module_gating_for_tenant_and_super_admin_bypass(): void
    {
        [$orgDisabled, $owner] = $this->createOrgWithMembers([
            'enabled_modules' => [],
        ]);
        $superAdmin = User::factory()->create([
            'is_super_admin' => true,
            'password' => 'secret-pass-123',
        ]);

        $this->actingAs($owner)->get('/workspace/sent-mail')->assertForbidden();
        $this->actingAs($superAdmin)->get('/admin/sent-mail')->assertOk();

        // Enable module -> accessible.
        $orgDisabled->forceFill(['enabled_modules' => [ModuleAccessService::MODULE_COMMUNICATION_LOG]])->save();

        $this->actingAs($owner)->get('/workspace/sent-mail')->assertOk();
    }

    public function test_super_admin_filters_and_non_admin_forbidden(): void
    {
        [$org, $owner] = $this->createOrgWithMembers(['name' => 'Filter Org']);
        $superAdmin = User::factory()->create([
            'is_super_admin' => true,
            'password' => 'secret-pass-123',
        ]);

        CommunicationLog::query()->create([
            'organization_id' => null,
            'channel' => CommunicationLog::CHANNEL_EMAIL,
            'category' => CommunicationLog::CATEGORY_ONBOARDING,
            'status' => CommunicationLog::STATUS_SENT,
            'recipient_address' => 'platform@example.com',
            'subject' => 'Platform Msg',
            'sent_at' => now(),
        ]);

        CommunicationLog::query()->create([
            'organization_id' => $org->id,
            'channel' => CommunicationLog::CHANNEL_EMAIL,
            'category' => CommunicationLog::CATEGORY_BILLING,
            'status' => CommunicationLog::STATUS_FAILED,
            'recipient_address' => 'failed@example.com',
            'subject' => 'Failed Receipt',
            'error_message' => 'SMTP timeout',
            'sent_at' => now(),
        ]);

        $this->actingAs($owner)->get('/admin/sent-mail')->assertForbidden();

        // All Mail sees both.
        $this->actingAs($superAdmin)
            ->get('/admin/sent-mail')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('admin/sent-mail')
                ->has('messages.data', 2)
                ->where('counts.failed', 1)
            );

        // Platform Only sees 1.
        $this->actingAs($superAdmin)
            ->get('/admin/sent-mail?scope=platform')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->has('messages.data', 1)
                ->where('messages.data.0.recipient_address', 'platform@example.com')
            );

        // Failed filter sees 1.
        $this->actingAs($superAdmin)
            ->get('/admin/sent-mail?status=failed')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->has('messages.data', 1)
                ->where('messages.data.0.recipient_address', 'failed@example.com')
            );
    }

    public function test_prune_command_clears_old_bodies_and_keeps_recent_rows_intact(): void
    {
        $oldLog = CommunicationLog::query()->create([
            'channel' => CommunicationLog::CHANNEL_EMAIL,
            'category' => CommunicationLog::CATEGORY_REMINDERS,
            'status' => CommunicationLog::STATUS_SENT,
            'recipient_address' => 'old@example.com',
            'subject' => 'Old Reminder',
            'html_body' => '<p>Old body</p>',
            'text_body' => 'Old body',
            'sent_at' => now()->subDays(95),
        ]);

        $recentLog = CommunicationLog::query()->create([
            'channel' => CommunicationLog::CHANNEL_EMAIL,
            'category' => CommunicationLog::CATEGORY_REMINDERS,
            'status' => CommunicationLog::STATUS_SENT,
            'recipient_address' => 'recent@example.com',
            'subject' => 'Recent Reminder',
            'html_body' => '<p>Recent body</p>',
            'text_body' => 'Recent body',
            'sent_at' => now()->subDays(10),
        ]);

        $this->artisan('folix:prune-communication-bodies', ['--days' => 90])
            ->assertSuccessful();

        $oldLog->refresh();
        $recentLog->refresh();

        $this->assertNull($oldLog->html_body);
        $this->assertNull($oldLog->text_body);
        $this->assertNotNull($oldLog->body_pruned_at);
        $this->assertSame('Old Reminder', $oldLog->subject);
        $this->assertFalse($oldLog->canResend());

        $this->assertSame('<p>Recent body</p>', $recentLog->html_body);
        $this->assertSame('Recent body', $recentLog->text_body);
        $this->assertNull($recentLog->body_pruned_at);
        $this->assertTrue($recentLog->canResend());
    }
}
