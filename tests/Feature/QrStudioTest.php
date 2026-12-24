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

        // Invalid logo mime returns validation error
        $this->actingAs($owner)
            ->post('/workspace/qr-studio', [
                'type' => 'custom',
                'payload' => 'hello',
                'logo_position' => 'top_center',
                'logo_source' => 'custom',
                'custom_logo' => UploadedFile::fake()->create('evil.svg', 10, 'image/svg+xml'),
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
}
