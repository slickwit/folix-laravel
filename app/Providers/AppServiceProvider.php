<?php

namespace App\Providers;

use App\Models\Activity;
use App\Models\User;
use App\Services\CommunicationLogService;
use App\Services\EmailTemplateService;
use App\Services\ImpersonationService;
use App\Services\OnlineBooking\SubmitOnlineBookingService;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Auth\Events\Logout;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Date;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;
use Symfony\Component\Mime\Email;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->scoped(OrganizationContext::class);
        $this->app->scoped(ImpersonationService::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->configureDefaults();

        if (app()->environment(['production', 'staging'])) {
            URL::forceScheme('https');
        }

        Activity::creating(static function (Activity $activity): void {
            $impersonation = app(ImpersonationService::class);

            if (! $impersonation->isImpersonating()) {
                return;
            }

            $activity->properties = $impersonation->mergeAttributionProperties($activity->properties);
        });

        Event::listen(Logout::class, static function (): void {
            app(ImpersonationService::class)->clearIfPresent();
        });

        RateLimiter::for('public-intake', function (Request $request): Limit {
            $formParam = $request->route('intakeForm');
            $tokenKey = is_object($formParam) && isset($formParam->public_token)
                ? (string) $formParam->public_token
                : (string) $formParam;

            return Limit::perMinute(30)->by(strtolower($tokenKey).'|'.$request->ip());
        });

        RateLimiter::for('public-trial-request', function (Request $request): array {
            $limits = [
                Limit::perMinute(5)->by('trial-ip:'.($request->ip() ?: 'unknown')),
            ];

            $rawEmail = $request->input('email');
            $email = is_string($rawEmail) ? strtolower(trim($rawEmail)) : '';

            if ($email !== '') {
                $limits[] = Limit::perHour(3)->by('trial-email:'.hash('sha256', $email));
            }

            return $limits;
        });

        RateLimiter::for('admin-email-template-test', function (Request $request): Limit {
            $actor = $request->user();
            $key = $actor instanceof User ? 'user:'.$actor->id : 'ip:'.($request->ip() ?: 'unknown');

            return Limit::perMinute(5)->by('admin-email-test:'.$key);
        });

        RateLimiter::for('online-booking-read', function (Request $request): Limit {
            $slug = strtolower(trim((string) $request->route('slug', '')));

            return Limit::perMinute(60)->by('ob-read:'.$slug.'|'.($request->ip() ?: 'unknown'));
        });

        RateLimiter::for('online-booking-submit', function (Request $request): array {
            $slug = strtolower(trim((string) $request->route('slug', '')));
            $limits = [
                Limit::perMinutes(10, 8)->by('ob-ip:'.$slug.'|'.($request->ip() ?: 'unknown')),
            ];

            $rawPhone = $request->input('client_phone');
            if (is_string($rawPhone)) {
                $canonicalPhone = SubmitOnlineBookingService::canonicalPhoneDigits($rawPhone);
                if (strlen($canonicalPhone) >= 7) {
                    $limits[] = Limit::perMinutes(10, 3)->by('ob-phone:'.$slug.'|'.hash('sha256', $canonicalPhone));
                }
            }

            return $limits;
        });

        ResetPassword::toMailUsing(static function (object $notifiable, string $token) {
            $email = method_exists($notifiable, 'getEmailForPasswordReset')
                ? (string) $notifiable->getEmailForPasswordReset()
                : '';
            $name = $notifiable instanceof User ? $notifiable->name : 'there';
            $expiresMinutes = (int) config('auth.passwords.'.config('auth.defaults.passwords').'.expire', 60);
            $resetUrl = url(route('password.reset', [
                'token' => $token,
                'email' => $email,
            ], false));

            $message = app(EmailTemplateService::class)->buildMailMessage(
                key: 'auth.reset_password',
                variables: [
                    'name' => $name,
                    'email' => $email,
                    'expires_minutes' => $expiresMinutes,
                    'app_name' => (string) config('app.name', 'Folix'),
                ],
                actionUrl: $resetUrl,
            );

            return $message->withSymfonyMessage(static function (Email $symfonyMessage): void {
                CommunicationLogService::applyHeaders($symfonyMessage, [
                    'category' => 'auth',
                    'template_key' => 'auth.reset_password',
                    'sensitive' => true,
                ]);
            });
        });

        VerifyEmail::toMailUsing(static function (object $notifiable, string $url) {
            $email = $notifiable instanceof User ? $notifiable->email : '';
            $name = $notifiable instanceof User ? $notifiable->name : 'there';

            $message = app(EmailTemplateService::class)->buildMailMessage(
                key: 'auth.verify_email',
                variables: [
                    'name' => $name,
                    'email' => $email,
                    'app_name' => (string) config('app.name', 'Folix'),
                ],
                actionUrl: $url,
            );

            return $message->withSymfonyMessage(static function (Email $symfonyMessage): void {
                CommunicationLogService::applyHeaders($symfonyMessage, [
                    'category' => 'auth',
                    'template_key' => 'auth.verify_email',
                    'sensitive' => true,
                ]);
            });
        });
    }

    /**
     * Configure default behaviors for production-ready applications.
     */
    protected function configureDefaults(): void
    {
        Date::use(CarbonImmutable::class);

        Model::preventLazyLoading(! app()->isProduction());

        DB::prohibitDestructiveCommands(
            app()->isProduction(),
        );

        Password::defaults(fn (): ?Password => app()->isProduction()
            ? Password::min(8)
                ->mixedCase()
                ->letters()
                ->numbers()
                ->symbols()
                ->uncompromised()
            : null,
        );
    }
}
