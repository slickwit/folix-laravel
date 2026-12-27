<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Organization;
use App\Models\QrCard;
use App\Models\User;
use App\Services\QrCardService;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class QrStudioTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $orgOverrides
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithOwnerAndStaff(array $orgOverrides = []): array
    {
        $name = is_string($orgOverrides['name'] ?? null) ? $orgOverrides['name'] : 'Smile Craft';

        $org = Organization::query()->create(array_merge([
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(5)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'accepts_third_party_payers' => true,
        ], $orgOverrides));

        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        return [$org, $owner, $staff];
    }

    public function test_index_ensures_default_intake_card_and_respects_role_permissions(): void
    {
        [$org, $owner, $staff] = $this->createOrgWithOwnerAndStaff([
            'metadata' => [
                'preset' => ['key' => 'dental', 'version' => 1],
                'labels' => [
                    'client' => 'Patient',
                    'clients' => 'Patients',
                ],
            ],
        ]);

        $this->actingAs($owner)
            ->get('/workspace/qr-studio')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/qr-studio/index')
                ->where('can_manage', true)
                ->has('cards', 1)
                ->where('cards.0.type', 'intake')
                ->where('cards.0.is_default_intake', true)
                ->where('cards.0.title', 'Patient Intake Form')
            );

        // Idempotent on second visit and staff sees read-only view.
        $this->actingAs($staff)
            ->get('/workspace/qr-studio')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/qr-studio/index')
                ->where('can_manage', false)
                ->has('cards', 1)
            );
    }

    public function test_owner_can_create_update_print_and_delete_cards_with_metadata_only_activity_logs(): void
    {
        [$org, $owner, $staff] = $this->createOrgWithOwnerAndStaff();

        // Create Wi-Fi card
        $this->actingAs($owner)
            ->post('/workspace/qr-studio', [
                'type' => 'wifi',
                'title' => 'Guest Wi-Fi',
                'subtitle' => 'Scan to join automatically',
                'footer_note' => 'Free for waiting guests',
                'wifi_ssid' => 'Clinic;Guest:Net',
                'wifi_password' => 'SuperSecretWifiPass99',
                'wifi_security' => 'WPA',
                'logo_position' => 'center_qr',
                'logo_source' => 'organization',
                'show_badge' => true,
                'show_accent_bar' => true,
                'accent_color' => '#059669',
                'print_size' => 'a5',
                'show_org_name' => true,
                'show_slogan' => false,
                'show_phone' => true,
            ])
            ->assertRedirect();

        $wifiCard = app(OrganizationContext::class)->run(
            $org->id,
            static fn (): QrCard => QrCard::query()->where('type', QrCard::TYPE_WIFI)->firstOrFail(),
        );

        $service = app(QrCardService::class);
        $this->assertSame(
            'WIFI:T:WPA;S:Clinic\;Guest\:Net;P:SuperSecretWifiPass99;;',
            $service->resolveEncodedPayload($wifiCard, $org),
        );

        // Activity log must never contain wifi_password
        $log = app(OrganizationContext::class)->run(
            $org->id,
            static fn (): Activity => Activity::query()->where('event', 'qr_card_created')->latest('id')->firstOrFail(),
        );
        $this->assertStringNotContainsString('SuperSecretWifiPass99', json_encode($log->properties) ?: '');
        $this->assertSame('wifi', $log->properties['type'] ?? null);

        // Create Payment card preserving exact raw payload
        $rawEmvPayload = '00020101021127830012com.p2pqrpay0111GXCHPHM2XXX';
        $this->actingAs($owner)
            ->post('/workspace/qr-studio', [
                'type' => 'payment',
                'title' => 'Scan to Pay (QRPh)',
                'subtitle' => 'Open your banking app',
                'footer_note' => 'Show receipt at desk',
                'payload' => $rawEmvPayload,
                'logo_position' => 'top_center',
                'logo_source' => 'organization',
                'show_badge' => true,
                'show_accent_bar' => true,
                'accent_color' => '#0f766e',
                'print_size' => 'a6',
                'show_org_name' => true,
                'show_slogan' => true,
                'show_phone' => true,
            ])
            ->assertRedirect();

        $paymentCard = app(OrganizationContext::class)->run(
            $org->id,
            static fn (): QrCard => QrCard::query()->where('type', QrCard::TYPE_PAYMENT)->firstOrFail(),
        );
        $this->assertSame($rawEmvPayload, $service->resolveEncodedPayload($paymentCard, $org));

        $payLog = app(OrganizationContext::class)->run(
            $org->id,
            static fn (): Activity => Activity::query()->where('event', 'qr_card_created')->latest('id')->firstOrFail(),
        );
        $this->assertStringNotContainsString($rawEmvPayload, json_encode($payLog->properties) ?: '');

        // Update payment card
        $this->actingAs($owner)
            ->patch("/workspace/qr-studio/{$paymentCard->id}", [
                'type' => 'payment',
                'title' => 'Updated Payment Standee',
                'subtitle' => 'GCash / Maya / QRPh',
                'footer_note' => 'Updated footer',
                'payload' => $rawEmvPayload,
                'logo_position' => 'top_left',
                'logo_source' => 'organization',
                'show_badge' => true,
                'show_accent_bar' => true,
                'accent_color' => '#1d4ed8',
                'print_size' => 'a4',
                'show_org_name' => true,
                'show_slogan' => false,
                'show_phone' => false,
            ])
            ->assertRedirect();

        $this->assertSame('Updated Payment Standee', $paymentCard->fresh()?->title);
        $this->assertSame('a4', $paymentCard->fresh()?->print_size);

        // Both owner and staff can open print view
        $this->actingAs($staff)
            ->get("/workspace/qr-studio/{$paymentCard->id}/print")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/qr-studio/print')
                ->where('card.title', 'Updated Payment Standee')
                ->where('card.print_size', 'a4')
            );

        // Delete works for non-default card
        $this->actingAs($owner)
            ->delete("/workspace/qr-studio/{$wifiCard->id}")
            ->assertRedirect();

        $this->assertFalse(
            app(OrganizationContext::class)->run($org->id, static fn (): bool => QrCard::query()->whereKey($wifiCard->id)->exists()),
        );
    }

    public function test_staff_blocked_default_intake_protected_and_cross_org_isolated(): void
    {
        [$orgA, $ownerA, $staffA] = $this->createOrgWithOwnerAndStaff(['name' => 'Org Alpha']);
        [$orgB, $ownerB] = $this->createOrgWithOwnerAndStaff(['name' => 'Org Beta']);

        $defaultIntakeA = app(QrCardService::class)->ensureDefaultIntakeCard($orgA);
        $defaultIntakeB = app(QrCardService::class)->ensureDefaultIntakeCard($orgB);

        // Staff cannot create, update, or delete
        $this->actingAs($staffA)
            ->post('/workspace/qr-studio', [
                'type' => 'link',
                'title' => 'Review Us',
                'payload' => 'https://example.com',
                'logo_position' => 'top_center',
                'logo_source' => 'organization',
                'show_badge' => true,
                'show_accent_bar' => true,
                'accent_color' => '#0f766e',
                'print_size' => 'a6',
                'show_org_name' => true,
                'show_slogan' => true,
                'show_phone' => true,
            ])
            ->assertForbidden();

        $this->actingAs($staffA)
            ->patch("/workspace/qr-studio/{$defaultIntakeA->id}", [
                'type' => 'intake',
                'title' => 'Hacked',
                'logo_position' => 'top_center',
                'logo_source' => 'organization',
                'show_badge' => true,
                'show_accent_bar' => true,
                'accent_color' => '#0f766e',
                'print_size' => 'a6',
                'show_org_name' => true,
                'show_slogan' => true,
                'show_phone' => true,
            ])
            ->assertForbidden();

        $this->actingAs($staffA)
            ->delete("/workspace/qr-studio/{$defaultIntakeA->id}")
            ->assertForbidden();

        // Owner cannot delete default intake card
        $this->actingAs($ownerA)
            ->delete("/workspace/qr-studio/{$defaultIntakeA->id}")
            ->assertStatus(422);

        // Cross-org isolation returns 404
        $this->actingAs($ownerA)
            ->get("/workspace/qr-studio/{$defaultIntakeB->id}/print")
            ->assertNotFound();

        $this->actingAs($ownerA)
            ->patch("/workspace/qr-studio/{$defaultIntakeB->id}", [
                'type' => 'intake',
                'title' => 'Cross Org',
                'logo_position' => 'top_center',
                'logo_source' => 'organization',
                'show_badge' => true,
                'show_accent_bar' => true,
                'accent_color' => '#0f766e',
                'print_size' => 'a6',
                'show_org_name' => true,
                'show_slogan' => true,
                'show_phone' => true,
            ])
            ->assertNotFound();

        $this->actingAs($ownerB)
            ->get('/workspace/qr-studio')
            ->assertOk();
    }

    public function test_custom_qr_card_minimal_layout_and_custom_logo_upload_remove(): void
    {
        Storage::fake((string) config('folix.logos_disk', 'public'));

        [$org, $owner, $staff] = $this->createOrgWithOwnerAndStaff();
        $exactPayload = '00020101021127830012com.p2pqrpay0111GXCHPHM2XXX5204601653036085802PH6304ABCD';

        $this->actingAs($owner)
            ->post('/workspace/qr-studio', [
                'type' => 'custom',
                'title' => null,
                'badge_label' => 'GCASH',
                'show_badge' => false,
                'show_accent_bar' => false,
                'payload' => $exactPayload,
                'logo_position' => 'center_qr',
                'logo_source' => 'custom',
                'custom_logo' => UploadedFile::fake()->image('gcash-badge.png', 200, 200),
                'accent_color' => '#1d4ed8',
                'print_size' => 'a6',
                'show_org_name' => false,
                'show_slogan' => false,
                'show_phone' => false,
            ])
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $card = app(OrganizationContext::class)->run(
            $org->id,
            static fn (): QrCard => QrCard::query()->with('media')->where('type', QrCard::TYPE_CUSTOM)->firstOrFail(),
        );

        $this->assertNull($card->title);
        $this->assertSame('GCASH', $card->badge_label);
        $this->assertFalse($card->show_badge);
        $this->assertFalse($card->show_accent_bar);
        $this->assertSame($exactPayload, $card->payload);
        $this->assertNotNull($card->customLogoUrl());

        // Verify media conversions stay nonQueued
        $card->registerMediaConversions();
        $conversions = (new \ReflectionProperty($card, 'mediaConversions'))->getValue($card);
        $this->assertIsArray($conversions);
        foreach ($conversions as $conversion) {
            $this->assertFalse($conversion->shouldBeQueued());
        }

        // Invalid logo mime (HTML) returns validation error
        $this->actingAs($owner)
            ->post('/workspace/qr-studio', [
                'type' => 'custom',
                'payload' => 'hello',
                'logo_position' => 'top_center',
                'logo_source' => 'custom',
                'custom_logo' => UploadedFile::fake()->createWithContent('evil.html', '<html><body>xss</body></html>'),
                'show_badge' => true,
                'show_accent_bar' => true,
                'accent_color' => '#0f766e',
                'print_size' => 'a6',
                'show_org_name' => true,
                'show_slogan' => true,
                'show_phone' => true,
            ])
            ->assertSessionHasErrors(['custom_logo']);

        // Staff cannot upload custom logos
        $this->actingAs($staff)
            ->patch("/workspace/qr-studio/{$card->id}", [
                'type' => 'custom',
                'payload' => $exactPayload,
                'logo_position' => 'top_center',
                'logo_source' => 'custom',
                'show_badge' => false,
                'show_accent_bar' => false,
                'accent_color' => '#1d4ed8',
                'print_size' => 'a6',
                'show_org_name' => false,
                'show_slogan' => false,
                'show_phone' => false,
            ])
            ->assertForbidden();

        // Owner can remove custom logo
        $this->actingAs($owner)
            ->patch("/workspace/qr-studio/{$card->id}", [
                'type' => 'custom',
                'title' => null,
                'badge_label' => 'GCASH',
                'show_badge' => false,
                'show_accent_bar' => false,
                'payload' => $exactPayload,
                'logo_position' => 'top_center',
                'logo_source' => 'custom',
                'remove_custom_logo' => true,
                'accent_color' => '#1d4ed8',
                'print_size' => 'a6',
                'show_org_name' => false,
                'show_slogan' => false,
                'show_phone' => false,
            ])
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $freshCard = app(OrganizationContext::class)->run(
            $org->id,
            static fn (): QrCard => QrCard::query()->with('media')->findOrFail($card->id),
        );
        $this->assertNull($freshCard->customLogoUrl());
    }

    public function test_valid_and_malicious_svg_card_logos_are_sanitized_served_safely_and_tenant_isolated(): void
    {
        Storage::fake((string) config('folix.logos_disk', 'public'));

        [$orgA, $ownerA] = $this->createOrgWithOwnerAndStaff(['name' => 'Org Alpha']);
        [$orgB, $ownerB] = $this->createOrgWithOwnerAndStaff(['name' => 'Org Beta']);

        $validSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="28" fill="#0f766e"/></svg>';
        $this->actingAs($ownerA)
            ->post('/workspace/qr-studio', [
                'type' => 'link',
                'title' => 'SVG Logo Card',
                'payload' => 'https://example.com/review',
                'logo_position' => 'both',
                'logo_source' => 'custom',
                'custom_logo' => UploadedFile::fake()->createWithContent('brand.svg', $validSvg),
                'show_badge' => true,
                'show_accent_bar' => true,
                'accent_color' => '#0f766e',
                'print_size' => 'a6',
                'show_org_name' => true,
                'show_slogan' => true,
                'show_phone' => true,
            ])
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $card = app(OrganizationContext::class)->run(
            $orgA->id,
            static fn (): QrCard => QrCard::query()->with('media')->where('title', 'SVG Logo Card')->firstOrFail(),
        );

        $this->assertSame('both', $card->logo_position);
        $media = $card->getFirstMedia(QrCard::MEDIA_COLLECTION_CARD_LOGO);
        $this->assertNotNull($media);
        $this->assertContains($media->mime_type, QrCard::SVG_MIMES);

        $logoUrl = $card->customLogoUrl();
        $this->assertNotNull($logoUrl);
        $this->assertStringContainsString('/branding/logos/', $logoUrl);

        // Authorized org member receives safe SVG headers
        $response = $this->actingAs($ownerA)->get($logoUrl);
        $response->assertOk();
        $response->assertHeader('Content-Type', 'image/svg+xml; charset=utf-8');
        $response->assertHeader('X-Content-Type-Options', 'nosniff');
        $response->assertHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
        $this->assertStringContainsString('<circle cx="32" cy="32" r="28" fill="#0f766e"/>', $response->getContent());

        // Cross-org user is blocked (404)
        $this->actingAs($ownerB)->get($logoUrl)->assertNotFound();

        // Malicious SVG is sanitized on save
        $maliciousSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" onload="alert(1)">'
            .'<script>alert(1)</script>'
            .'<foreignObject width="10" height="10"><div/></foreignObject>'
            .'<use href="javascript:alert(2)"/>'
            .'<circle cx="12" cy="12" r="8" fill="#1d4ed8"/>'
            .'</svg>';

        $this->actingAs($ownerA)
            ->patch("/workspace/qr-studio/{$card->id}", [
                'type' => 'link',
                'title' => 'SVG Logo Card',
                'payload' => 'https://example.com/review',
                'logo_position' => 'center_qr',
                'logo_source' => 'custom',
                'custom_logo' => UploadedFile::fake()->createWithContent('malicious.svg', $maliciousSvg),
                'show_badge' => true,
                'show_accent_bar' => true,
                'accent_color' => '#0f766e',
                'print_size' => 'a6',
                'show_org_name' => true,
                'show_slogan' => true,
                'show_phone' => true,
            ])
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $updatedCard = app(OrganizationContext::class)->run(
            $orgA->id,
            static fn (): QrCard => QrCard::query()->with('media')->findOrFail($card->id),
        );
        $updatedMedia = $updatedCard->getFirstMedia(QrCard::MEDIA_COLLECTION_CARD_LOGO);
        $this->assertNotNull($updatedMedia);
        $stored = app(OrganizationContext::class)->run(
            $orgA->id,
            static fn (): ?string => Storage::disk($updatedMedia->disk)->get($updatedMedia->getPathRelativeToRoot()),
        );
        $this->assertIsString($stored);
        $this->assertStringNotContainsString('<script', $stored);
        $this->assertStringNotContainsString('onload', $stored);
        $this->assertStringNotContainsString('javascript:', $stored);
        $this->assertStringNotContainsString('<foreignObject', $stored);
        $this->assertStringContainsString('<circle cx="12" cy="12" r="8" fill="#1d4ed8"/>', $stored);

        // Verify Level H QR SVG differs from Level M QR SVG
        $serialized = app(QrCardService::class)->serializeCard($updatedCard, $orgA);
        $this->assertNotSame($serialized['qr_svg'], $serialized['qr_svg_high']);

        // Reject malformed, XXE, and oversized (>512 KB) SVGs
        foreach ([
            UploadedFile::fake()->createWithContent('bad.svg', '<svg><unclosed></svg>'),
            UploadedFile::fake()->createWithContent('xxe.svg', '<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg>&x;</svg>'),
            UploadedFile::fake()->createWithContent('big.svg', '<svg viewBox="0 0 10 10">'.str_repeat(' ', 525000).'</svg>'),
        ] as $invalidFile) {
            $this->actingAs($ownerA)
                ->post('/workspace/qr-studio', [
                    'type' => 'custom',
                    'payload' => 'test',
                    'logo_position' => 'center_qr',
                    'logo_source' => 'custom',
                    'custom_logo' => $invalidFile,
                    'show_badge' => true,
                    'show_accent_bar' => true,
                    'accent_color' => '#0f766e',
                    'print_size' => 'a6',
                    'show_org_name' => true,
                    'show_slogan' => true,
                    'show_phone' => true,
                ])
                ->assertSessionHasErrors(['custom_logo']);
        }
    }

    public function test_default_intake_card_uses_center_qr_when_org_has_logo(): void
    {
        Storage::fake((string) config('folix.logos_disk', 'public'));

        [$org, $owner] = $this->createOrgWithOwnerAndStaff();
        $org->addMedia(UploadedFile::fake()->image('org-logo.png', 200, 200))
            ->toMediaCollection(Organization::MEDIA_COLLECTION_LOGO, (string) config('folix.logos_disk', 'public'));

        $this->actingAs($owner)
            ->get('/workspace/qr-studio')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('cards.0.type', 'intake')
                ->where('cards.0.logo_position', 'center_qr')
            );
    }

    public function test_intake_card_json_endpoint_reflects_updates_for_owner_staff_and_isolates_tenants(): void
    {
        [$orgA, $ownerA, $staffA] = $this->createOrgWithOwnerAndStaff(['name' => 'Alpha Clinic']);
        [$orgB, $ownerB] = $this->createOrgWithOwnerAndStaff(['name' => 'Beta Clinic']);

        $defaultA = app(QrCardService::class)->ensureDefaultIntakeCard($orgA);
        $defaultB = app(QrCardService::class)->ensureDefaultIntakeCard($orgB);

        $this->actingAs($ownerA)
            ->patch("/workspace/qr-studio/{$defaultA->id}", [
                'type' => 'intake',
                'title' => 'Welcome — Scan Here',
                'badge_label' => 'CHECK IN',
                'show_badge' => false,
                'show_accent_bar' => true,
                'subtitle' => 'Custom intake instructions.',
                'footer_note' => 'Have a seat after submitting.',
                'logo_position' => 'top_left',
                'logo_source' => 'organization',
                'accent_color' => '#2563eb',
                'print_size' => 'a5',
                'show_org_name' => true,
                'show_slogan' => false,
                'show_phone' => true,
            ])
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        foreach ([$ownerA, $staffA] as $actor) {
            $this->actingAs($actor)
                ->getJson('/workspace/qr-studio/intake-card')
                ->assertOk()
                ->assertJsonPath('card.id', $defaultA->id)
                ->assertJsonPath('card.title', 'Welcome — Scan Here')
                ->assertJsonPath('card.accent_color', '#2563eb')
                ->assertJsonPath('card.logo_position', 'top_left')
                ->assertJsonPath('card.show_badge', false)
                ->assertJsonPath('card.subtitle', 'Custom intake instructions.')
                ->assertJsonPath('card.footer_note', 'Have a seat after submitting.')
                ->assertJsonPath('branding.name', 'Alpha Clinic')
                ->assertJsonPath('print_url', route('workspace.qr-studio.print', $defaultA));
        }

        // Cross-tenant user only receives their own default intake card
        $this->actingAs($ownerB)
            ->getJson('/workspace/qr-studio/intake-card')
            ->assertOk()
            ->assertJsonPath('card.id', $defaultB->id)
            ->assertJsonPath('branding.name', 'Beta Clinic');
    }
}
