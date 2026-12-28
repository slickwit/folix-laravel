<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

final class TurnstileVerificationService
{
    private const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

    public function verify(string $token, ?string $remoteIp = null): bool
    {
        $secret = trim((string) config('services.turnstile.secret_key', ''));
        $trimmedToken = trim($token);

        if ($secret === '' || $trimmedToken === '') {
            if ($secret === '') {
                Log::warning('Turnstile secret key is not configured; failing closed.');
            }

            return false;
        }

        $payload = array_filter([
            'secret' => $secret,
            'response' => $trimmedToken,
            'remoteip' => $remoteIp !== null && trim($remoteIp) !== '' ? trim($remoteIp) : null,
        ], static fn (?string $value): bool => $value !== null && $value !== '');

        try {
            $response = Http::asForm()
                ->timeout(5)
                ->post(self::SITEVERIFY_URL, $payload);

            return $response->successful() && $response->json('success') === true;
        } catch (\Throwable $exception) {
            Log::warning('Turnstile verification request failed.', [
                'error' => $exception->getMessage(),
            ]);

            return false;
        }
    }
}
