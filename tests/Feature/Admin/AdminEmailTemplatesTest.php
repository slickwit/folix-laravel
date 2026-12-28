<?php

namespace Tests\Feature\Admin;

use App\Enums\OrganizationRole;
use App\Mail\ManagedTemplateTestMail;
use App\Mail\TrialActivationMail;
use App\Mail\TrialRequestNotificationMail;
use App\Models\EmailTemplate;
use App\Models\Organization;
use App\Models\User;
use App\Services\EmailTemplateService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class AdminEmailTemplatesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('services.turnstile.secret_key', 'test-turnstile-secret');
        config()->set('folix.trial.notification_email', 'kenneth@folixdesk.com');
        config()->set('folix.trial.reply_to_address', 'kenneth@folixdesk.com');
        config()->set('folix.trial.reply_to_name', 'Kenneth from Folix');
    }

    private function createSuperAdmin(): User
    {
        $admin = User::factory()->create([
            'email' => 'superadmin@folixdesk.com',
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

    public function test_non_super_admin_users_receive_403_across_all_email_template_routes(): void
    {
        $owner = $this->createRegularOwner();

        $this->actingAs($owner)->get('/admin/email-templates')->assertForbidden();
        $this->actingAs($owner)->postJson('/admin/email-templates/trial.activation/preview', [])->assertForbidden();
        $this->actingAs($owner)->put('/admin/email-templates/trial.activation', [
            'subject' => 'Nope',
            'greeting' => 'Hi',
            'body_markdown' => 'Body',
            'cta_label' => 'Go',
            'footer_markdown' => '',
            'is_enabled' => true,
        ])->assertForbidden();
        $this->actingAs($owner)->delete('/admin/email-templates/trial.activation')->assertForbidden();
        $this->actingAs($owner)->postJson('/admin/email-templates/trial.activation/test', [
            'recipient_email' => 'owner@example.com',
        ])->assertForbidden();
    }

    public function test_super_admin_can_view_all_registered_email_triggers_with_defaults(): void
    {
        $admin = $this->createSuperAdmin();
        $expectedCount = count(app(EmailTemplateService::class)->definitions());

        $this->assertGreaterThanOrEqual(11, $expectedCount);

        $this->actingAs($admin)
            ->get('/admin/email-templates')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('admin/email-templates')
                ->has('templates', $expectedCount)
                ->where('initialSelectedKey', 'trial.activation')
                ->where('templates.0.key', 'trial.activation')
                ->where('templates.0.isCustomized', false)
                ->where('templates.0.isRequired', true)
                ->where('defaultTestEmail', 'superadmin@folixdesk.com')
                ->has('initialPreview.html')
                ->has('initialPreview.subject')
            );
    }

    public function test_customized_trial_activation_template_is_used_when_trial_request_fires(): void
    {
        Http::fake([
            'https://challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response(['success' => true], 200),
        ]);
        Mail::fake();

        $admin = $this->createSuperAdmin();

        $this->actingAs($admin)
            ->put('/admin/email-templates/trial.activation', [
                'subject' => 'Welcome aboard {{ business_name }}!',
                'greeting' => 'Hey {{ name }}!',
                'body_markdown' => 'Your custom **{{ business_name }}** workspace is ready. Valid for {{ expires_hours }} hours.',
                'cta_label' => 'Launch Now',
                'footer_markdown' => 'Reply anytime for custom setup help.',
                'is_enabled' => true,
            ])
            ->assertRedirect();

        $this->assertDatabaseHas('email_templates', [
            'key' => 'trial.activation',
            'subject' => 'Welcome aboard {{ business_name }}!',
            'cta_label' => 'Launch Now',
            'updated_by_user_id' => $admin->id,
        ]);

        $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Elena Cruz',
            'email' => 'elena@cruzstudio.ph',
            'business_name' => 'Cruz Studio',
            'turnstile_token' => 'valid-token',
        ])->assertCreated();

        Mail::assertQueued(TrialActivationMail::class, function (TrialActivationMail $mail): bool {
            $rendered = $mail->render();
            $hasMobileSafeButton = preg_match('/<a\b[^>]*class="button button-primary"[^>]*style="([^"]*)"/', $rendered, $matches) === 1
                && str_contains($matches[1], 'word-break: normal')
                && str_contains($matches[1], 'overflow-wrap: normal')
                && str_contains($matches[1], 'text-align: center')
                && ! str_contains($matches[1], 'word-break: break-all');

            return $mail->hasTo('elena@cruzstudio.ph')
                && $mail->hasReplyTo('kenneth@folixdesk.com', 'Kenneth from Folix')
                && $mail->envelope()->subject === 'Welcome aboard Cruz Studio!'
                && str_contains($rendered, 'Hey Elena Cruz!')
                && str_contains($rendered, 'Launch Now')
                && str_contains($rendered, '/trial/activate/')
                && str_contains($rendered, 'Reply anytime for custom setup help.')
                && $hasMobileSafeButton;
        });
    }

    public function test_raw_blade_and_script_tags_are_never_executed_and_are_escaped(): void
    {
        Http::fake([
            'https://challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response(['success' => true], 200),
        ]);
        Mail::fake();

        $admin = $this->createSuperAdmin();

        $this->actingAs($admin)
            ->put('/admin/email-templates/trial.activation', [
                'subject' => 'Test {{ 1+1 }} {{ business_name }}',
                'greeting' => 'Hi {{ name }}',
                'body_markdown' => 'Biz: {{ business_name }} | Calc: {{ 1+1 }} | @php echo "pwned_marker"; @endphp | <script>alert(1)</script> | [bad](javascript:alert(2))',
                'cta_label' => 'Activate Workspace',
                'footer_markdown' => 'Safe footer.',
                'is_enabled' => true,
            ])
            ->assertRedirect();

        $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Safe User',
            'email' => 'safe@example.com',
            'business_name' => 'Biz <script>alert(9)</script>',
            'turnstile_token' => 'valid-token',
        ])->assertCreated();

        Mail::assertQueued(TrialActivationMail::class, function (TrialActivationMail $mail): bool {
            $rendered = $mail->render();

            return str_contains($mail->envelope()->subject, '{{ 1+1 }}')
                && ! str_contains($rendered, '<script>')
                && ! str_contains($rendered, 'javascript:')
                && str_contains($rendered, '&lt;script&gt;alert(1)&lt;/script&gt;')
                && str_contains($rendered, '&lt;script&gt;alert(9)&lt;/script&gt;')
                && str_contains($rendered, '{{ 1+1 }}')
                && str_contains($rendered, '@php echo');
        });
    }

    public function test_cannot_disable_required_trigger_can_pause_optional_and_can_reset_to_default(): void
    {
        Http::fake([
            'https://challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response(['success' => true], 200),
        ]);
        Mail::fake();

        $admin = $this->createSuperAdmin();

        // Required trigger cannot be disabled.
        $this->actingAs($admin)
            ->from('/admin/email-templates')
            ->put('/admin/email-templates/trial.activation', [
                'subject' => 'Activate your Folix workspace — {{ business_name }}',
                'greeting' => 'Hi {{ name }},',
                'body_markdown' => 'Body copy',
                'cta_label' => 'Activate Workspace',
                'footer_markdown' => '',
                'is_enabled' => false,
            ])
            ->assertSessionHasErrors(['is_enabled']);

        $this->assertDatabaseCount('email_templates', 0);

        // Optional trigger CAN be paused, stopping emails cleanly.
        $this->actingAs($admin)
            ->put('/admin/email-templates/trial.request_notification', [
                'subject' => 'Custom Alert — {{ business_name }}',
                'greeting' => 'New lead',
                'body_markdown' => 'Lead for {{ business_name }}',
                'cta_label' => '',
                'footer_markdown' => '',
                'is_enabled' => false,
            ])
            ->assertRedirect();

        $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Lead Person',
            'email' => 'lead@example.com',
            'business_name' => 'Lead Shop',
            'turnstile_token' => 'valid-token',
        ])->assertCreated();

        Mail::assertQueued(TrialActivationMail::class);
        Mail::assertNotQueued(TrialRequestNotificationMail::class);

        // Reset deletes DB override and restores default enabled state.
        $this->actingAs($admin)
            ->delete('/admin/email-templates/trial.request_notification')
            ->assertRedirect();

        $this->assertNull(EmailTemplate::query()->where('key', 'trial.request_notification')->first());
        $this->assertTrue(app(EmailTemplateService::class)->isEnabled('trial.request_notification'));
    }

    public function test_preview_flags_unknown_variables_and_send_test_dispatches_prefixed_mailable(): void
    {
        Mail::fake();

        $reflection = new \ReflectionClass(ManagedTemplateTestMail::class);
        $this->assertTrue($reflection->implementsInterface(ShouldQueue::class));
        $this->assertTrue($reflection->implementsInterface(ShouldQueueAfterCommit::class));

        $admin = $this->createSuperAdmin();

        $this->actingAs($admin)
            ->postJson('/admin/email-templates/trial.activation/preview', [
                'subject' => 'Hello {{ business_name }} {{ fake_var }}',
                'greeting' => 'Hi {{ name }}',
                'body_markdown' => 'Draft with **bold** and {{ another_typo }}',
                'cta_label' => 'Activate Workspace',
                'footer_markdown' => 'Thanks!',
            ])
            ->assertOk()
            ->assertJsonPath('subject', 'Hello Santos Studio {{ fake_var }}')
            ->assertJsonPath('unknown_variables', ['fake_var', 'another_typo'])
            ->assertJson(fn ($json) => $json
                ->whereType('html', 'string')
                ->etc()
            );

        $this->actingAs($admin)
            ->postJson('/admin/email-templates/trial.activation/test', [
                'recipient_email' => 'qa@folixdesk.com',
                'subject' => 'Preview Subject {{ business_name }}',
                'greeting' => 'Hi {{ name }}',
                'body_markdown' => 'Test body copy for **{{ business_name }}**.',
                'cta_label' => 'Activate Workspace',
                'footer_markdown' => 'Test footer.',
            ])
            ->assertOk()
            ->assertJsonStructure(['message']);

        Mail::assertQueued(ManagedTemplateTestMail::class, function (ManagedTemplateTestMail $mail): bool {
            $rendered = $mail->render();

            return $mail->hasTo('qa@folixdesk.com')
                && $mail->envelope()->subject === '[TEST] Preview Subject Santos Studio'
                && str_contains($rendered, 'Santos Studio')
                && str_contains($rendered, 'Activate Workspace');
        });
    }

    public function test_footer_single_line_breaks_render_as_br_in_preview_and_sent_mail(): void
    {
        Http::fake([
            'https://challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response(['success' => true], 200),
        ]);
        Mail::fake();

        $admin = $this->createSuperAdmin();

        $previewResponse = $this->actingAs($admin)
            ->postJson('/admin/email-templates/trial.activation/preview', [
                'subject' => 'Activate your Folix workspace — {{ business_name }}',
                'greeting' => 'Hi {{ name }},',
                'body_markdown' => 'Line one\nLine two',
                'cta_label' => 'Activate Workspace',
                'footer_markdown' => "Warmly,\nKenneth\nFolix",
                'logo_mode' => 'folix',
            ])
            ->assertOk();

        $previewHtml = (string) $previewResponse->json('html');
        $this->assertMatchesRegularExpression('/Warmly,<br\s*\/?>\s*Kenneth<br\s*\/?>\s*Folix/', $previewHtml);
        $this->assertStringContainsString('data:image/png;base64,', $previewHtml);

        $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Linebreak User',
            'email' => 'lines@example.com',
            'business_name' => 'Linebreak Studio',
            'turnstile_token' => 'valid-token',
        ])->assertCreated();

        Mail::assertQueued(TrialActivationMail::class, function (TrialActivationMail $mail): bool {
            $rendered = $mail->render();

            return preg_match('/Warmly,<br\s*\/?>\s*Kenneth<br\s*\/?>\s*Folix/', $rendered) === 1
                && str_contains($rendered, 'brand/folix-wordmark.png');
        });
    }

    public function test_header_logo_modes_and_conditional_business_logo_fallback(): void
    {
        $admin = $this->createSuperAdmin();

        // Platform-level triggers reject organization logo mode.
        $this->actingAs($admin)
            ->from('/admin/email-templates')
            ->put('/admin/email-templates/trial.activation', [
                'subject' => 'Activate your Folix workspace — {{ business_name }}',
                'greeting' => 'Hi {{ name }},',
                'body_markdown' => 'Body copy',
                'cta_label' => 'Activate Workspace',
                'footer_markdown' => '',
                'logo_mode' => 'organization',
                'is_enabled' => true,
            ])
            ->assertSessionHasErrors(['logo_mode']);

        // Text-only mode omits header <img>.
        $nonePreview = $this->actingAs($admin)
            ->postJson('/admin/email-templates/trial.activation/preview', [
                'logo_mode' => 'none',
            ])
            ->assertOk();
        $this->assertStringNotContainsString('<img', (string) $nonePreview->json('html'));

        // Folix Icon Only mode renders the standalone mark and uses self-hosted Instrument Sans with no external font <link>.
        $iconPreview = $this->actingAs($admin)
            ->postJson('/admin/email-templates/trial.activation/preview', [
                'logo_mode' => 'folix_icon',
            ])
            ->assertOk()
            ->assertJsonPath('logo_mode', 'folix_icon');
        $iconHtml = (string) $iconPreview->json('html');
        $this->assertStringContainsString('data:image/png;base64,', $iconHtml);
        $this->assertStringContainsString('Instrument Sans', $iconHtml);
        $this->assertStringNotContainsString('<link', strtolower($iconHtml));
        $this->assertStringNotContainsString('fonts.googleapis.com', strtolower($iconHtml));

        $service = app(EmailTemplateService::class);
        $platformDef = $service->requireDefinition('trial.activation');
        $iconBranding = $service->resolveHeaderBranding($platformDef, 'folix_icon');
        $this->assertStringContainsString('brand/folix-icon.png', (string) $iconBranding['headerLogoUrl']);

        // Org-scoped trigger supports business logo preview with and without fallback.
        $withLogo = $this->actingAs($admin)
            ->postJson('/admin/email-templates/team.organization_invitation/preview', [
                'logo_mode' => 'organization',
                'simulate_business_logo' => true,
            ])
            ->assertOk()
            ->assertJsonPath('logo_fallback_active', false);
        $this->assertStringContainsString('data:image/svg+xml;base64,', (string) $withLogo->json('html'));

        $fallbackPreview = $this->actingAs($admin)
            ->postJson('/admin/email-templates/team.organization_invitation/preview', [
                'logo_mode' => 'organization',
                'simulate_business_logo' => false,
            ])
            ->assertOk()
            ->assertJsonPath('logo_fallback_active', true);
        $this->assertStringContainsString('data:image/png;base64,', (string) $fallbackPreview->json('html'));

        // Service-level conditional resolution: real org without logo falls back cleanly to Folix wordmark.
        $def = $service->requireDefinition('team.organization_invitation');
        $fallbackBranding = $service->resolveHeaderBranding($def, 'organization', null, 'No Logo Co.');
        $this->assertStringContainsString('brand/folix-wordmark.png', (string) $fallbackBranding['headerLogoUrl']);

        $customBranding = $service->resolveHeaderBranding(
            $def,
            'organization',
            'https://cdn.example.com/org-logo.png',
            'Custom Logo Co.',
        );
        $this->assertSame('https://cdn.example.com/org-logo.png', $customBranding['headerLogoUrl']);
        $this->assertSame('Custom Logo Co.', $customBranding['headerLogoAlt']);
    }
}
