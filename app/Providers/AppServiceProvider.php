<?php

namespace App\Providers;

use App\Models\Activity;
use App\Services\ImpersonationService;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Auth\Events\Logout;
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
            ? Password::min(12)
                ->mixedCase()
                ->letters()
                ->numbers()
                ->symbols()
                ->uncompromised()
            : null,
        );
    }
}
