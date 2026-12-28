<?php

namespace App\Http\Controllers;

use App\Http\Middleware\ResolveWorkspaceOrganization;
use App\Http\Requests\ActivateTrialRequest;
use App\Models\TrialRequest;
use App\Services\TrialSignupService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;
use Inertia\Response;

class TrialActivationController extends Controller
{
    public function show(string $token, TrialSignupService $trialSignup): Response
    {
        $inspection = $trialSignup->inspectToken($token);
        $trialRequest = $inspection['trialRequest'];

        return Inertia::render('auth/activate-trial', [
            'status' => $inspection['status'],
            'submitUrl' => route('trial.activate.store', ['token' => $token]),
            'marketingUrl' => (string) config('folix.trial.marketing_url', 'https://folixdesk.com'),
            'trialDurationDays' => max(7, (int) config('folix.trial.default_duration_days', 30)),
            'trial' => $trialRequest instanceof TrialRequest ? [
                'businessName' => $trialRequest->business_name,
                'ownerName' => $trialRequest->name,
                'email' => $trialRequest->email,
                'expiresAt' => $trialRequest->expires_at->toIso8601String(),
            ] : null,
        ]);
    }

    public function store(
        ActivateTrialRequest $request,
        string $token,
        TrialSignupService $trialSignup,
    ): RedirectResponse {
        $result = $trialSignup->activate($token, (string) $request->validated('password'));

        Auth::login($result['owner']);
        $request->session()->regenerate();
        $request->session()->put(ResolveWorkspaceOrganization::SESSION_KEY, $result['organization']->id);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Welcome to Folix! Let's finish setting up {$result['organization']->name}.",
        ]);

        return to_route('dashboard');
    }
}
