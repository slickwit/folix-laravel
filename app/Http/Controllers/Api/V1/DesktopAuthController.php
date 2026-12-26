<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\DesktopLoginRequest;
use App\Models\Organization;
use App\Models\User;
use App\Services\DesktopPayloadSerializer;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Symfony\Component\HttpFoundation\Response;

class DesktopAuthController extends Controller
{
    public function login(
        DesktopLoginRequest $request,
        DesktopPayloadSerializer $serializer,
        OrganizationContext $organizationContext,
    ): JsonResponse {
        $email = strtolower(trim((string) $request->validated('email')));
        $password = (string) $request->validated('password');
        $deviceId = strtolower(trim((string) $request->validated('device_id')));
        $rawDeviceName = $request->validated('device_name');
        $deviceName = is_string($rawDeviceName) && trim($rawDeviceName) !== ''
            ? trim($rawDeviceName)
            : null;
        $requestedOrgId = $request->validated('organization_id');

        $user = User::query()->whereRaw('lower(email) = ?', [$email])->first();

        if (! $user instanceof User || ! Hash::check($password, $user->password)) {
            return response()->json(['message' => 'Invalid credentials.'], Response::HTTP_UNAUTHORIZED);
        }

        if (! $user->isActive()) {
            return response()->json(['message' => 'Your account has been deactivated.'], Response::HTTP_FORBIDDEN);
        }

        $organization = $this->resolveOrganization(
            $user,
            is_string($requestedOrgId) && $requestedOrgId !== '' ? $requestedOrgId : null,
        );

        if (! $organization instanceof Organization || ! $organization->hasActiveAccess()) {
            return response()->json(['message' => 'An active organization membership is required.'], Response::HTTP_FORBIDDEN);
        }

        $tokenName = "desktop:{$deviceId}";
        $user->tokens()->where('name', $tokenName)->delete();

        $token = $user->createToken($tokenName, [
            'desktop:sync',
            "org:{$organization->id}",
        ])->plainTextToken;

        $organizationContext->run($organization->id, static function () use ($user, $deviceId, $deviceName): void {
            AuditLog::record(
                'auth',
                'desktop_login',
                'Signed in from Folix Desktop.',
                $user,
                [
                    'device_id' => $deviceId,
                    'device_name' => $deviceName,
                ],
                causer: $user,
            );
        });

        return response()->json([
            'token' => $token,
            'server_time' => CarbonImmutable::now('UTC')->toIso8601String(),
            'user' => $serializer->user($user, $organization),
            'organization' => $serializer->organization($organization),
        ]);
    }

    public function me(
        Request $request,
        WorkspaceOrganization $workspace,
        DesktopPayloadSerializer $serializer,
    ): JsonResponse {
        $user = $request->user();

        if (! $user instanceof User) {
            return response()->json(['message' => 'Unauthenticated.'], Response::HTTP_UNAUTHORIZED);
        }

        $organization = $workspace->requireModel();

        return response()->json([
            'server_time' => CarbonImmutable::now('UTC')->toIso8601String(),
            'user' => $serializer->user($user, $organization),
            'organization' => $serializer->organization($organization),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $user = $request->user();

        if ($user instanceof User) {
            $user->currentAccessToken()->delete();
        }

        return response()->json(['message' => 'Logged out.']);
    }

    private function resolveOrganization(User $user, ?string $requestedOrgId): ?Organization
    {
        if ($requestedOrgId !== null) {
            $matched = $user->organizations()->whereKey($requestedOrgId)->first();

            return $matched instanceof Organization ? $matched : null;
        }

        $first = $user->organizations()
            ->orderBy('organization_user.created_at')
            ->orderBy('organizations.id')
            ->first();

        return $first instanceof Organization ? $first : null;
    }
}
