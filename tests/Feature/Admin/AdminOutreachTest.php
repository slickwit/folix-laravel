<?php

namespace Tests\Feature\Admin;

use App\Enums\OrganizationRole;
use App\Jobs\SendOutreachEmailJob;
use App\Mail\OutreachEmail;
use App\Models\Organization;
use App\Models\OutreachCampaign;
use App\Models\OutreachRecipient;
use App\Models\OutreachSender;
use App\Models\OutreachTemplate;
use App\Models\SuppressedEmail;
use App\Models\User;
use App\Services\OutreachCampaignService;
use App\Services\OutreachMailerService;
use App\Services\OutreachTemplateRenderer;
use Carbon\CarbonImmutable;
use Database\Seeders\OutreachDefaultsSeeder;
use Illuminate\Bus\PendingBatch;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use RuntimeException;
use Tests\TestCase;

class AdminOutreachTest extends TestCase
{
    use RefreshDatabase;

    private function createSuperAdmin(): User
    {
        $admin = User::factory()->create([
            'name' => 'Super Admin',
            'email' => 'admin@folixdesk.com',
        ]);
        $admin->forceFill(['is_super_admin' => true])->save();

        return $admin;
    }

    private function createRegularOwner(): User
    {
        $org = Organization::query()->create([
            'name' => 'Regular Workspace',
            'slug' => 'regular-'.Str::lower(Str::random(6)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);

        return User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
    }

    private function createDefaultSender(array $overrides = []): OutreachSender
    {
        return OutreachSender::query()->create([
            'label' => 'Kenneth (Personal)',
            'from_name' => 'Kenneth Ryan Dy',
            'from_email' => 'kennethryandy@folixdesk.com',
            'reply_to_email' => 'kennethryandy@folixdesk.com',
            'mailer_mode' => OutreachSender::MAILER_DEFAULT_SMTP,
            'daily_limit' => 30,
            'is_default' => true,
            'is_active' => true,
            ...$overrides,
        ]);
    }

    public function test_non_super_admin_receives_403_on_all_outreach_routes(): void
    {
        $owner = $this->createRegularOwner();
        $sender = $this->createDefaultSender();
        $template = OutreachTemplate::query()->create([
            'name' => 'Intro',
            'category' => OutreachTemplate::CATEGORY_CLINIC,
            'subject' => 'Hi',
            'body_text' => 'Hello',
        ]);
        $suppression = SuppressedEmail::query()->create([
            'email' => 'stop@example.com',
            'reason' => SuppressedEmail::REASON_MANUAL,
        ]);
        $campaign = OutreachCampaign::query()->create([
            'sender_id' => $sender->id,
            'name' => 'Private Campaign',
            'subject' => 'Hello',
            'body_text' => 'Body',
            'delay_seconds' => 45,
            'status' => OutreachCampaign::STATUS_QUEUED,
            'total_count' => 1,
            'created_by' => $owner->id,
        ]);

        $this->actingAs($owner)->get('/admin/outreach')->assertForbidden();
        $this->actingAs($owner)->postJson('/admin/outreach/parse', ['raw_text' => 'a@b.com'])->assertForbidden();
        $this->actingAs($owner)->postJson('/admin/outreach/test', [
            'sender_id' => $sender->id,
            'subject' => 'Test',
            'body_text' => 'Body',
        ])->assertForbidden();
        $this->actingAs($owner)->post('/admin/outreach/campaigns', [
            'name' => 'Nope',
            'sender_id' => $sender->id,
            'subject' => 'Hi',
            'body_text' => 'Body',
            'delay_seconds' => 45,
            'recipients' => [['email' => 'test@clinic.ph']],
        ])->assertForbidden();
        $this->actingAs($owner)->get("/admin/outreach/campaigns/{$campaign->id}")->assertForbidden();
        $this->actingAs($owner)->getJson("/admin/outreach/campaigns/{$campaign->id}/progress")->assertForbidden();
        $this->actingAs($owner)->postJson("/admin/outreach/campaigns/{$campaign->id}/cancel")->assertForbidden();
        $this->actingAs($owner)->postJson("/admin/outreach/campaigns/{$campaign->id}/retry-failed")->assertForbidden();
        $this->actingAs($owner)->postJson('/admin/outreach/senders', [])->assertForbidden();
        $this->actingAs($owner)->patchJson("/admin/outreach/senders/{$sender->id}", [])->assertForbidden();
        $this->actingAs($owner)->deleteJson("/admin/outreach/senders/{$sender->id}")->assertForbidden();
        $this->actingAs($owner)->postJson('/admin/outreach/templates', [])->assertForbidden();
        $this->actingAs($owner)->patchJson("/admin/outreach/templates/{$template->id}", [])->assertForbidden();
        $this->actingAs($owner)->deleteJson("/admin/outreach/templates/{$template->id}")->assertForbidden();
        $this->actingAs($owner)->postJson('/admin/outreach/suppressions', ['email' => 'x@y.com'])->assertForbidden();
        $this->actingAs($owner)->deleteJson("/admin/outreach/suppressions/{$suppression->id}")->assertForbidden();
    }

    public function test_recipient_parsing_handles_formats_duplicates_invalids_suppressed_and_contacted(): void
    {
        $admin = $this->createSuperAdmin();
        $sender = $this->createDefaultSender();

        SuppressedEmail::query()->create([
            'email' => 'optout@clinic.ph',
            'reason' => SuppressedEmail::REASON_REPLIED_STOP,
        ]);

        $pastCampaign = OutreachCampaign::query()->create([
            'sender_id' => $sender->id,
            'name' => 'Past Wave',
            'subject' => 'Hi',
            'body_text' => 'Body',
            'delay_seconds' => 45,
            'status' => OutreachCampaign::STATUS_COMPLETED,
            'total_count' => 1,
            'sent_count' => 1,
            'created_by' => $admin->id,
        ]);
        OutreachRecipient::query()->create([
            'campaign_id' => $pastCampaign->id,
            'email' => 'already@clinic.ph',
            'status' => OutreachRecipient::STATUS_SENT,
            'sent_at' => now()->subDays(5),
        ]);

        $raw = implode("\n", [
            'email, business_name, city',
            'one@clinic.ph',
            'two@dental.ph, Smile Craft, Davao City',
            'Glow Salon <THREE@SALON.PH>, Cebu City',
            'one@clinic.ph, Duplicate Entry',
            'not-an-email',
            'optout@clinic.ph, Suppressed Clinic',
            'already@clinic.ph, Already Sent Clinic',
        ]);

        $this->actingAs($admin)
            ->postJson('/admin/outreach/parse', [
                'raw_text' => $raw,
                'skip_previously_contacted' => true,
            ])
            ->assertOk()
            ->assertJsonPath('summary.valid_count', 3)
            ->assertJsonPath('summary.duplicate_count', 1)
            ->assertJsonPath('summary.invalid_count', 1)
            ->assertJsonPath('summary.suppressed_count', 1)
            ->assertJsonPath('summary.already_contacted_count', 1)
            ->assertJsonPath('valid.0.email', 'one@clinic.ph')
            ->assertJsonPath('valid.1.business_name', 'Smile Craft')
            ->assertJsonPath('valid.1.city', 'Davao City')
            ->assertJsonPath('valid.2.email', 'three@salon.ph')
            ->assertJsonPath('valid.2.business_name', 'Glow Salon');

        // Re-parse with skip_previously_contacted = false
        $this->actingAs($admin)
            ->postJson('/admin/outreach/parse', [
                'raw_text' => $raw,
                'skip_previously_contacted' => false,
            ])
            ->assertOk()
            ->assertJsonPath('summary.valid_count', 4)
            ->assertJsonPath('summary.already_contacted_count', 0);

        // CSV upload parsing
        $csvContent = "Email,Business,City\nalpha@vet.ph,PawCare Vet,Davao\nbad-row,Nope,Manila\n";
        $file = UploadedFile::fake()->createWithContent('leads.csv', $csvContent);

        $this->actingAs($admin)
            ->post('/admin/outreach/parse', [
                'csv_file' => $file,
                'skip_previously_contacted' => true,
            ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('summary.valid_count', 1)
            ->assertJsonPath('summary.invalid_count', 1)
            ->assertJsonPath('valid.0.email', 'alpha@vet.ph')
            ->assertJsonPath('valid.0.business_name', 'PawCare Vet')
            ->assertJsonPath('valid.0.city', 'Davao');
    }

    public function test_template_renderer_substitutes_variables_uses_fallbacks_and_strips_header_injection(): void
    {
        $renderer = app(OutreachTemplateRenderer::class);

        $rendered = $renderer->render(
            "Hello {{business_name}}\r\nBcc: evil@attacker.com",
            "Hi {{business_name}},\n\nVisiting {{city}}? Check {{site_url}}.\n\nBest,\n{{sender_name}}",
            [
                'business_name' => 'Bright Smile Dental',
                'city' => 'Davao City',
                'sender_name' => 'Kenneth',
            ],
        );

        $this->assertStringNotContainsString("\r", $rendered['subject']);
        $this->assertStringNotContainsString("\n", $rendered['subject']);
        $this->assertStringContainsString('Bright Smile Dental', $rendered['subject']);
        $this->assertStringContainsString('Hi Bright Smile Dental,', $rendered['text']);
        $this->assertStringContainsString('Visiting Davao City?', $rendered['text']);
        $this->assertStringContainsString('https://folixdesk.com', $rendered['text']);
        $this->assertStringContainsString('Best,'."\n".'Kenneth', $rendered['text']);
        $this->assertStringContainsString('<a href="https://folixdesk.com"', $rendered['html']);

        $fallback = $renderer->render(
            'Hi {{business_name}}',
            'Hi {{business_name}} in {{city}}',
            ['business_name' => '', 'city' => null],
        );

        $this->assertSame('Hi there', $fallback['subject']);
        $this->assertSame('Hi there in your area', $fallback['text']);
    }

    public function test_campaign_creation_dispatches_batch_with_staggered_delays_on_default_queue(): void
    {
        Bus::fake();

        $admin = $this->createSuperAdmin();
        $sender = $this->createDefaultSender();

        $response = $this->actingAs($admin)->post('/admin/outreach/campaigns', [
            'name' => 'Davao Clinics Wave 1',
            'sender_id' => $sender->id,
            'subject' => 'Quick tool for {{business_name}}',
            'body_text' => 'Hi {{business_name}}, check {{site_url}}.',
            'delay_seconds' => 45,
            'skip_previously_contacted' => true,
            'recipients' => [
                ['email' => 'first@clinic.ph', 'business_name' => 'First Clinic', 'city' => 'Davao'],
                ['email' => 'second@clinic.ph', 'business_name' => 'Second Clinic', 'city' => 'Davao'],
                ['email' => 'third@clinic.ph', 'business_name' => 'Third Clinic', 'city' => 'Cebu'],
            ],
        ]);

        $campaign = OutreachCampaign::query()->firstOrFail();
        $response->assertRedirect("/admin/outreach/campaigns/{$campaign->id}");
        $this->assertSame(3, $campaign->total_count);
        $this->assertSame(OutreachCampaign::STATUS_QUEUED, $campaign->status);

        Bus::assertBatched(static function (PendingBatch $batch): bool {
            if (! $batch->allowsFailures() || $batch->jobs->count() !== 3) {
                return false;
            }

            /** @var array<int, SendOutreachEmailJob> $jobs */
            $jobs = $batch->jobs->all();
            foreach ($jobs as $job) {
                if (! $job instanceof SendOutreachEmailJob) {
                    return false;
                }
                if ($job->queue !== null) {
                    return false;
                }
            }

            $delay0 = $jobs[0]->delay;
            $delay1 = $jobs[1]->delay;
            $delay2 = $jobs[2]->delay;

            if ($delay0 !== null || ! $delay1 instanceof \DateTimeInterface || ! $delay2 instanceof \DateTimeInterface) {
                return false;
            }

            $diff = $delay2->getTimestamp() - $delay1->getTimestamp();

            return $diff === 45;
        });
    }

    public function test_send_job_sends_mail_respects_suppression_enforces_daily_cap_and_sanitizes_errors(): void
    {
        Mail::fake();

        $admin = $this->createSuperAdmin();
        $sender = $this->createDefaultSender([
            'mailer_mode' => OutreachSender::MAILER_CUSTOM_SMTP,
            'smtp_host' => 'smtp.hostinger.com',
            'smtp_port' => 587,
            'smtp_encryption' => OutreachSender::ENCRYPTION_TLS,
            'smtp_username' => 'kennethryandy@folixdesk.com',
            'smtp_password' => 'SuperSecretSmtpPass!99',
            'daily_limit' => 2,
        ]);

        $campaign = OutreachCampaign::query()->create([
            'sender_id' => $sender->id,
            'name' => 'Cap Test Campaign',
            'subject' => 'Hi {{business_name}}',
            'body_text' => 'Hello {{business_name}} in {{city}}',
            'delay_seconds' => 45,
            'status' => OutreachCampaign::STATUS_QUEUED,
            'total_count' => 4,
            'created_by' => $admin->id,
        ]);

        $r1 = OutreachRecipient::query()->create([
            'campaign_id' => $campaign->id,
            'email' => 'one@clinic.ph',
            'business_name' => 'One Clinic',
            'status' => OutreachRecipient::STATUS_QUEUED,
        ]);
        $r2 = OutreachRecipient::query()->create([
            'campaign_id' => $campaign->id,
            'email' => 'suppressed@clinic.ph',
            'status' => OutreachRecipient::STATUS_QUEUED,
        ]);
        $r3 = OutreachRecipient::query()->create([
            'campaign_id' => $campaign->id,
            'email' => 'two@clinic.ph',
            'business_name' => 'Two Clinic',
            'status' => OutreachRecipient::STATUS_QUEUED,
        ]);
        $r4 = OutreachRecipient::query()->create([
            'campaign_id' => $campaign->id,
            'email' => 'three@clinic.ph',
            'business_name' => 'Three Clinic',
            'status' => OutreachRecipient::STATUS_QUEUED,
        ]);

        // Add r2 to suppression AFTER queueing
        SuppressedEmail::query()->create([
            'email' => 'suppressed@clinic.ph',
            'reason' => SuppressedEmail::REASON_UNSUBSCRIBED,
        ]);

        $mailerService = app(OutreachMailerService::class);
        $renderer = app(OutreachTemplateRenderer::class);
        $campaignService = app(OutreachCampaignService::class);

        (new SendOutreachEmailJob($r1->id))->handle($mailerService, $renderer, $campaignService);
        (new SendOutreachEmailJob($r2->id))->handle($mailerService, $renderer, $campaignService);
        (new SendOutreachEmailJob($r3->id))->handle($mailerService, $renderer, $campaignService);
        (new SendOutreachEmailJob($r4->id))->handle($mailerService, $renderer, $campaignService);

        Mail::assertSent(OutreachEmail::class, 2);
        Mail::assertSent(OutreachEmail::class, static fn (OutreachEmail $mail): bool => $mail->hasTo('one@clinic.ph'));
        Mail::assertSent(OutreachEmail::class, static fn (OutreachEmail $mail): bool => $mail->hasTo('two@clinic.ph'));
        Mail::assertNotSent(OutreachEmail::class, static fn (OutreachEmail $mail): bool => $mail->hasTo('suppressed@clinic.ph'));
        Mail::assertNotSent(OutreachEmail::class, static fn (OutreachEmail $mail): bool => $mail->hasTo('three@clinic.ph'));

        $campaign->refresh();
        $this->assertSame(OutreachCampaign::STATUS_COMPLETED, $campaign->status);
        $this->assertSame(2, $campaign->sent_count);
        $this->assertSame(2, $campaign->skipped_count);
        $this->assertSame(OutreachRecipient::SKIP_SUPPRESSED, $r2->fresh()?->skip_reason);
        $this->assertSame(OutreachRecipient::SKIP_DAILY_LIMIT, $r4->fresh()?->skip_reason);

        // Verify failed() sanitizes SMTP password out of error_message
        $rFail = OutreachRecipient::query()->create([
            'campaign_id' => $campaign->id,
            'email' => 'fail@clinic.ph',
            'status' => OutreachRecipient::STATUS_QUEUED,
        ]);
        (new SendOutreachEmailJob($rFail->id))->failed(
            new RuntimeException('AUTH failed with password SuperSecretSmtpPass!99 on smtp.hostinger.com'),
        );

        $rFail->refresh();
        $this->assertSame(OutreachRecipient::STATUS_FAILED, $rFail->status);
        $this->assertStringNotContainsString('SuperSecretSmtpPass!99', (string) $rFail->error_message);
        $this->assertStringContainsString('[redacted]', (string) $rFail->error_message);
        $this->assertSame(1, $campaign->fresh()?->failed_count);
    }

    public function test_smtp_password_is_encrypted_at_rest_and_never_serialized_to_inertia_or_json(): void
    {
        $admin = $this->createSuperAdmin();
        $plainSecret = 'MyUltraSecretSmtpPass!2026';

        $response = $this->actingAs($admin)->postJson('/admin/outreach/senders', [
            'label' => 'Hostinger Outreach',
            'from_name' => 'Kenneth Ryan Dy',
            'from_email' => 'kennethryandy@folixdesk.com',
            'reply_to_email' => 'kennethryandy@folixdesk.com',
            'mailer_mode' => OutreachSender::MAILER_CUSTOM_SMTP,
            'smtp_host' => 'smtp.hostinger.com',
            'smtp_port' => 587,
            'smtp_encryption' => OutreachSender::ENCRYPTION_TLS,
            'smtp_username' => 'kennethryandy@folixdesk.com',
            'smtp_password' => $plainSecret,
            'daily_limit' => 25,
            'is_default' => true,
            'is_active' => true,
        ]);

        $response->assertCreated()
            ->assertJsonPath('sender.has_smtp_password', true)
            ->assertJsonMissingPath('sender.smtp_password');
        $this->assertStringNotContainsString($plainSecret, $response->getContent() ?: '');

        $sender = OutreachSender::query()->firstOrFail();
        $rawDbPassword = (string) DB::table('outreach_senders')->where('id', $sender->id)->value('smtp_password');

        $this->assertNotSame($plainSecret, $rawDbPassword);
        $this->assertNotEmpty($rawDbPassword);
        $this->assertSame($plainSecret, $sender->smtp_password);

        // Verify Inertia page never exposes smtp_password or plaintext secret
        $pageResponse = $this->actingAs($admin)->get('/admin/outreach');
        $pageResponse->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('admin/outreach/index')
                ->where('senders.0.has_smtp_password', true)
                ->missing('senders.0.smtp_password')
            );
        $this->assertStringNotContainsString($plainSecret, $pageResponse->getContent() ?: '');
    }

    public function test_cancel_and_retry_failed_endpoints_and_seeder_idempotency(): void
    {
        Bus::fake();

        $this->seed(OutreachDefaultsSeeder::class);
        $this->seed(OutreachDefaultsSeeder::class);

        $this->assertSame(5, OutreachSender::query()->count());
        $this->assertSame(4, OutreachTemplate::query()->count());
        $this->assertTrue(OutreachSender::query()->where('from_email', 'hello@folixdesk.com')->exists());
        $this->assertTrue(OutreachSender::query()->where('from_email', 'support@folixdesk.com')->exists());
        $this->assertTrue(OutreachSender::query()->where('from_email', 'kenneth@folixdesk.com')->exists());
        $this->assertTrue(OutreachSender::query()->where('from_email', 'michael@folixdesk.com')->exists());

        $bisayaTemplate = OutreachTemplate::query()->where('name', 'Quick Local Intro (EN + Bisaya)')->first();
        $this->assertNotNull($bisayaTemplate);
        $this->assertSame(OutreachTemplateRenderer::DEFAULT_CTA_LABEL, $bisayaTemplate->cta_label);
        $this->assertStringContainsString('{{business_name}}', $bisayaTemplate->body_text);
        $this->assertStringContainsString('{{site_url}}', $bisayaTemplate->body_text);
        $this->assertStringContainsString('Maayong adlaw, {{business_name}}!', $bisayaTemplate->body_text);
        $this->assertStringContainsString("\n\nMaayong adlaw, {{business_name}}!", $bisayaTemplate->body_text);

        $admin = $this->createSuperAdmin();
        $sender = OutreachSender::query()->firstOrFail();

        // Cancel test
        $activeCampaign = OutreachCampaign::query()->create([
            'sender_id' => $sender->id,
            'name' => 'Active Cancel Test',
            'subject' => 'Hi',
            'body_text' => 'Body',
            'delay_seconds' => 45,
            'status' => OutreachCampaign::STATUS_QUEUED,
            'total_count' => 2,
            'created_by' => $admin->id,
        ]);
        $sentRow = OutreachRecipient::query()->create([
            'campaign_id' => $activeCampaign->id,
            'email' => 'sent@clinic.ph',
            'status' => OutreachRecipient::STATUS_SENT,
            'sent_at' => CarbonImmutable::now(),
        ]);
        $queuedRow = OutreachRecipient::query()->create([
            'campaign_id' => $activeCampaign->id,
            'email' => 'queued@clinic.ph',
            'status' => OutreachRecipient::STATUS_QUEUED,
        ]);

        $this->actingAs($admin)
            ->postJson("/admin/outreach/campaigns/{$activeCampaign->id}/cancel")
            ->assertOk()
            ->assertJsonPath('campaign.status', OutreachCampaign::STATUS_CANCELLED)
            ->assertJsonPath('campaign.sent_count', 1)
            ->assertJsonPath('campaign.skipped_count', 1);

        $this->assertSame(OutreachRecipient::STATUS_SENT, $sentRow->fresh()?->status);
        $this->assertSame(OutreachRecipient::SKIP_CANCELLED, $queuedRow->fresh()?->skip_reason);

        // Retry failed test
        $failedCampaign = OutreachCampaign::query()->create([
            'sender_id' => $sender->id,
            'name' => 'Retry Test',
            'subject' => 'Hi',
            'body_text' => 'Body',
            'delay_seconds' => 30,
            'status' => OutreachCampaign::STATUS_FAILED,
            'total_count' => 1,
            'failed_count' => 1,
            'created_by' => $admin->id,
        ]);
        $failedRow = OutreachRecipient::query()->create([
            'campaign_id' => $failedCampaign->id,
            'email' => 'retry@clinic.ph',
            'status' => OutreachRecipient::STATUS_FAILED,
            'error_message' => 'Temporary timeout',
        ]);

        $this->actingAs($admin)
            ->postJson("/admin/outreach/campaigns/{$failedCampaign->id}/retry-failed")
            ->assertOk()
            ->assertJsonPath('campaign.status', OutreachCampaign::STATUS_QUEUED)
            ->assertJsonPath('campaign.failed_count', 0)
            ->assertJsonPath('campaign.pending_count', 1);

        $this->assertSame(OutreachRecipient::STATUS_QUEUED, $failedRow->fresh()?->status);
        $this->assertNull($failedRow->fresh()?->error_message);

        Bus::assertBatched(static fn (PendingBatch $batch): bool => $batch->jobs->count() === 1);
    }

    public function test_non_production_resend_override_uses_configured_from_address_and_preserves_reply_to(): void
    {
        Mail::fake();

        $admin = $this->createSuperAdmin();
        $aliasSender = $this->createDefaultSender([
            'label' => 'Folix Support',
            'from_name' => 'Folix Desk Support',
            'from_email' => 'support@folixdesk.com',
            'reply_to_email' => 'support@folixdesk.com',
            'mailer_mode' => OutreachSender::MAILER_CUSTOM_SMTP,
            'smtp_host' => 'smtp.hostinger.com',
            'smtp_port' => 587,
            'smtp_encryption' => OutreachSender::ENCRYPTION_TLS,
            'smtp_username' => 'support@folixdesk.com',
            'smtp_password' => 'TempPass123!',
            'is_default' => false,
        ]);

        config()->set('mail.default', 'resend');
        config()->set('mail.from.address', 'noreply@folix.dykennethryan.com');

        $this->actingAs($admin)
            ->postJson('/admin/outreach/test', [
                'sender_id' => $aliasSender->id,
                'recipient_email' => 'admin@folixdesk.com',
                'subject' => 'Quick test',
                'body_text' => 'Hi {{business_name}}',
            ])
            ->assertOk()
            ->assertJsonFragment([
                'message' => 'Test email sent to admin@folixdesk.com (via noreply@folix.dykennethryan.com in non-production).',
            ]);

        Mail::assertSent(OutreachEmail::class, static function (OutreachEmail $mail): bool {
            return $mail->fromEmail === 'noreply@folix.dykennethryan.com'
                && $mail->fromName === 'Folix Desk Support'
                && $mail->replyToEmail === 'support@folixdesk.com';
        });

        config()->set('mail.default', 'array');
        $mailerService = app(OutreachMailerService::class);
        $this->assertFalse($mailerService->usesLocalResendOverride());
        $this->assertSame('support@folixdesk.com', $mailerService->effectiveFromEmail($aliasSender));
    }

    public function test_outreach_email_renders_inline_cta_button_and_plain_text_without_trackers(): void
    {
        $renderer = app(OutreachTemplateRenderer::class);

        $rendered = $renderer->render(
            'Quick intro for {{business_name}}',
            "Hi {{business_name}},\n\nTry it free for 30 days: {{site_url}}\n\nBest,\n{{sender_name}}",
            [
                'business_name' => 'Glow Salon',
                'sender_name' => 'Kenneth Ryan Dy',
                'site_url' => 'https://folixdesk.com',
            ],
            'Try Free for 30 Days',
        );

        $this->assertSame('Try Free for 30 Days', $rendered['cta_label']);
        $this->assertSame('https://folixdesk.com', $rendered['cta_url']);

        $mailable = new OutreachEmail(
            fromEmail: 'kennethryandy@folixdesk.com',
            fromName: 'Kenneth Ryan Dy',
            replyToEmail: 'kennethryandy@folixdesk.com',
            renderedSubject: $rendered['subject'],
            plainTextBody: $rendered['text'],
            safeHtmlBody: $rendered['html'],
            ctaLabel: $rendered['cta_label'],
            ctaUrl: $rendered['cta_url'],
        );

        $renderedMessage = $mailable->render();
        $this->assertStringContainsString('background-color:#059669', $renderedMessage);
        $this->assertStringContainsString('href="https://folixdesk.com"', $renderedMessage);
        $this->assertStringContainsString('>Try Free for 30 Days</a>', $renderedMessage);
        $this->assertStringContainsString('Hi Glow Salon,', $renderedMessage);
        $this->assertStringNotContainsString('<img', Str::lower($renderedMessage));

        $plainView = view('emails.outreach-text', ['plainTextBody' => $rendered['text']])->render();
        $this->assertStringContainsString('https://folixdesk.com', $plainView);
        $this->assertStringNotContainsString('background-color:#059669', $plainView);
        $this->assertStringNotContainsString('<a ', $plainView);

        // Blank cta_label omits the CTA button cleanly
        $noButtonRendered = $renderer->render(
            'Quick intro',
            'Visit {{site_url}}',
            ['site_url' => 'https://folixdesk.com'],
            '   ',
        );
        $this->assertNull($noButtonRendered['cta_label']);

        $noButtonMailable = new OutreachEmail(
            fromEmail: 'kennethryandy@folixdesk.com',
            fromName: 'Kenneth Ryan Dy',
            replyToEmail: 'kennethryandy@folixdesk.com',
            renderedSubject: $noButtonRendered['subject'],
            plainTextBody: $noButtonRendered['text'],
            safeHtmlBody: $noButtonRendered['html'],
            ctaLabel: $noButtonRendered['cta_label'],
            ctaUrl: $noButtonRendered['cta_url'],
        );
        $noButtonHtml = $noButtonMailable->render();
        $this->assertStringNotContainsString('background-color:#059669', $noButtonHtml);
        $this->assertStringContainsString('href="https://folixdesk.com"', $noButtonHtml);
    }

    public function test_outreach_email_escapes_xss_and_validates_site_url_scheme(): void
    {
        $renderer = app(OutreachTemplateRenderer::class);

        $rendered = $renderer->render(
            'Hi {{business_name}}',
            "Hi {{business_name}},\n\n<img src=x onerror=alert(1)>\n{{site_url}}",
            [
                'business_name' => '<script>alert(1)</script> & "Clinic"',
                'site_url' => 'javascript:alert(1)',
            ],
            'Try <b>"Now"</b> <script>x</script>',
        );

        $this->assertSame('https://folixdesk.com', $rendered['cta_url']);
        $this->assertStringNotContainsString('javascript:', Str::lower($rendered['text']));
        $this->assertStringNotContainsString('javascript:', Str::lower($rendered['html']));
        $this->assertStringNotContainsString('<script>', $rendered['html']);
        $this->assertStringNotContainsString('<img', Str::lower($rendered['html']));
        $this->assertStringContainsString('&lt;script&gt;alert(1)&lt;/script&gt;', $rendered['html']);
        $this->assertStringContainsString('&quot;Clinic&quot;', $rendered['html']);

        $mailable = new OutreachEmail(
            fromEmail: 'kennethryandy@folixdesk.com',
            fromName: 'Kenneth Ryan Dy',
            replyToEmail: 'kennethryandy@folixdesk.com',
            renderedSubject: $rendered['subject'],
            plainTextBody: $rendered['text'],
            safeHtmlBody: $rendered['html'],
            ctaLabel: $rendered['cta_label'],
            ctaUrl: $rendered['cta_url'],
        );

        $html = $mailable->render();
        $this->assertStringNotContainsString('<script>', $html);
        $this->assertStringNotContainsString('<img', Str::lower($html));
        $this->assertStringNotContainsString('javascript:', Str::lower($html));
        $this->assertStringContainsString('href="https://folixdesk.com"', $html);
        $this->assertStringContainsString('&lt;b&gt;&quot;Now&quot;&lt;/b&gt; &lt;script&gt;x&lt;/script&gt;', $html);

        // Direct defense-in-depth on OutreachEmail when passed an invalid ctaUrl
        $unsafeUrlMailable = new OutreachEmail(
            fromEmail: 'kennethryandy@folixdesk.com',
            fromName: 'Kenneth Ryan Dy',
            replyToEmail: 'kennethryandy@folixdesk.com',
            renderedSubject: 'Test',
            plainTextBody: 'Hello',
            safeHtmlBody: '<p>Hello</p>',
            ctaLabel: 'Click Me',
            ctaUrl: 'javascript:alert(1)',
        );
        $unsafeHtml = $unsafeUrlMailable->render();
        $this->assertStringNotContainsString('javascript:', Str::lower($unsafeHtml));
        $this->assertStringNotContainsString('background-color:#059669', $unsafeHtml);
    }

    public function test_test_send_campaign_persistence_and_job_handle_optional_cta_label(): void
    {
        Mail::fake();
        Bus::fake();

        $admin = $this->createSuperAdmin();
        $sender = $this->createDefaultSender();

        $this->actingAs($admin)
            ->postJson('/admin/outreach/test', [
                'sender_id' => $sender->id,
                'recipient_email' => 'admin@folixdesk.com',
                'subject' => 'Intro for {{business_name}}',
                'body_text' => 'Check {{site_url}}',
                'cta_label' => 'Start Free Trial',
            ])
            ->assertOk();

        Mail::assertSent(OutreachEmail::class, static function (OutreachEmail $mail): bool {
            return $mail->ctaLabel === 'Start Free Trial'
                && $mail->ctaUrl === 'https://folixdesk.com';
        });

        $this->actingAs($admin)
            ->post('/admin/outreach/campaigns', [
                'name' => 'CTA Campaign',
                'sender_id' => $sender->id,
                'subject' => 'Intro for {{business_name}}',
                'body_text' => 'Check {{site_url}}',
                'cta_label' => 'Try Free for 30 Days',
                'delay_seconds' => 45,
                'recipients' => [
                    ['email' => 'cta@clinic.ph', 'business_name' => 'CTA Clinic'],
                ],
            ])
            ->assertRedirect();

        $campaign = OutreachCampaign::query()->where('name', 'CTA Campaign')->firstOrFail();
        $this->assertSame('Try Free for 30 Days', $campaign->cta_label);

        $recipientWithCta = OutreachRecipient::query()->where('campaign_id', $campaign->id)->firstOrFail();

        // Backwards-compatible legacy campaign with null cta_label
        $legacyCampaign = OutreachCampaign::query()->create([
            'sender_id' => $sender->id,
            'name' => 'Legacy Campaign',
            'subject' => 'Legacy Subject',
            'body_text' => 'Legacy body {{site_url}}',
            'cta_label' => null,
            'delay_seconds' => 45,
            'status' => OutreachCampaign::STATUS_QUEUED,
            'total_count' => 1,
            'created_by' => $admin->id,
        ]);
        $legacyRecipient = OutreachRecipient::query()->create([
            'campaign_id' => $legacyCampaign->id,
            'email' => 'legacy@clinic.ph',
            'status' => OutreachRecipient::STATUS_QUEUED,
        ]);

        Mail::fake();
        $mailerService = app(OutreachMailerService::class);
        $renderer = app(OutreachTemplateRenderer::class);
        $campaignService = app(OutreachCampaignService::class);

        (new SendOutreachEmailJob($recipientWithCta->id))->handle($mailerService, $renderer, $campaignService);
        (new SendOutreachEmailJob($legacyRecipient->id))->handle($mailerService, $renderer, $campaignService);

        Mail::assertSent(OutreachEmail::class, static fn (OutreachEmail $mail): bool => $mail->hasTo('cta@clinic.ph') && $mail->ctaLabel === 'Try Free for 30 Days');
        Mail::assertSent(OutreachEmail::class, static fn (OutreachEmail $mail): bool => $mail->hasTo('legacy@clinic.ph') && $mail->ctaLabel === null);

        // Template CRUD persists cta_label
        $tplResp = $this->actingAs($admin)->postJson('/admin/outreach/templates', [
            'name' => 'Custom CTA Template',
            'category' => OutreachTemplate::CATEGORY_CUSTOM,
            'subject' => 'Hello',
            'body_text' => 'Body {{site_url}}',
            'cta_label' => 'Book a Demo',
        ])->assertCreated()
            ->assertJsonPath('template.cta_label', 'Book a Demo');

        $tplId = (string) $tplResp->json('template.id');
        $this->actingAs($admin)->patchJson("/admin/outreach/templates/{$tplId}", [
            'name' => 'Custom CTA Template',
            'category' => OutreachTemplate::CATEGORY_CUSTOM,
            'subject' => 'Hello',
            'body_text' => 'Body {{site_url}}',
            'cta_label' => '',
        ])->assertOk()
            ->assertJsonPath('template.cta_label', null);
    }
}
