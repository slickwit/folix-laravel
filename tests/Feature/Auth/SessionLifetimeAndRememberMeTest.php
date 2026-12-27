<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

class SessionLifetimeAndRememberMeTest extends TestCase
{
    use RefreshDatabase;

    public function test_session_lifetime_defaults_to_12_hours_and_remember_duration_is_capped_to_30_days(): void
    {
        $previousEnv = getenv('SESSION_LIFETIME');
        $hadServerKey = array_key_exists('SESSION_LIFETIME', $_SERVER);
        $previousServer = $_SERVER['SESSION_LIFETIME'] ?? null;
        $hadEnvKey = array_key_exists('SESSION_LIFETIME', $_ENV);
        $previousEnvArray = $_ENV['SESSION_LIFETIME'] ?? null;

        putenv('SESSION_LIFETIME');
        unset($_SERVER['SESSION_LIFETIME'], $_ENV['SESSION_LIFETIME']);

        try {
            $sessionConfig = require config_path('session.php');
        } finally {
            if ($previousEnv !== false) {
                putenv("SESSION_LIFETIME={$previousEnv}");
            }
            if ($hadServerKey) {
                $_SERVER['SESSION_LIFETIME'] = $previousServer;
            }
            if ($hadEnvKey) {
                $_ENV['SESSION_LIFETIME'] = $previousEnvArray;
            }
        }

        $this->assertSame(720, $sessionConfig['lifetime']);
        $this->assertSame(43200, config('auth.guards.web.remember'));
    }

    public function test_login_with_remember_me_sets_cookie_capped_to_approximately_30_days(): void
    {
        $user = User::factory()->create();

        $before = now()->getTimestamp();

        $response = $this->post(route('login.store'), [
            'email' => $user->email,
            'password' => 'password',
            'remember' => 'on',
        ]);

        $response->assertRedirect(route('dashboard', absolute: false));
        $this->assertAuthenticatedAs($user);

        $recallerName = Auth::guard('web')->getRecallerName();
        $cookie = $response->getCookie($recallerName, decrypt: false);

        $this->assertNotNull($cookie, 'Expected remember-me recaller cookie to be set.');

        $expiresAt = $cookie->getExpiresTime();
        $expectedSeconds = 43200 * 60; // 30 days

        $this->assertGreaterThanOrEqual($before + $expectedSeconds - 120, $expiresAt);
        $this->assertLessThanOrEqual($before + $expectedSeconds + 120, $expiresAt);
        $this->assertLessThan($before + (60 * 86400), $expiresAt, 'Recaller cookie must not use Laravel 400-day default.');
    }
}
