<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Mail\TrialActivatedNotificationMail;
use App\Mail\TrialActivationMail;
use App\Mail\TrialRequestNotificationMail;
use App\Models\Organization;
use App\Models\TrialRequest;
use App\Models\User;
use App\Services\ModuleAccessService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldQueueAfterCommit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class TrialSignupTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('services.turnstile.secret_key', 'test-turnstile-secret');
        config()->set('folix.trial.allowed_origins', [
            'https://folixdesk.com',
            'https://www.folixdesk.com',
        ]);
        config()->set('folix.trial.notification_email', 'kenneth@folixdesk.com');
        config()->set('folix.trial.reply_to_address', 'kenneth@folixdesk.com');
        config()->set('folix.trial.reply_to_name', 'Kenneth from Folix');
        config()->set('folix.trial.token_ttl_hours', 24);
        config()->set('folix.trial.default_duration_days', 30);
        config()->set('folix.trial.marketing_url', 'https://folixdesk.com');

        RateLimiter::clear('public-trial-request');
    }

    public function test_new_mailables_implement_should_queue_after_commit_with_retry_defaults(): void
    {
        $mailableClasses = [
            TrialActivationMail::class,
            TrialRequestNotificationMail::class,
            TrialActivatedNotificationMail::class,
        ];

        foreach ($mailableClasses as $class) {
            $reflection = new \ReflectionClass($class);
            $this->assertTrue($reflection->implementsInterface(ShouldQueue::class), "{$class} must implement ShouldQueue.");
            $this->assertTrue($reflection->implementsInterface(ShouldQueueAfterCommit::class), "{$class} must implement ShouldQueueAfterCommit.");

            $defaults = $reflection->getDefaultProperties();
            $this->assertSame(3, $defaults['tries'] ?? null);
            $this->assertSame([10, 60, 300], $defaults['backoff'] ?? null);
        }
    }

    public function test_valid_trial_request_creates_hashed_record_and_sends_emails(): void
    {
        Http::fake([
            'https://challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response(['success' => true], 200),
        ]);
        Mail::fake();

        $response = $this->postJson('/api/v1/public/trial-requests', [
            'name' => '  Maria Santos  ',
            'email' => '  Maria@Example.com  ',
            'business_name' => '  Santos Studio  ',
            'turnstile_token' => 'valid-turnstile-token',
            'source' => 'pricing-hero',
            'plan' => 'standard',
        ], [
            'Origin' => 'https://folixdesk.com',
        ]);

        $response->assertCreated()
            ->assertJsonStructure(['message', 'email', 'expires_in_hours'])
            ->assertJsonPath('email', 'maria@example.com')
            ->assertJsonPath('expires_in_hours', 24)
            ->assertHeader('Access-Control-Allow-Origin', 'https://folixdesk.com');

        $this->assertDatabaseCount('trial_requests', 1);
        $this->assertDatabaseCount('organizations', 0);
        $this->assertDatabaseCount('users', 0);

        $trialRequest = TrialRequest::query()->firstOrFail();
        $this->assertSame('Maria Santos', $trialRequest->name);
        $this->assertSame('maria@example.com', $trialRequest->email);
        $this->assertSame('Santos Studio', $trialRequest->business_name);
        $this->assertSame('pricing-hero', $trialRequest->source);
        $this->assertSame('standard', $trialRequest->plan);
        $this->assertSame(64, strlen($trialRequest->token_hash));
        $this->assertNull($trialRequest->activated_at);
        $this->assertNull($trialRequest->organization_id);
        $this->assertNull($trialRequest->user_id);

        $capturedToken = '';

        Mail::assertQueued(TrialActivationMail::class, function (TrialActivationMail $mail) use ($trialRequest, &$capturedToken): bool {
            $path = (string) parse_url($mail->activationUrl, PHP_URL_PATH);
            $plainToken = basename($path);
            $capturedToken = $plainToken;
            $rendered = $mail->render();

            $hasButtonStyles = preg_match('/<a\b[^>]*class="button button-primary"[^>]*style="([^"]*)"/', $rendered, $buttonMatches) === 1
                && str_contains($buttonMatches[1], 'word-break: normal')
                && str_contains($buttonMatches[1], 'overflow-wrap: normal')
                && str_contains($buttonMatches[1], 'text-align: center')
                && ! str_contains($buttonMatches[1], 'word-break: break-all');

            return $mail->hasTo('maria@example.com')
                && $mail->hasReplyTo('kenneth@folixdesk.com', 'Kenneth from Folix')
                && $mail->envelope()->subject === 'Activate your Folix workspace — Santos Studio'
                && hash('sha256', $plainToken) === $trialRequest->token_hash
                && str_contains($rendered, 'Activate Workspace')
                && $hasButtonStyles
                && ! str_contains(strtolower($rendered), 'temporary password')
                && ! str_contains(strtolower($rendered), 'clinic');
        });

        $this->assertNotSame('', $capturedToken);

        Mail::assertQueued(TrialRequestNotificationMail::class, function (TrialRequestNotificationMail $mail): bool {
            return $mail->hasTo('kenneth@folixdesk.com')
                && $mail->hasReplyTo('maria@example.com', 'Maria Santos')
                && $mail->envelope()->subject === 'New Folix Trial Request — Santos Studio'
                && $mail->source === 'pricing-hero'
                && $mail->plan === 'standard';
        });

        // Re-requesting with the same unactivated email refreshes the token in-place.
        $previousHash = $trialRequest->token_hash;
        $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Maria Clara Santos',
            'email' => 'maria@example.com',
            'business_name' => 'Santos Creative Studio',
            'turnstile_token' => 'valid-turnstile-token-2',
        ])->assertCreated();

        $this->assertDatabaseCount('trial_requests', 1);
        $refreshed = $trialRequest->fresh();
        $this->assertInstanceOf(TrialRequest::class, $refreshed);
        $this->assertNotSame($previousHash, $refreshed->token_hash);
        $this->assertSame('Maria Clara Santos', $refreshed->name);
        $this->assertSame('Santos Creative Studio', $refreshed->business_name);
    }

    public function test_failed_turnstile_returns_422_without_creating_record_or_sending_mail(): void
    {
        Http::fake([
            'https://challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response(['success' => false], 200),
        ]);
        Mail::fake();

        $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Bot User',
            'email' => 'bot@example.com',
            'business_name' => 'Bot Shop',
            'turnstile_token' => 'invalid-token',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['turnstile_token']);

        $this->assertDatabaseCount('trial_requests', 0);
        Mail::assertNothingQueued();

        // Missing secret key must fail closed.
        config()->set('services.turnstile.secret_key', '');

        $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'No Secret User',
            'email' => 'nosecret@example.com',
            'business_name' => 'No Secret Shop',
            'turnstile_token' => 'some-token',
        ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['turnstile_token']);

        $this->assertDatabaseCount('trial_requests', 0);
        Mail::assertNothingQueued();
    }

    public function test_existing_user_email_returns_422_with_login_url(): void
    {
        Http::fake([
            'https://challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response(['success' => true], 200),
        ]);
        Mail::fake();

        User::factory()->create([
            'email' => 'owner@existing.com',
        ]);

        $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Existing Owner',
            'email' => 'OWNER@EXISTING.COM',
            'business_name' => 'Duplicate Workspace',
            'turnstile_token' => 'valid-token',
        ])
            ->assertUnprocessable()
            ->assertJsonPath('login_url', route('login'))
            ->assertJsonValidationErrors(['email']);

        $this->assertDatabaseCount('trial_requests', 0);
        $this->assertDatabaseCount('organizations', 0);
        Mail::assertNothingQueued();
    }

    public function test_cors_headers_for_allowed_and_disallowed_origins_without_affecting_desktop(): void
    {
        Http::fake([
            'https://challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response(['success' => true], 200),
        ]);
        Mail::fake();

        // Allowed preflight
        $allowedPreflight = $this->call('OPTIONS', '/api/v1/public/trial-requests', [], [], [], [
            'HTTP_ORIGIN' => 'https://folixdesk.com',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
            'HTTP_ACCESS_CONTROL_REQUEST_HEADERS' => 'Content-Type, Accept',
        ]);
        $allowedPreflight->assertNoContent()
            ->assertHeader('Access-Control-Allow-Origin', 'https://folixdesk.com');
        $this->assertStringContainsString('POST', (string) $allowedPreflight->headers->get('Access-Control-Allow-Methods'));

        // Allowed POST (422 validation error should still include CORS header)
        $allowedErrorPost = $this->postJson('/api/v1/public/trial-requests', [], [
            'Origin' => 'https://www.folixdesk.com',
        ]);
        $allowedErrorPost->assertUnprocessable()
            ->assertHeader('Access-Control-Allow-Origin', 'https://www.folixdesk.com');

        // Disallowed preflight
        $disallowedPreflight = $this->call('OPTIONS', '/api/v1/public/trial-requests', [], [], [], [
            'HTTP_ORIGIN' => 'https://evil.example.com',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
        ]);
        $disallowedPreflight->assertNoContent();
        $this->assertNull($disallowedPreflight->headers->get('Access-Control-Allow-Origin'));

        // Disallowed POST
        $disallowedPost = $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Disallowed Origin',
            'email' => 'disallowed@example.com',
            'business_name' => 'Evil Shop',
            'turnstile_token' => 'valid-token',
        ], [
            'Origin' => 'https://evil.example.com',
        ]);
        $disallowedPost->assertCreated();
        $this->assertNull($disallowedPost->headers->get('Access-Control-Allow-Origin'));

        // Desktop Sync CORS must remain untouched.
        $desktopPreflight = $this->call('OPTIONS', '/api/v1/desktop/auth/login', [], [], [], [
            'HTTP_ORIGIN' => 'tauri://localhost',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
            'HTTP_ACCESS_CONTROL_REQUEST_HEADERS' => 'Content-Type, Authorization',
        ]);
        $desktopPreflight->assertHeader('Access-Control-Allow-Origin', 'tauri://localhost');
    }

    public function test_rate_limiter_enforces_ip_and_email_thresholds(): void
    {
        Http::fake([
            'https://challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response(['success' => true], 200),
        ]);
        Mail::fake();

        // Per-email limit: 3/hour (from same email)
        for ($i = 1; $i <= 3; $i++) {
            $this->postJson('/api/v1/public/trial-requests', [
                'name' => 'Rate Limit User',
                'email' => 'limited@example.com',
                'business_name' => 'Limited Shop',
                'turnstile_token' => "token-{$i}",
            ], [
                'Origin' => 'https://folixdesk.com',
            ])->assertCreated();
        }

        $emailLimited = $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Rate Limit User',
            'email' => 'limited@example.com',
            'business_name' => 'Limited Shop',
            'turnstile_token' => 'token-4',
        ], [
            'Origin' => 'https://folixdesk.com',
        ]);
        $emailLimited->assertTooManyRequests()
            ->assertHeader('Access-Control-Allow-Origin', 'https://folixdesk.com');

        // Per-IP limit: 5/minute across distinct emails (3 already sent above + 2 more = 5, 6th returns 429)
        $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Another User 4',
            'email' => 'user4@example.com',
            'business_name' => 'Shop 4',
            'turnstile_token' => 'token-ip-4',
        ])->assertCreated();

        $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Another User 5',
            'email' => 'user5@example.com',
            'business_name' => 'Shop 5',
            'turnstile_token' => 'token-ip-5',
        ])->assertCreated();

        $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Another User 6',
            'email' => 'user6@example.com',
            'business_name' => 'Shop 6',
            'turnstile_token' => 'token-ip-6',
        ])->assertTooManyRequests();
    }

    public function test_end_to_end_activation_provisions_workspace_and_rejects_reuse_or_expired_tokens(): void
    {
        config()->set('folix.allow_registration', false);

        Http::fake([
            'https://challenges.cloudflare.com/turnstile/v0/siteverify' => Http::response(['success' => true], 200),
        ]);
        Mail::fake();

        $this->postJson('/api/v1/public/trial-requests', [
            'name' => 'Juan Dela Cruz',
            'email' => 'juan@delacruz.ph',
            'business_name' => 'Dela Cruz Grooming',
            'turnstile_token' => 'valid-token',
            'source' => 'footer-cta',
            'plan' => 'free_trial',
        ])->assertCreated();

        $plainToken = '';
        Mail::assertQueued(TrialActivationMail::class, function (TrialActivationMail $mail) use (&$plainToken): bool {
            $plainToken = basename((string) parse_url($mail->activationUrl, PHP_URL_PATH));

            return true;
        });

        // Invalid token state
        $this->get('/trial/activate/nonexistent-token')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('auth/activate-trial')
                ->where('status', 'invalid')
                ->where('trial', null)
            );

        // Valid token preview
        $this->get("/trial/activate/{$plainToken}")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('auth/activate-trial')
                ->where('status', 'pending')
                ->where('trial.businessName', 'Dela Cruz Grooming')
                ->where('trial.ownerName', 'Juan Dela Cruz')
                ->where('trial.email', 'juan@delacruz.ph')
                ->where('trialDurationDays', 30)
            );

        // Activation provisions Organization + Owner and logs in
        $this->post("/trial/activate/{$plainToken}", [
            'password' => 'StrongPass#2026!',
            'password_confirmation' => 'StrongPass#2026!',
        ])->assertRedirect(route('dashboard'));

        $this->assertAuthenticated();

        $owner = User::query()->where('email', 'juan@delacruz.ph')->firstOrFail();
        $organization = Organization::query()->where('name', 'Dela Cruz Grooming')->firstOrFail();
        $trialRequest = TrialRequest::query()->firstOrFail();

        $this->assertNotNull($owner->email_verified_at);
        $this->assertFalse((bool) $owner->must_change_password);
        $this->assertTrue($owner->hasWorkspaceRole(OrganizationRole::Owner, $organization));
        $this->assertSame(Organization::PLAN_FREE_TRIAL, $organization->plan_tier);
        $this->assertSame(Organization::SUBSCRIPTION_PENDING_TRIAL, $organization->subscription_status);
        $this->assertSame(30, $organization->trial_duration_days);
        $this->assertNull($organization->onboarding_completed_at);

        $modules = app(ModuleAccessService::class);
        $this->assertSame(
            [ModuleAccessService::MODULE_RETAIL_INVENTORY, ModuleAccessService::MODULE_COUNTER_CHECKOUT],
            $modules->entitledAddonKeys($organization),
        );
        $this->assertTrue($modules->isActive($organization, ModuleAccessService::MODULE_COMMUNICATION_LOG));
        $this->assertTrue($modules->isActive($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY));
        $this->assertTrue($modules->isActive($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT));

        $this->assertNotNull($trialRequest->activated_at);
        $this->assertSame($organization->id, $trialRequest->organization_id);
        $this->assertSame($owner->id, $trialRequest->user_id);

        Mail::assertQueued(TrialActivatedNotificationMail::class, function (TrialActivatedNotificationMail $mail): bool {
            return $mail->hasTo('kenneth@folixdesk.com')
                && $mail->hasReplyTo('juan@delacruz.ph', 'Juan Dela Cruz')
                && $mail->envelope()->subject === 'Folix Trial Activated — Dela Cruz Grooming';
        });

        // Reusing activated token must show activated status and reject POST without creating duplicates
        auth()->logout();

        $this->get("/trial/activate/{$plainToken}")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('auth/activate-trial')
                ->where('status', 'activated')
            );

        $this->post("/trial/activate/{$plainToken}", [
            'password' => 'AnotherPass#2026!',
            'password_confirmation' => 'AnotherPass#2026!',
        ])->assertSessionHasErrors(['token']);

        $this->assertDatabaseCount('organizations', 1);
        $this->assertDatabaseCount('users', 1);

        // Expired token must show expired status and reject POST
        $expiredPlainToken = str_repeat('e', 64);
        TrialRequest::query()->create([
            'name' => 'Expired User',
            'email' => 'expired@example.com',
            'business_name' => 'Expired Biz',
            'token_hash' => hash('sha256', $expiredPlainToken),
            'expires_at' => now()->subMinute(),
        ]);

        $this->get("/trial/activate/{$expiredPlainToken}")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('auth/activate-trial')
                ->where('status', 'expired')
            );

        $this->post("/trial/activate/{$expiredPlainToken}", [
            'password' => 'StrongPass#2026!',
            'password_confirmation' => 'StrongPass#2026!',
        ])->assertSessionHasErrors(['token']);

        $this->assertDatabaseCount('organizations', 1);
        $this->assertDatabaseCount('users', 1);
    }
}
