<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\StoreTrialRequest;
use App\Services\TrialSignupService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;

class PublicTrialRequestController extends Controller
{
    public function preflight(): Response
    {
        return response()->noContent();
    }

    public function store(StoreTrialRequest $request, TrialSignupService $trialSignup): JsonResponse
    {
        /** @var array{name: string, email: string, business_name: string, turnstile_token: string, source?: string|null, plan?: string|null} $validated */
        $validated = $request->validated();

        $result = $trialSignup->requestTrial(
            data: $validated,
            ipAddress: $request->ip(),
            userAgent: $request->userAgent(),
        );

        if ($result['status'] === 'existing_user') {
            return response()->json([
                'message' => $result['message'],
                'errors' => [
                    'email' => [$result['message']],
                ],
                'login_url' => $result['login_url'],
            ], 422);
        }

        return response()->json([
            'message' => $result['message'],
            'email' => $result['email'],
            'expires_in_hours' => $result['expires_in_hours'],
        ], 201);
    }
}
