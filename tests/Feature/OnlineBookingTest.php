<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Mail\NewOnlineBookingAlertMail;
use App\Mail\OnlineBookingClientMail;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\OnlineBookingRequest;
use App\Models\OnlineBookingSetting;
use App\Models\Organization;
use App\Models\QrCard;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Notifications\NewOnlineBookingNotification;
use App\Services\OnlineBooking\AvailabilityService;
use App\Services\OnlineBooking\BookingSlugService;
use App\Services\QrCardService;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class OnlineBookingTest extends TestCase
{
    use RefreshDatabase;

    private function createOrgWithOwner(string $name = 'Bright Smile Dental', string $slug = 'bright-smile'): array
    {
        $org = Organization::query()->create([
            'name' => $name,
            'slug' => $slug.'-'.Str::lower(Str::random(4)),
            'contact_email' => 'clinic@example.com',
            'address' => '123 Main St, Davao City',
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'metadata' => ['phone' => '+63 917 111 2222'],
        ]);

        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create([
            'email' => 'owner-'.Str::lower(Str::random(6)).'@example.com',
        ]);

        return [$org, $owner];
    }

    private function createService(Organization $org, array $overrides = []): ServiceCatalogItem
    {
        return app(OrganizationContext::class)->run($org->id, static fn (): ServiceCatalogItem => ServiceCatalogItem::query()->create([
            'name' => 'Consultation',
            'category' => 'General',
            'default_price_minor' => 50000,
            'default_duration_minutes' => 30,
            'is_active' => true,
            'is_bookable_online' => true,
            ...$overrides,
        ]));
    }

    private function createEnabledSetting(Organization $org, string $slug, array $overrides = []): OnlineBookingSetting
    {
        return OnlineBookingSetting::query()->create([
            'organization_id' => $org->id,
            'is_enabled' => true,
            'slug' => $slug,
            'booking_mode' => OnlineBookingSetting::MODE_REQUEST,
            'headline' => 'Book your visit online',
            'accent_color' => '#059669',
            'weekly_hours' => OnlineBookingSetting::defaultWeeklyHours(),
            'blocked_dates' => [],
            'slot_interval_minutes' => 30,
            'default_duration_minutes' => 30,
            'buffer_minutes' => 0,
            'max_concurrent_bookings' => 1,
            'min_lead_time_minutes' => 0,
            'max_advance_days' => 30,
            'show_prices' => true,
            'require_email' => false,
            'link_intake_form' => true,
            'notification_email' => 'frontdesk@clinic.ph',
            ...$overrides,
        ]);
    }

    private function nextOpenWeekday(string $timezone = 'Asia/Manila'): CarbonImmutable
    {
        $date = CarbonImmutable::now($timezone)->addDay()->startOfDay();
        if ($date->isSunday()) {
            $date = $date->addDay();
        }

        return $date;
    }

    public function test_slug_generation_uniqueness_format_and_reserved_words(): void
    {
        $slugService = app(BookingSlugService::class);
        [$orgA] = $this->createOrgWithOwner('Admin', 'admin');
        [$orgB] = $this->createOrgWithOwner('Glow Studio', 'glow-studio');

        $this->assertTrue($slugService->isReserved('admin'));
        $this->assertTrue($slugService->isReserved('book'));
        $this->assertTrue($slugService->isReserved('intake'));
        $this->assertTrue($slugService->isReserved('workspace'));
        $this->assertFalse($slugService->isValidFormat('ab'));
        $this->assertFalse($slugService->isValidFormat('Bad_Slug!'));
        $this->assertTrue($slugService->isValidFormat('glow-studio-davao'));

        $this->createEnabledSetting($orgA, 'glow-studio');

        $this->assertFalse($slugService->check('admin', $orgB->id)['available']);
        $this->assertFalse($slugService->check('glow-studio', $orgB->id)['available']);
        $this->assertTrue($slugService->check('glow-studio', $orgA->id)['available']);

        $orgB->forceFill(['slug' => 'glow-studio'])->save();
        $generated = $slugService->generateUniqueForOrganization($orgB);
        $this->assertSame('glow-studio-2', $generated);
    }

    public function test_availability_service_respects_closed_days_breaks_blocked_dates_duration_buffer_and_capacity(): void
    {
        [$org] = $this->createOrgWithOwner();
        $setting = $this->createEnabledSetting($org, 'avail-clinic', [
            'allow_overlapping_bookings' => true,
            'max_concurrent_bookings' => 2,
            'buffer_minutes' => 15,
            'min_lead_time_minutes' => 120,
        ]);
        $service = $this->createService($org, [
            'default_duration_minutes' => 30,
            'booking_duration_minutes' => 60,
        ]);

        $availability = app(AvailabilityService::class);
        $nextDay = $this->nextOpenWeekday();

        // Sunday is closed
        $sunday = $nextDay->next('Sunday');
        $this->assertSame([], $availability->getSlotsForDate($org, $setting, $service, $sunday));

        // Blocked date is closed
        $setting->forceFill(['blocked_dates' => [$nextDay->format('Y-m-d')]])->save();
        $this->assertSame([], $availability->getSlotsForDate($org, $setting, $service, $nextDay));
        $setting->forceFill(['blocked_dates' => []])->save();

        $slots = $availability->getSlotsForDate($org, $setting, $service, $nextDay);
        $starts = array_column($slots, 'start');

        // 09:00–10:00 valid, 11:30–12:30 overlaps 12:00–13:00 lunch break so excluded
        $this->assertContains('09:00', $starts);
        $this->assertContains('11:00', $starts);
        $this->assertNotContains('11:30', $starts);
        $this->assertNotContains('12:00', $starts);
        $this->assertNotContains('12:30', $starts);
        $this->assertContains('13:00', $starts);

        // One active appointment + one pending unlinked booking at 09:00–10:00 fills capacity (2)
        app(OrganizationContext::class)->run($org->id, static function () use ($service, $nextDay): void {
            Appointment::query()->create([
                'service_catalog_item_id' => $service->id,
                'client_name' => 'Secret Existing Client',
                'client_phone' => '+63 917 999 8888',
                'title' => 'Consultation',
                'scheduled_start_at' => $nextDay->setTime(9, 0)->utc(),
                'scheduled_end_at' => $nextDay->setTime(10, 0)->utc(),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
        });

        OnlineBookingRequest::query()->create([
            'organization_id' => $org->id,
            'reference_code' => 'FLX-2612-TEST',
            'service_id' => $service->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 60,
            'client_name' => 'Pending Person',
            'client_phone' => '+63 917 888 7777',
            'requested_start_at' => $nextDay->setTime(9, 0)->utc(),
            'requested_end_at' => $nextDay->setTime(10, 0)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        // Public slots API must hide PII and mark 09:00 full
        $response = $this->getJson("/book/avail-clinic/slots?date={$nextDay->format('Y-m-d')}&service_id={$service->id}")
            ->assertOk();

        $body = $response->getContent() ?: '';
        $this->assertStringNotContainsString('Secret Existing Client', $body);
        $this->assertStringNotContainsString('917 999 8888', $body);
        $this->assertStringNotContainsString('Pending Person', $body);

        $slotsAfter = $response->json('slots');
        $slot0900 = collect($slotsAfter)->firstWhere('start', '09:00');
        $this->assertNotNull($slot0900);
        $this->assertFalse($slot0900['available']);
        $this->assertSame(0, $slot0900['remaining']);
    }

    public function test_public_submission_request_vs_instant_mode_idempotency_honeypot_and_price_recompute(): void
    {
        Mail::fake();
        Notification::fake();

        [$org, $owner] = $this->createOrgWithOwner();
        $service = $this->createService($org, ['default_price_minor' => 150000, 'default_duration_minutes' => 45]);
        $setting = $this->createEnabledSetting($org, 'dental-hub', [
            'booking_mode' => OnlineBookingSetting::MODE_REQUEST,
            'max_concurrent_bookings' => 1,
        ]);

        $day = $this->nextOpenWeekday();

        // Honeypot rejects bots cleanly
        $this->postJson('/book/dental-hub', [
            'service_id' => $service->id,
            'date' => $day->format('Y-m-d'),
            'time' => '10:00',
            'client_name' => 'Bot Spam',
            'client_phone' => '09171234567',
            'company_website' => 'https://spam.example',
        ])->assertStatus(422);

        // Request mode with tampered price/duration + idempotency key
        $payload = [
            'service_id' => $service->id,
            'date' => $day->format('Y-m-d'),
            'time' => '10:00',
            'client_name' => 'Maria Santos',
            'client_phone' => '09171234567',
            'client_email' => 'maria@example.com',
            'source_channel' => 'fb',
            'idempotency_key' => 'idem-key-001',
            'service_price_minor' => 100, // tampered!
            'duration_minutes' => 5, // tampered!
        ];

        $first = $this->postJson('/book/dental-hub', $payload)->assertCreated();
        $ref = $first->json('booking.reference_code');
        $this->assertSame('pending', $first->json('booking.status'));
        $this->assertSame(150000, $first->json('booking.price_minor'));
        $this->assertSame(45, $first->json('booking.duration_minutes'));

        // Idempotent retry returns same booking without creating duplicate
        $second = $this->postJson('/book/dental-hub', $payload)->assertCreated();
        $this->assertSame($ref, $second->json('booking.reference_code'));
        $this->assertSame(1, OnlineBookingRequest::query()->count());
        $this->assertSame(0, Appointment::withoutGlobalScopes()->where('organization_id', $org->id)->count());

        Mail::assertQueued(NewOnlineBookingAlertMail::class, 1);
        Mail::assertQueued(OnlineBookingClientMail::class, 1);
        Notification::assertSentTo($owner, NewOnlineBookingNotification::class);

        // Slot conflict for second person trying same 10:00 slot
        $this->postJson('/book/dental-hub', [
            'service_id' => $service->id,
            'date' => $day->format('Y-m-d'),
            'time' => '10:00',
            'client_name' => 'Juan Dela Cruz',
            'client_phone' => '09181234567',
        ])->assertStatus(422);

        // Instant mode creates Appointment immediately, phone-only skips client email
        $setting->forceFill(['booking_mode' => OnlineBookingSetting::MODE_INSTANT])->save();
        $instantResp = $this->postJson('/book/dental-hub', [
            'service_id' => $service->id,
            'date' => $day->format('Y-m-d'),
            'time' => '14:00',
            'client_name' => 'Walk-in Online',
            'client_phone' => '09191234567',
        ])->assertCreated();

        $this->assertSame('confirmed', $instantResp->json('booking.status'));
        $appointment = Appointment::withoutGlobalScopes()->where('organization_id', $org->id)->firstOrFail();
        $this->assertSame(Appointment::SOURCE_ONLINE_BOOKING, $appointment->source);
        $this->assertSame(Appointment::STATUS_SCHEDULED, $appointment->status);

        // Still only 1 client email sent (phone-only instant booking did not send client email)
        Mail::assertQueued(OnlineBookingClientMail::class, 1);
    }

    public function test_staff_actions_confirm_reschedule_decline_tenant_isolation_and_signed_ics(): void
    {
        Mail::fake();

        [$orgA, $ownerA] = $this->createOrgWithOwner('Clinic A', 'clinic-a');
        [$orgB, $ownerB] = $this->createOrgWithOwner('Clinic B', 'clinic-b');
        $serviceA = $this->createService($orgA);
        $settingA = $this->createEnabledSetting($orgA, 'clinic-a-book');

        $day = $this->nextOpenWeekday();
        $booking = OnlineBookingRequest::query()->create([
            'organization_id' => $orgA->id,
            'reference_code' => 'FLX-2612-AA11',
            'service_id' => $serviceA->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'client_name' => 'Ana Reyes',
            'client_phone' => '+63 917 555 0000',
            'client_email' => 'ana@example.com',
            'requested_start_at' => $day->setTime(9, 0)->utc(),
            'requested_end_at' => $day->setTime(9, 30)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        // Cross-tenant isolation: Owner B cannot act on Org A's booking
        $this->actingAs($ownerB)
            ->postJson("/workspace/online-booking/requests/{$booking->id}/confirm")
            ->assertNotFound();

        // Owner A confirms booking -> creates linked appointment
        $this->actingAs($ownerA)
            ->postJson("/workspace/online-booking/requests/{$booking->id}/confirm")
            ->assertOk()
            ->assertJsonPath('status', OnlineBookingRequest::STATUS_CONFIRMED);

        $booking->refresh();
        $this->assertNotNull($booking->appointment_id);

        // Double confirm prevented
        $this->actingAs($ownerA)
            ->postJson("/workspace/online-booking/requests/{$booking->id}/confirm")
            ->assertStatus(422);

        // Reschedule updates both booking and linked appointment
        $this->actingAs($ownerA)
            ->postJson("/workspace/online-booking/requests/{$booking->id}/reschedule", [
                'date' => $day->format('Y-m-d'),
                'time' => '15:00',
                'staff_note' => 'Moved to afternoon slot.',
            ])
            ->assertOk()
            ->assertJsonPath('status', OnlineBookingRequest::STATUS_RESCHEDULED);

        $appointment = Appointment::withoutGlobalScopes()->findOrFail($booking->appointment_id);
        $this->assertSame('15:00', $appointment->scheduled_start_at->setTimezone('Asia/Manila')->format('H:i'));

        // Unsigned .ics request rejected with 403
        $this->get("/book/{$settingA->slug}/calendar/{$booking->reference_code}.ics")->assertForbidden();

        // Signed .ics request returns valid RFC 5545 calendar file
        $signedUrl = $booking->signedIcsUrl($settingA->slug);
        $icsResponse = $this->get($signedUrl)->assertOk();
        $this->assertStringStartsWith('text/calendar', (string) $icsResponse->headers->get('Content-Type'));
        $this->assertStringContainsString('BEGIN:VCALENDAR', $icsResponse->getContent() ?: '');
        $this->assertStringContainsString('BEGIN:VEVENT', $icsResponse->getContent() ?: '');
        $this->assertStringContainsString('FLX-2612-AA11', $icsResponse->getContent() ?: '');

        // Decline cancels linked scheduled appointment and frees the slot
        $this->actingAs($ownerA)
            ->postJson("/workspace/online-booking/requests/{$booking->id}/decline", [
                'staff_note' => 'Slot closed.',
            ])
            ->assertOk()
            ->assertJsonPath('status', OnlineBookingRequest::STATUS_DECLINED);

        $this->assertSame(Appointment::STATUS_CANCELLED, $appointment->fresh()?->status);
    }

    public function test_submit_endpoint_rate_limiting_and_qr_studio_booking_preset(): void
    {
        [$org] = $this->createOrgWithOwner();
        $service = $this->createService($org);
        $setting = $this->createEnabledSetting($org, 'rate-test-clinic');
        $day = $this->nextOpenWeekday();

        // QR Studio booking card resolves to /book/{slug}?src=qr
        $card = app(OrganizationContext::class)->run($org->id, static fn (): QrCard => QrCard::query()->create([
            'type' => QrCard::TYPE_BOOKING,
            'title' => 'Book Your Next Visit',
            'logo_position' => QrCard::LOGO_TOP_CENTER,
            'accent_color' => '#059669',
            'print_size' => QrCard::PRINT_SIZE_A6,
        ]));

        $resolved = app(QrCardService::class)->resolveEncodedPayload($card, $org);
        $this->assertStringContainsString("/book/{$setting->slug}?src=qr", $resolved);

        // Phone rate limiter triggers 429 after 3 attempts within 10 minutes
        for ($i = 0; $i < 3; $i++) {
            $this->postJson('/book/rate-test-clinic', [
                'service_id' => $service->id,
                'date' => $day->format('Y-m-d'),
                'time' => '09:00',
                'client_name' => 'Repeat Caller',
                'client_phone' => '09170001111',
            ]);
        }

        $this->postJson('/book/rate-test-clinic', [
            'service_id' => $service->id,
            'date' => $day->format('Y-m-d'),
            'time' => '10:00',
            'client_name' => 'Repeat Caller',
            'client_phone' => '09170001111',
        ])->assertStatus(429);
    }

    public function test_paused_booking_page_and_inactive_client_isolation(): void
    {
        [$org] = $this->createOrgWithOwner();
        $this->createEnabledSetting($org, 'paused-clinic', ['is_enabled' => false]);

        $this->get('/book/paused-clinic')->assertOk();
        $this->getJson('/book/paused-clinic/slots?date='.$this->nextOpenWeekday()->format('Y-m-d'))
            ->assertOk()
            ->assertJsonPath('slots', []);

        // Ensure existing Client relation / creation works safely
        app(OrganizationContext::class)->run($org->id, static function (): void {
            Client::query()->create(['display_name' => 'Private Patient', 'phone' => '+63 917 222 3333']);
        });

        $response = $this->get('/book/paused-clinic');
        $this->assertStringNotContainsString('Private Patient', $response->getContent() ?: '');
    }

    public function test_available_dates_spans_multiple_month_boundaries_up_to_max_advance_days(): void
    {
        [$org] = $this->createOrgWithOwner();
        $setting = $this->createEnabledSetting($org, 'multi-month-clinic', [
            'max_advance_days' => 65,
        ]);
        $service = $this->createService($org);

        $availability = app(AvailabilityService::class);
        $dates = $availability->getAvailableDates($org, $setting, $service);

        // Inclusive of today (offset 0) through +65 days => 66 entries spanning 3 calendar months
        $this->assertCount(66, $dates);

        $timezone = $org->timezone ?: 'Asia/Manila';
        $expectedToday = CarbonImmutable::now($timezone)->startOfDay();
        $expectedMax = $expectedToday->addDays(65);

        $this->assertSame($expectedToday->format('Y-m-d'), $dates[0]['date']);
        $this->assertSame($expectedMax->format('Y-m-d'), $dates[65]['date']);

        $distinctMonths = array_unique(array_map(
            static fn (array $row): string => substr($row['date'], 0, 7),
            $dates,
        ));
        $this->assertGreaterThanOrEqual(3, count($distinctMonths));

        // Verify public storefront prop carries full initialDates + exact org-timezone bounds
        $this->get('/book/multi-month-clinic')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('booking/show')
                ->where('setting.todayDate', $expectedToday->format('Y-m-d'))
                ->where('setting.maxAdvanceDate', $expectedMax->format('Y-m-d'))
                ->has('initialDates', 66)
            );
    }

    public function test_allow_overlapping_bookings_defaults_false_locks_capacity_and_preserves_saved_count(): void
    {
        Mail::fake();
        Notification::fake();

        [$org, $owner] = $this->createOrgWithOwner();
        $defaultSetting = app(BookingSlugService::class)->ensureSettingsForOrganization($org);
        $this->assertFalse($defaultSetting->allow_overlapping_bookings);
        $this->assertFalse((bool) $defaultSetting->fresh()?->allow_overlapping_bookings);
        $this->assertSame(1, $defaultSetting->effectiveMaxConcurrentBookings());

        $service = $this->createService($org, ['default_duration_minutes' => 30]);
        $defaultSetting->forceFill([
            'is_enabled' => true,
            'slug' => 'strict-overlap',
            'allow_overlapping_bookings' => false,
            'max_concurrent_bookings' => 3,
            'buffer_minutes' => 0,
            'min_lead_time_minutes' => 0,
        ])->save();

        $this->assertSame(1, $defaultSetting->fresh()?->effectiveMaxConcurrentBookings());

        $day = $this->nextOpenWeekday();
        app(OrganizationContext::class)->run($org->id, static function () use ($service, $day): void {
            Appointment::query()->create([
                'service_catalog_item_id' => $service->id,
                'client_name' => 'Existing 2PM Client',
                'client_phone' => '+63 917 111 0000',
                'title' => 'Consultation',
                'scheduled_start_at' => $day->setTime(14, 0)->utc(),
                'scheduled_end_at' => $day->setTime(14, 30)->utc(),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
        });

        $availability = app(AvailabilityService::class);
        $slots = $availability->getSlotsForDate($org, $defaultSetting->fresh() ?? $defaultSetting, $service, $day);
        $slot1400 = collect($slots)->firstWhere('start', '14:00');
        $slot1430 = collect($slots)->firstWhere('start', '14:30');
        $this->assertNotNull($slot1400);
        $this->assertFalse($slot1400['available']);
        $this->assertSame(0, $slot1400['remaining']);
        $this->assertNotNull($slot1430);
        $this->assertTrue($slot1430['available']);

        // Public slots endpoint mirrors locked capacity
        $publicSlots = $this->getJson("/book/strict-overlap/slots?date={$day->format('Y-m-d')}&service_id={$service->id}")
            ->assertOk()
            ->json('slots');
        $this->assertFalse(collect($publicSlots)->firstWhere('start', '14:00')['available']);
        $this->assertTrue(collect($publicSlots)->firstWhere('start', '14:30')['available']);

        // Request mode blocks overlapping 14:00, allows back-to-back 14:30
        $this->postJson('/book/strict-overlap', [
            'service_id' => $service->id,
            'date' => $day->format('Y-m-d'),
            'time' => '14:00',
            'client_name' => 'Overlap Request',
            'client_phone' => '09172220001',
        ])->assertStatus(422);

        $this->postJson('/book/strict-overlap', [
            'service_id' => $service->id,
            'date' => $day->format('Y-m-d'),
            'time' => '14:30',
            'client_name' => 'Touching Request',
            'client_phone' => '09172220002',
        ])->assertCreated();

        // Instant mode also blocks overlapping 14:00
        $defaultSetting->forceFill(['booking_mode' => OnlineBookingSetting::MODE_INSTANT])->save();
        $this->postJson('/book/strict-overlap', [
            'service_id' => $service->id,
            'date' => $day->format('Y-m-d'),
            'time' => '14:00',
            'client_name' => 'Overlap Instant',
            'client_phone' => '09172220003',
        ])->assertStatus(422);

        // Toggle ON via settings endpoint restores max_concurrent_bookings = 3
        $basePayload = [
            'is_enabled' => true,
            'slug' => 'strict-overlap',
            'booking_mode' => OnlineBookingSetting::MODE_INSTANT,
            'headline' => 'Book your visit online',
            'welcome_message' => null,
            'accent_color' => '#059669',
            'weekly_hours' => OnlineBookingSetting::defaultWeeklyHours(),
            'blocked_dates' => [],
            'slot_interval_minutes' => 30,
            'default_duration_minutes' => 30,
            'buffer_minutes' => 0,
            'max_concurrent_bookings' => 3,
            'min_lead_time_minutes' => 0,
            'max_advance_days' => 30,
            'show_prices' => true,
            'require_email' => false,
            'link_intake_form' => true,
            'notification_email' => 'frontdesk@clinic.ph',
            'custom_reply_template' => null,
            'confirmation_note' => null,
        ];

        $this->actingAs($owner)
            ->patchJson('/workspace/online-booking/settings', [
                ...$basePayload,
                'allow_overlapping_bookings' => true,
            ])
            ->assertOk();

        $this->assertTrue((bool) $defaultSetting->fresh()?->allow_overlapping_bookings);
        $this->assertSame(3, $defaultSetting->fresh()?->effectiveMaxConcurrentBookings());

        $this->postJson('/book/strict-overlap', [
            'service_id' => $service->id,
            'date' => $day->format('Y-m-d'),
            'time' => '14:00',
            'client_name' => 'Allowed Overlap',
            'client_phone' => '09172220004',
        ])->assertCreated();

        // Toggle back OFF preserves max_concurrent_bookings = 3 in DB while locking effective capacity to 1
        $this->actingAs($owner)
            ->patchJson('/workspace/online-booking/settings', [
                ...$basePayload,
                'allow_overlapping_bookings' => false,
            ])
            ->assertOk();

        $fresh = $defaultSetting->fresh();
        $this->assertNotNull($fresh);
        $this->assertFalse($fresh->allow_overlapping_bookings);
        $this->assertSame(3, $fresh->max_concurrent_bookings);
        $this->assertSame(1, $fresh->effectiveMaxConcurrentBookings());
    }

    public function test_confirm_and_reschedule_enforce_allow_overlapping_bookings_and_self_exclusion(): void
    {
        Mail::fake();

        [$org, $owner] = $this->createOrgWithOwner();
        $service = $this->createService($org, ['default_duration_minutes' => 60]);
        $setting = $this->createEnabledSetting($org, 'guard-clinic', [
            'allow_overlapping_bookings' => false,
            'max_concurrent_bookings' => 2,
            'buffer_minutes' => 0,
        ]);

        $day = $this->nextOpenWeekday();

        // Clear pending booking confirms cleanly (self-excluded)
        $clearBooking = OnlineBookingRequest::query()->create([
            'organization_id' => $org->id,
            'reference_code' => 'FLX-2612-CLR1',
            'service_id' => $service->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 60,
            'client_name' => 'Clear Request',
            'client_phone' => '+63 917 300 0001',
            'requested_start_at' => $day->setTime(14, 0)->utc(),
            'requested_end_at' => $day->setTime(15, 0)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        $this->actingAs($owner)
            ->postJson("/workspace/online-booking/requests/{$clearBooking->id}/confirm")
            ->assertOk()
            ->assertJsonPath('status', OnlineBookingRequest::STATUS_CONFIRMED);

        // Partial self-overlap reschedule (14:00–15:00 -> 14:30–15:30) succeeds
        $this->actingAs($owner)
            ->postJson("/workspace/online-booking/requests/{$clearBooking->id}/reschedule", [
                'date' => $day->format('Y-m-d'),
                'time' => '14:30',
            ])
            ->assertOk()
            ->assertJsonPath('status', OnlineBookingRequest::STATUS_RESCHEDULED);

        // Pending request overlapping the confirmed 14:30–15:30 booking cannot confirm while OFF
        $conflictBooking = OnlineBookingRequest::query()->create([
            'organization_id' => $org->id,
            'reference_code' => 'FLX-2612-CNF1',
            'service_id' => $service->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 60,
            'client_name' => 'Conflicting Request',
            'client_phone' => '+63 917 300 0002',
            'requested_start_at' => $day->setTime(15, 0)->utc(),
            'requested_end_at' => $day->setTime(16, 0)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        $this->actingAs($owner)
            ->postJson("/workspace/online-booking/requests/{$conflictBooking->id}/confirm")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['booking']);

        // Rescheduling onto another occupied slot is blocked while OFF
        $this->actingAs($owner)
            ->postJson("/workspace/online-booking/requests/{$conflictBooking->id}/reschedule", [
                'date' => $day->format('Y-m-d'),
                'time' => '14:30',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['slot']);

        // Enabling overlapping bookings (capacity 2) allows confirming the conflicting request
        $setting->forceFill(['allow_overlapping_bookings' => true])->save();
        $this->actingAs($owner)
            ->postJson("/workspace/online-booking/requests/{$conflictBooking->id}/confirm")
            ->assertOk()
            ->assertJsonPath('status', OnlineBookingRequest::STATUS_CONFIRMED);
    }

    public function test_symmetric_buffer_minutes_and_reschedule_slots_duration_override(): void
    {
        Mail::fake();
        Notification::fake();

        [$org, $owner] = $this->createOrgWithOwner();
        $service = $this->createService($org, ['default_duration_minutes' => 30]);
        $setting = $this->createEnabledSetting($org, 'buffer-clinic', [
            'allow_overlapping_bookings' => false,
            'max_concurrent_bookings' => 1,
            'slot_interval_minutes' => 30,
            'default_duration_minutes' => 30,
            'buffer_minutes' => 15,
            'min_lead_time_minutes' => 0,
        ]);

        $day = $this->nextOpenWeekday();

        // Existing appointment 09:00–10:00 with 15-min symmetric buffer blocks 10:00–10:30, leaves 10:30 open
        app(OrganizationContext::class)->run($org->id, static function () use ($service, $day): void {
            Appointment::query()->create([
                'service_catalog_item_id' => $service->id,
                'client_name' => 'Morning Client',
                'client_phone' => '+63 917 400 0001',
                'title' => 'Consultation',
                'scheduled_start_at' => $day->setTime(9, 0)->utc(),
                'scheduled_end_at' => $day->setTime(10, 0)->utc(),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
        });

        $availability = app(AvailabilityService::class);
        $slots = $availability->getSlotsForDate($org, $setting, $service, $day);
        $this->assertFalse(collect($slots)->firstWhere('start', '10:00')['available']);
        $this->assertTrue(collect($slots)->firstWhere('start', '10:30')['available']);

        // Public POST /book/{slug} rejects 10:00 (violates 15-min after-buffer of 09:00–10:00)
        $this->postJson('/book/buffer-clinic', [
            'service_id' => $service->id,
            'date' => $day->format('Y-m-d'),
            'time' => '10:00',
            'client_name' => 'Too Close',
            'client_phone' => '09174000002',
        ])->assertStatus(422);

        // Pending request sitting right inside the 15-min buffer cannot be confirmed
        $bufferConflict = OnlineBookingRequest::query()->create([
            'organization_id' => $org->id,
            'reference_code' => 'FLX-2612-BUF1',
            'service_id' => $service->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'client_name' => 'Buffer Pending',
            'client_phone' => '+63 917 400 0003',
            'requested_start_at' => $day->setTime(10, 0)->utc(),
            'requested_end_at' => $day->setTime(10, 30)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        $this->actingAs($owner)
            ->postJson("/workspace/online-booking/requests/{$bufferConflict->id}/confirm")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['booking']);

        // Rescheduling onto 10:00 is blocked; 10:30 succeeds
        $this->actingAs($owner)
            ->postJson("/workspace/online-booking/requests/{$bufferConflict->id}/reschedule", [
                'date' => $day->format('Y-m-d'),
                'time' => '10:00',
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['slot']);

        // Reschedule slot picker respects the booking's stored duration_minutes (60m) even though service is 30m
        $longBooking = OnlineBookingRequest::query()->create([
            'organization_id' => $org->id,
            'reference_code' => 'FLX-2612-LNG1',
            'service_id' => $service->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 60,
            'client_name' => 'Long Booking',
            'client_phone' => '+63 917 400 0004',
            'requested_start_at' => $day->setTime(15, 0)->utc(),
            'requested_end_at' => $day->setTime(16, 0)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        app(OrganizationContext::class)->run($org->id, static function () use ($service, $day): void {
            Appointment::query()->create([
                'service_catalog_item_id' => $service->id,
                'client_name' => 'Early Afternoon Client',
                'client_phone' => '+63 917 400 0005',
                'title' => 'Consultation',
                'scheduled_start_at' => $day->setTime(14, 0)->utc(),
                'scheduled_end_at' => $day->setTime(14, 30)->utc(),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
        });

        $pickerSlots = $this->actingAs($owner)
            ->getJson("/workspace/online-booking/slots?date={$day->format('Y-m-d')}&service_id={$service->id}&ignore_request_id={$longBooking->id}")
            ->assertOk()
            ->json('slots');

        // 13:00–14:00 (60m) touches 14:00–14:30 with 15m buffer -> blocked; 13:00–13:30 (30m) would have been open
        $this->assertFalse(collect($pickerSlots)->firstWhere('start', '13:00')['available']);
        // 10:30–11:30 is blocked by the pending 10:00–10:30 bufferConflict (15m buffer); 11:00–12:00 is open
        $this->assertFalse(collect($pickerSlots)->firstWhere('start', '10:30')['available']);
        $this->assertTrue(collect($pickerSlots)->firstWhere('start', '11:00')['available']);
    }
}
