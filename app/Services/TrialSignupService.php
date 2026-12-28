<?php

namespace App\Services;

use App\Mail\TrialActivatedNotificationMail;
use App\Mail\TrialActivationMail;
use App\Mail\TrialRequestNotificationMail;
use App\Models\Organization;
use App\Models\TrialRequest;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class TrialSignupService
{
    public function __construct(
        private readonly TurnstileVerificationService $turnstile,
        private readonly OrganizationProvisioningService $provisioning,
        private readonly EmailTemplateService $emailTemplates,
    ) {}

    /**
     * @param  array{name: string, email: string, business_name: string, turnstile_token: string, source?: string|null, plan?: string|null}  $data
     * @return array{status: 'created', message: string, email: string, expires_in_hours: int}|array{status: 'existing_user', message: string, login_url: string}
     *
     * @throws ValidationException
     */
    public function requestTrial(array $data, ?string $ipAddress = null, ?string $userAgent = null): array
    {
        $name = trim($data['name']);
        $email = strtolower(trim($data['email']));
        $businessName = trim($data['business_name']);
        $source = isset($data['source']) && trim($data['source']) !== '' ? trim($data['source']) : null;
        $plan = isset($data['plan']) && trim($data['plan']) !== '' ? trim($data['plan']) : null;

        if (! $this->turnstile->verify($data['turnstile_token'], $ipAddress)) {
            throw ValidationException::withMessages([
                'turnstile_token' => ['Verification failed. Please complete the human check and try again.'],
            ]);
        }

        if (User::query()->whereRaw('lower(email) = ?', [$email])->exists()) {
            return [
                'status' => 'existing_user',
                'message' => 'An account with this email already exists. Sign in to access your workspace.',
                'login_url' => route('login'),
            ];
        }

        $plainToken = Str::random(64);
        $tokenHash = hash('sha256', $plainToken);
        $ttlHours = max(1, (int) config('folix.trial.token_ttl_hours', 24));
        $expiresAt = now()->addHours($ttlHours);
        $trimmedUserAgent = $userAgent !== null && trim($userAgent) !== ''
            ? Str::limit(trim($userAgent), 1000, '')
            : null;

        /** @var TrialRequest $trialRequest */
        $trialRequest = DB::transaction(function () use (
            $name,
            $email,
            $businessName,
            $source,
            $plan,
            $tokenHash,
            $expiresAt,
            $ipAddress,
            $trimmedUserAgent,
        ): TrialRequest {
            $pendingRows = TrialRequest::query()
                ->where('email', $email)
                ->whereNull('activated_at')
                ->orderByDesc('created_at')
                ->lockForUpdate()
                ->get();

            $existing = $pendingRows->first();

            if ($existing instanceof TrialRequest) {
                $existing->forceFill([
                    'name' => $name,
                    'business_name' => $businessName,
                    'source' => $source,
                    'plan' => $plan,
                    'token_hash' => $tokenHash,
                    'expires_at' => $expiresAt,
                    'ip_address' => $ipAddress,
                    'user_agent' => $trimmedUserAgent,
                ])->save();

                $duplicateIds = $pendingRows->skip(1)->pluck('id')->all();
                if ($duplicateIds !== []) {
                    TrialRequest::query()->whereIn('id', $duplicateIds)->delete();
                }

                return $existing;
            }

            return TrialRequest::query()->create([
                'name' => $name,
                'email' => $email,
                'business_name' => $businessName,
                'source' => $source,
                'plan' => $plan,
                'token_hash' => $tokenHash,
                'expires_at' => $expiresAt,
                'ip_address' => $ipAddress,
                'user_agent' => $trimmedUserAgent,
            ]);
        });

        $replyToAddress = config('folix.trial.reply_to_address');
        $replyToName = config('folix.trial.reply_to_name');

        Mail::to($trialRequest->email)->send(new TrialActivationMail(
            name: $trialRequest->name,
            businessName: $trialRequest->business_name,
            activationUrl: route('trial.activate.show', ['token' => $plainToken]),
            expiresInHours: $ttlHours,
            replyToAddress: is_string($replyToAddress) ? $replyToAddress : null,
            replyToName: is_string($replyToName) ? $replyToName : null,
        ));

        $notificationEmail = trim((string) config('folix.trial.notification_email', ''));
        if ($notificationEmail !== '' && $this->emailTemplates->isEnabled('trial.request_notification')) {
            Mail::to($notificationEmail)->send(new TrialRequestNotificationMail(
                applicantName: $trialRequest->name,
                applicantEmail: $trialRequest->email,
                businessName: $trialRequest->business_name,
                source: $trialRequest->source,
                plan: $trialRequest->plan,
                requestedAtFormatted: now()->setTimezone('Asia/Manila')->format('M j, Y g:i A').' PHT',
            ));
        }

        return [
            'status' => 'created',
            'message' => 'Check your email for your activation link to set your password and launch your workspace.',
            'email' => $trialRequest->email,
            'expires_in_hours' => $ttlHours,
        ];
    }

    /**
     * @return array{status: 'pending'|'activated'|'expired'|'invalid'|'already_registered', trialRequest: TrialRequest|null}
     */
    public function inspectToken(string $plainToken): array
    {
        if (trim($plainToken) === '') {
            return [
                'status' => 'invalid',
                'trialRequest' => null,
            ];
        }

        $trialRequest = TrialRequest::query()
            ->where('token_hash', hash('sha256', $plainToken))
            ->first();

        if (! $trialRequest instanceof TrialRequest) {
            return [
                'status' => 'invalid',
                'trialRequest' => null,
            ];
        }

        if ($trialRequest->isActivated()) {
            return [
                'status' => 'activated',
                'trialRequest' => $trialRequest,
            ];
        }

        if ($trialRequest->isExpired()) {
            return [
                'status' => 'expired',
                'trialRequest' => $trialRequest,
            ];
        }

        if (User::query()->whereRaw('lower(email) = ?', [$trialRequest->email])->exists()) {
            return [
                'status' => 'already_registered',
                'trialRequest' => $trialRequest,
            ];
        }

        return [
            'status' => 'pending',
            'trialRequest' => $trialRequest,
        ];
    }

    /**
     * @return array{organization: Organization, owner: User, trialRequest: TrialRequest}
     *
     * @throws ValidationException
     */
    public function activate(string $plainToken, string $plainPassword): array
    {
        if (trim($plainToken) === '') {
            throw ValidationException::withMessages([
                'token' => ['This activation link is invalid. Please request a fresh trial link.'],
            ]);
        }

        /** @var array{organization: Organization, owner: User, trialRequest: TrialRequest} $result */
        $result = DB::transaction(function () use ($plainToken, $plainPassword): array {
            $trialRequest = TrialRequest::query()
                ->where('token_hash', hash('sha256', $plainToken))
                ->lockForUpdate()
                ->first();

            if (! $trialRequest instanceof TrialRequest) {
                throw ValidationException::withMessages([
                    'token' => ['This activation link is invalid. Please request a fresh trial link.'],
                ]);
            }

            if ($trialRequest->isActivated()) {
                throw ValidationException::withMessages([
                    'token' => ['This activation link has already been used. Please sign in to access your workspace.'],
                ]);
            }

            if ($trialRequest->isExpired()) {
                throw ValidationException::withMessages([
                    'token' => ['This activation link has expired. Please request a fresh trial link.'],
                ]);
            }

            if (User::query()->whereRaw('lower(email) = ?', [$trialRequest->email])->exists()) {
                throw ValidationException::withMessages([
                    'token' => ['An account with this email already exists. Please sign in to access your workspace.'],
                ]);
            }

            $provisioned = $this->provisioning->provisionWorkspace(
                organizationName: $trialRequest->business_name,
                ownerName: $trialRequest->name,
                ownerEmail: $trialRequest->email,
                plainPassword: $plainPassword,
                mustChangePassword: false,
                trialDurationDays: max(7, (int) config('folix.trial.default_duration_days', 30)),
                actor: null,
                auditMetadata: [
                    'self_serve_trial' => true,
                    'trial_request_id' => $trialRequest->id,
                    'source' => $trialRequest->source,
                    'plan' => $trialRequest->plan,
                ],
            );

            $trialRequest->forceFill([
                'activated_at' => now(),
                'organization_id' => $provisioned['organization']->id,
                'user_id' => $provisioned['owner']->id,
            ])->save();

            return [
                'organization' => $provisioned['organization'],
                'owner' => $provisioned['owner'],
                'trialRequest' => $trialRequest,
            ];
        });

        $notificationEmail = trim((string) config('folix.trial.notification_email', ''));
        if ($notificationEmail !== '' && $this->emailTemplates->isEnabled('trial.activated_notification')) {
            try {
                Mail::to($notificationEmail)->send(new TrialActivatedNotificationMail(
                    ownerName: $result['owner']->name,
                    ownerEmail: $result['owner']->email,
                    businessName: $result['organization']->name,
                    source: $result['trialRequest']->source,
                    plan: $result['trialRequest']->plan,
                    activatedAtFormatted: now()->setTimezone('Asia/Manila')->format('M j, Y g:i A').' PHT',
                ));
            } catch (\Throwable $exception) {
                report($exception);
            }
        }

        return $result;
    }
}
