<?php

namespace App\Http\Middleware;

use App\Models\User;
use App\Services\ImpersonationService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserIsActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user instanceof User) {
            return $next($request);
        }

        $isImpersonating = app(ImpersonationService::class)->isImpersonating();

        if (! $user->isActive()) {
            if ($isImpersonating && $request->routeIs('impersonation.leave')) {
                return $next($request);
            }

            Auth::guard('web')->logout();

            if ($request->hasSession()) {
                $request->session()->invalidate();
                $request->session()->regenerateToken();
            }

            $message = 'Your account has been deactivated. Please contact your administrator.';

            if ($request->expectsJson()) {
                return response()->json(['message' => $message], 403);
            }

            return redirect()->route('login')->withErrors(['account' => $message]);
        }

        if (! $request->routeIs('logout') && ! $isImpersonating) {
            if ($user->last_seen_at === null || $user->last_seen_at->lt(now()->subMinute())) {
                $now = Carbon::now();
                User::query()->whereKey($user->id)->update(['last_seen_at' => $now]);
                $user->last_seen_at = $now;
            }
        }

        return $next($request);
    }
}
