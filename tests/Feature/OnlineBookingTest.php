<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Mail\MissedOnlineBookingAlertMail;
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
use App\Notifications\MissedOnlineBookingNotification;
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
            'notify_missed_bookings' => true,
            'missed_grace_minutes' => 30,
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

    public function test_describe_conflict_touching_slots_buffer_1x_hard_overlap_and_multiday_label(): void
    {
        [$org, $owner] = $this->createOrgWithOwner();
        $service = $this->createService($org, ['default_duration_minutes' => 30]);
        $setting = $this->createEnabledSetting($org, 'conflict-math', [
            'allow_overlapping_bookings' => false,
            'max_concurrent_bookings' => 1,
            'buffer_minutes' => 0,
        ]);

        $day = $this->nextOpenWeekday();
        app(OrganizationContext::class)->run($org->id, static function () use ($service, $day): void {
            Appointment::query()->create([
                'service_catalog_item_id' => $service->id,
                'client_name' => 'Existing 930',
                'client_phone' => '+63 917 500 0001',
                'title' => 'Consultation',
                'scheduled_start_at' => $day->setTime(9, 30)->utc(),
                'scheduled_end_at' => $day->setTime(10, 0)->utc(),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
        });

        $availability = app(AvailabilityService::class);

        // 1. Touching 9:00–9:30 vs 9:30–10:00 with buffer=0 -> no conflict
        $touchingZeroBuffer = $availability->describeConflict(
            $org,
            $setting,
            $day->setTime(9, 0)->utc(),
            $day->setTime(9, 30)->utc(),
        );
        $this->assertFalse($touchingZeroBuffer['has_conflict']);
        $this->assertSame('none', $touchingZeroBuffer['conflict_type']);
        $this->assertNull($touchingZeroBuffer['conflict_message']);
        $this->assertNull($touchingZeroBuffer['conflict_gap_minutes']);

        // 2. Touching 9:00–9:30 vs 9:30–10:00 with buffer=15 -> buffer conflict with 0 gap
        $setting->forceFill(['buffer_minutes' => 15])->save();
        $touchingWithBuffer = $availability->describeConflict(
            $org,
            $setting,
            $day->setTime(9, 0)->utc(),
            $day->setTime(9, 30)->utc(),
        );
        $this->assertTrue($touchingWithBuffer['has_conflict']);
        $this->assertSame('buffer', $touchingWithBuffer['conflict_type']);
        $this->assertSame(0, $touchingWithBuffer['conflict_gap_minutes']);
        $this->assertStringContainsString('15-min buffer', (string) $touchingWithBuffer['conflict_message']);

        // 3. Exactly 15 min apart (9:00–9:30 vs 9:45–10:15) with buffer=15 -> none (proves 1x buffer, not 2x)
        $exactlyOneBufferApart = $availability->describeConflict(
            $org,
            $setting,
            $day->setTime(9, 45)->utc(),
            $day->setTime(10, 15)->utc(),
        );
        // Existing appointment is 9:30–10:00, so compare 10:15–10:45 (15m gap after 10:00)
        $this->assertTrue($exactlyOneBufferApart['has_conflict']); // 9:45–10:15 genuinely overlaps 9:30–10:00
        $oneBufferAfter = $availability->describeConflict(
            $org,
            $setting,
            $day->setTime(10, 15)->utc(),
            $day->setTime(10, 45)->utc(),
        );
        $this->assertFalse($oneBufferAfter['has_conflict']);
        $this->assertSame('none', $oneBufferAfter['conflict_type']);

        // 4. True overlap 9:15–9:45 vs 9:30–10:00 -> overlap with negative gap (-15)
        $hardOverlap = $availability->describeConflict(
            $org,
            $setting,
            $day->setTime(9, 15)->utc(),
            $day->setTime(9, 45)->utc(),
        );
        $this->assertTrue($hardOverlap['has_conflict']);
        $this->assertSame('overlap', $hardOverlap['conflict_type']);
        $this->assertSame(-15, $hardOverlap['conflict_gap_minutes']);
        $this->assertStringContainsString('Overlaps with', (string) $hardOverlap['conflict_message']);

        // 5. Multi-day booking shows explicit end date in time_label and surfaces overlap in index
        $multiDayEnd = $day->addDays(3);
        OnlineBookingRequest::query()->create([
            'organization_id' => $org->id,
            'reference_code' => 'FLX-2612-MLTD',
            'service_id' => $service->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'client_name' => 'Multi Day',
            'client_phone' => '+63 917 500 0009',
            'requested_start_at' => $day->setTime(9, 0)->utc(),
            'requested_end_at' => $multiDayEnd->setTime(9, 30)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        $this->actingAs($owner)
            ->get('/workspace/online-booking?status=pending')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('workspace/online-booking/index')
                ->where('requests.data.0.conflict_type', 'overlap')
                ->where('requests.data.0.time_label', $day->setTime(9, 0)->format('g:i A').' – '.$multiDayEnd->setTime(9, 30)->format('M j, g:i A'))
            );
    }

    public function test_process_missed_command_expiry_past_due_idempotency_dry_run_and_recovery_actions(): void
    {
        Mail::fake();
        Notification::fake();

        [$orgA, $ownerA] = $this->createOrgWithOwner('Org A', 'org-a');
        [$orgB, $ownerB] = $this->createOrgWithOwner('Org B', 'org-b');
        $serviceA = $this->createService($orgA, ['default_duration_minutes' => 30]);
        $serviceB = $this->createService($orgB, ['default_duration_minutes' => 30]);

        $this->createEnabledSetting($orgA, 'missed-org-a', [
            'missed_grace_minutes' => 30,
            'notify_missed_bookings' => true,
            'notification_email' => 'ops-a@clinic.ph',
        ]);
        $this->createEnabledSetting($orgB, 'missed-org-b', [
            'missed_grace_minutes' => 30,
            'notify_missed_bookings' => false,
            'notification_email' => 'ops-b@clinic.ph',
        ]);

        $nowLocal = CarbonImmutable::now('Asia/Manila');

        // 1. Pending request ended 180 min ago (> 30 min grace, isolated from other test windows) -> expires
        $stalePending = OnlineBookingRequest::query()->create([
            'organization_id' => $orgA->id,
            'reference_code' => 'FLX-2612-EXP1',
            'service_id' => $serviceA->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'client_name' => 'Late Pending',
            'client_phone' => '+63 917 600 0001',
            'client_email' => 'customer-never-emailed@example.com',
            'requested_start_at' => $nowLocal->subMinutes(210)->utc(),
            'requested_end_at' => $nowLocal->subMinutes(180)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        // 2. Pending request ended 10 min ago (< 30 min grace) -> NOT expired yet
        $withinGracePending = OnlineBookingRequest::query()->create([
            'organization_id' => $orgA->id,
            'reference_code' => 'FLX-2612-GRC1',
            'service_id' => $serviceA->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'client_name' => 'Grace Pending',
            'client_phone' => '+63 917 600 0002',
            'requested_start_at' => $nowLocal->subMinutes(40)->utc(),
            'requested_end_at' => $nowLocal->subMinutes(10)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        // 3. Past-due confirmed booking with scheduled appointment -> keeps status, notifies once
        $pastDueAppt = app(OrganizationContext::class)->run($orgA->id, static fn (): Appointment => Appointment::query()->create([
            'service_catalog_item_id' => $serviceA->id,
            'client_name' => 'Past Due Confirmed',
            'client_phone' => '+63 917 600 0003',
            'title' => 'Consultation',
            'scheduled_start_at' => $nowLocal->subMinutes(90)->utc(),
            'scheduled_end_at' => $nowLocal->subMinutes(60)->utc(),
            'booking_type' => Appointment::BOOKING_SCHEDULED,
            'status' => Appointment::STATUS_SCHEDULED,
        ]));

        $pastDueConfirmed = OnlineBookingRequest::query()->create([
            'organization_id' => $orgA->id,
            'reference_code' => 'FLX-2612-PSD1',
            'service_id' => $serviceA->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'appointment_id' => $pastDueAppt->id,
            'client_name' => 'Past Due Confirmed',
            'client_phone' => '+63 917 600 0003',
            'client_email' => 'confirmed-customer@example.com',
            'requested_start_at' => $nowLocal->subMinutes(90)->utc(),
            'requested_end_at' => $nowLocal->subMinutes(60)->utc(),
            'status' => OnlineBookingRequest::STATUS_CONFIRMED,
        ]);

        // 4. Past-due confirmed booking whose linked appointment is already completed -> ignored
        $completedAppt = app(OrganizationContext::class)->run($orgA->id, static fn (): Appointment => Appointment::query()->create([
            'service_catalog_item_id' => $serviceA->id,
            'client_name' => 'Already Done',
            'client_phone' => '+63 917 600 0004',
            'title' => 'Consultation',
            'scheduled_start_at' => $nowLocal->subMinutes(120)->utc(),
            'scheduled_end_at' => $nowLocal->subMinutes(90)->utc(),
            'booking_type' => Appointment::BOOKING_SCHEDULED,
            'status' => Appointment::STATUS_COMPLETED,
        ]));

        $alreadyCompletedBooking = OnlineBookingRequest::query()->create([
            'organization_id' => $orgA->id,
            'reference_code' => 'FLX-2612-CMP1',
            'service_id' => $serviceA->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'appointment_id' => $completedAppt->id,
            'client_name' => 'Already Done',
            'client_phone' => '+63 917 600 0004',
            'requested_start_at' => $nowLocal->subMinutes(120)->utc(),
            'requested_end_at' => $nowLocal->subMinutes(90)->utc(),
            'status' => OnlineBookingRequest::STATUS_CONFIRMED,
        ]);

        // 5. Org B stale pending (notify_missed_bookings = false) -> isolated from --org=orgA
        $orgBPending = OnlineBookingRequest::query()->create([
            'organization_id' => $orgB->id,
            'reference_code' => 'FLX-2612-ORGB',
            'service_id' => $serviceB->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'client_name' => 'Org B Late',
            'client_phone' => '+63 917 600 0005',
            'requested_start_at' => $nowLocal->subMinutes(90)->utc(),
            'requested_end_at' => $nowLocal->subMinutes(60)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        // Dry run makes zero writes and sends zero mail/notifications
        $this->artisan('online-booking:process-missed', ['--dry-run' => true, '--org' => $orgA->id])
            ->assertSuccessful();

        $this->assertSame(OnlineBookingRequest::STATUS_PENDING, $stalePending->fresh()?->status);
        $this->assertNull($pastDueConfirmed->fresh()?->missed_notified_at);
        Mail::assertNothingQueued();
        Notification::assertNothingSent();

        // Real run scoped to Org A
        $this->artisan('online-booking:process-missed', ['--org' => $orgA->id])
            ->assertSuccessful();

        $stalePending->refresh();
        $withinGracePending->refresh();
        $pastDueConfirmed->refresh();
        $alreadyCompletedBooking->refresh();
        $orgBPending->refresh();

        $this->assertSame(OnlineBookingRequest::STATUS_EXPIRED, $stalePending->status);
        $this->assertNotNull($stalePending->expired_at);
        $this->assertNotNull($stalePending->missed_notified_at);
        $this->assertSame(OnlineBookingRequest::STATUS_PENDING, $withinGracePending->status);

        // Past-due confirmed keeps status (NOT auto-marked no_show) and stamps missed_notified_at
        $this->assertSame(OnlineBookingRequest::STATUS_CONFIRMED, $pastDueConfirmed->status);
        $this->assertNotNull($pastDueConfirmed->missed_notified_at);
        $this->assertSame(Appointment::STATUS_SCHEDULED, $pastDueAppt->fresh()?->status);

        // Completed linked appointment ignored
        $this->assertNull($alreadyCompletedBooking->missed_notified_at);

        // Org B untouched due to --org scoping
        $this->assertSame(OnlineBookingRequest::STATUS_PENDING, $orgBPending->status);

        // Slot occupied by expired request is now free in AvailabilityService
        $this->assertFalse(app(AvailabilityService::class)->hasOverlapConflict(
            $orgA->id,
            $stalePending->requested_start_at->utc(),
            $stalePending->requested_end_at->utc(),
            1,
        ));

        // Org A received 2 notifications & 2 queued emails (1 expired + 1 past_due); customers never emailed
        Notification::assertSentToTimes($ownerA, MissedOnlineBookingNotification::class, 2);
        Notification::assertNotSentTo($ownerB, MissedOnlineBookingNotification::class);
        Mail::assertQueued(MissedOnlineBookingAlertMail::class, 2);
        Mail::assertQueued(MissedOnlineBookingAlertMail::class, static fn (MissedOnlineBookingAlertMail $mail): bool => $mail->hasTo('ops-a@clinic.ph') && $mail->queue === null);
        Mail::assertNotQueued(OnlineBookingClientMail::class);

        // 2nd run is idempotent for Org A and respects notify_missed_bookings=false for Org B
        $this->artisan('online-booking:process-missed')->assertSuccessful();
        $this->assertSame(OnlineBookingRequest::STATUS_EXPIRED, $orgBPending->fresh()?->status);
        Notification::assertSentToTimes($ownerA, MissedOnlineBookingNotification::class, 2);
        Notification::assertNotSentTo($ownerB, MissedOnlineBookingNotification::class);
        Mail::assertQueued(MissedOnlineBookingAlertMail::class, 2);

        // Confirming an expired booking returns 422
        $this->actingAs($ownerA)
            ->postJson("/workspace/online-booking/requests/{$stalePending->id}/confirm")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['booking']);

        // Recovery action: mark-no-show updates linked appointment and clears is_past_due
        $this->actingAs($ownerA)
            ->postJson("/workspace/online-booking/requests/{$pastDueConfirmed->id}/mark-no-show", [
                'staff_note' => 'Client did not arrive.',
            ])
            ->assertOk();
        $this->assertSame(Appointment::STATUS_NO_SHOW, $pastDueAppt->fresh()?->status);

        // Recovery action: complete updates another past-due booking's linked appointment
        $completeAppt = app(OrganizationContext::class)->run($orgA->id, static fn (): Appointment => Appointment::query()->create([
            'service_catalog_item_id' => $serviceA->id,
            'client_name' => 'Walked In Late',
            'client_phone' => '+63 917 600 0006',
            'title' => 'Consultation',
            'scheduled_start_at' => $nowLocal->subMinutes(90)->utc(),
            'scheduled_end_at' => $nowLocal->subMinutes(60)->utc(),
            'booking_type' => Appointment::BOOKING_SCHEDULED,
            'status' => Appointment::STATUS_SCHEDULED,
        ]));

        $completeBooking = OnlineBookingRequest::query()->create([
            'organization_id' => $orgA->id,
            'reference_code' => 'FLX-2612-FIN1',
            'service_id' => $serviceA->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'appointment_id' => $completeAppt->id,
            'client_name' => 'Walked In Late',
            'client_phone' => '+63 917 600 0006',
            'requested_start_at' => $nowLocal->subMinutes(90)->utc(),
            'requested_end_at' => $nowLocal->subMinutes(60)->utc(),
            'status' => OnlineBookingRequest::STATUS_CONFIRMED,
        ]);

        $this->actingAs($ownerB)
            ->postJson("/workspace/online-booking/requests/{$completeBooking->id}/complete")
            ->assertNotFound();

        $this->actingAs($ownerA)
            ->postJson("/workspace/online-booking/requests/{$completeBooking->id}/complete")
            ->assertOk();
        $this->assertSame(Appointment::STATUS_COMPLETED, $completeAppt->fresh()?->status);

        // Ensure is_past_due is cleared on past_due tab after recovery
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=past_due')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('counts.past_due', 0)
                ->has('requests.data', 0)
            );
    }

    public function test_online_booking_table_pagination_filters_sorting_and_tenant_isolation(): void
    {
        [$orgA, $ownerA] = $this->createOrgWithOwner('Table Org A', 'table-org-a');
        [$orgB] = $this->createOrgWithOwner('Table Org B', 'table-org-b');
        $serviceA = $this->createService($orgA);
        $serviceB = $this->createService($orgB);
        $this->createEnabledSetting($orgA, 'table-org-a');
        $this->createEnabledSetting($orgB, 'table-org-b');

        $baseDay = $this->nextOpenWeekday();

        // 15 records in Org A: 10 pending, 2 expired, 2 past-due confirmed, 1 declined
        for ($i = 1; $i <= 10; $i++) {
            OnlineBookingRequest::query()->create([
                'organization_id' => $orgA->id,
                'reference_code' => sprintf('FLX-2612-P%03d', $i),
                'service_id' => $serviceA->id,
                'service_name_snapshot' => $i === 1 ? 'Root Canal Special' : 'Consultation',
                'service_price_minor' => 50000,
                'duration_minutes' => 30,
                'client_name' => sprintf('Pending Client %02d', $i),
                'client_phone' => sprintf('+63 917 700 %04d', $i),
                'requested_start_at' => $baseDay->addDays($i)->setTime(10, 0)->utc(),
                'requested_end_at' => $baseDay->addDays($i)->setTime(10, 30)->utc(),
                'status' => OnlineBookingRequest::STATUS_PENDING,
                'source_channel' => $i <= 3 ? 'fb' : 'direct',
            ]);
        }

        for ($i = 1; $i <= 2; $i++) {
            OnlineBookingRequest::query()->create([
                'organization_id' => $orgA->id,
                'reference_code' => sprintf('FLX-2612-E%03d', $i),
                'service_id' => $serviceA->id,
                'service_name_snapshot' => 'Consultation',
                'service_price_minor' => 50000,
                'duration_minutes' => 30,
                'client_name' => "Expired Client {$i}",
                'client_phone' => "+63 917 710 000{$i}",
                'requested_start_at' => CarbonImmutable::now('Asia/Manila')->subHours(4)->utc(),
                'requested_end_at' => CarbonImmutable::now('Asia/Manila')->subHours(3)->utc(),
                'status' => OnlineBookingRequest::STATUS_EXPIRED,
                'expired_at' => now(),
                'source_channel' => 'ig',
            ]);
        }

        for ($i = 1; $i <= 2; $i++) {
            OnlineBookingRequest::query()->create([
                'organization_id' => $orgA->id,
                'reference_code' => sprintf('FLX-2612-D%03d', $i),
                'service_id' => $serviceA->id,
                'service_name_snapshot' => 'Consultation',
                'service_price_minor' => 50000,
                'duration_minutes' => 30,
                'client_name' => "Past Due Client {$i}",
                'client_phone' => "+63 917 720 000{$i}",
                'requested_start_at' => CarbonImmutable::now('Asia/Manila')->subHours(3)->utc(),
                'requested_end_at' => CarbonImmutable::now('Asia/Manila')->subHours(2)->utc(),
                'status' => OnlineBookingRequest::STATUS_CONFIRMED,
                'source_channel' => 'sms',
            ]);
        }

        OnlineBookingRequest::query()->create([
            'organization_id' => $orgA->id,
            'reference_code' => 'FLX-2612-X001',
            'service_id' => $serviceA->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'client_name' => 'Declined Client',
            'client_phone' => '+63 917 730 0001',
            'requested_start_at' => $baseDay->setTime(11, 0)->utc(),
            'requested_end_at' => $baseDay->setTime(11, 30)->utc(),
            'status' => OnlineBookingRequest::STATUS_DECLINED,
            'source_channel' => 'direct',
        ]);

        // Org B record must never appear in Org A's table or counts
        OnlineBookingRequest::query()->create([
            'organization_id' => $orgB->id,
            'reference_code' => 'FLX-2612-Z999',
            'service_id' => $serviceB->id,
            'service_name_snapshot' => 'Secret Org B Service',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'client_name' => 'Secret Org B Client',
            'client_phone' => '+63 917 999 0001',
            'requested_start_at' => $baseDay->setTime(11, 0)->utc(),
            'requested_end_at' => $baseDay->setTime(11, 30)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        // Page 1 of status=all with per_page=10 returns 10 rows and full DB counts across all 15
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=all&per_page=10&page=1')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('requests.data', 10)
                ->where('requests.total', 15)
                ->where('requests.currentPage', 1)
                ->where('requests.lastPage', 2)
                ->where('counts.all', 15)
                ->where('counts.pending', 10)
                ->where('counts.expired', 2)
                ->where('counts.past_due', 2)
                ->where('counts.declined', 1)
            );

        // Page 2 returns remaining 5 rows
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=all&per_page=10&page=2')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('requests.data', 5)
                ->where('requests.currentPage', 2)
            );

        // Search filter matches service name case-insensitively
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=all&search=root%20canal')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('requests.data', 1)
                ->where('requests.data.0.reference_code', 'FLX-2612-P001')
            );

        // status=expired filter
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=expired')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('requests.data', 2)
            );

        // status=past_due filter
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=past_due')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('requests.data', 2)
                ->where('requests.data.0.is_past_due', true)
            );

        // source=fb filter
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=all&source=fb')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('requests.data', 3)
            );

        // Invalid sort/dir safely falls back to allowlisted defaults
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=pending&sort=client_name;DROP%20TABLE&dir=sideways')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('filters.sort', 'requested_start_at')
                ->where('filters.dir', 'asc')
            );

        // Valid sort=client_name&dir=desc orders deterministically
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=pending&sort=client_name&dir=desc')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('requests.data.0.client_name', 'Pending Client 10')
                ->where('filters.sort', 'client_name')
                ->where('filters.dir', 'desc')
            );
    }

    public function test_setup_checklist_tracks_real_state_and_enforces_organization_isolation(): void
    {
        [$orgA, $ownerA] = $this->createOrgWithOwner('Checklist Org A', 'checklist-org-a');
        [$orgB] = $this->createOrgWithOwner('Checklist Org B', 'checklist-org-b');

        $closedHours = [];
        foreach (OnlineBookingSetting::defaultWeeklyHours() as $day => $rule) {
            $closedHours[$day] = [...$rule, 'enabled' => false];
        }

        // Org A starts paused, 0 open days, 0 bookable services, no requests
        $settingA = $this->createEnabledSetting($orgA, 'checklist-org-a', [
            'is_enabled' => false,
            'weekly_hours' => $closedHours,
            'notification_email' => null,
        ]);

        // Org B has active bookable services and booking requests -> must NEVER leak into Org A
        $serviceB = $this->createService($orgB, ['is_active' => true, 'is_bookable_online' => true]);
        $this->createEnabledSetting($orgB, 'checklist-org-b');
        OnlineBookingRequest::query()->create([
            'organization_id' => $orgB->id,
            'reference_code' => 'FLX-2612-ISO1',
            'service_id' => $serviceB->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'client_name' => 'Org B Client',
            'client_phone' => '+63 917 999 1111',
            'requested_start_at' => $this->nextOpenWeekday()->setTime(10, 0)->utc(),
            'requested_end_at' => $this->nextOpenWeekday()->setTime(10, 30)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        $this->actingAs($ownerA)
            ->get('/workspace/online-booking')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('organizationId', $orgA->id)
                ->where('setupChecklist.totalRequiredCount', 5)
                ->where('setupChecklist.completedCount', 2) // booking_link (org/owner email fallback) + mode_reviewed
                ->where('setupChecklist.isReady', false)
                ->where('setupChecklist.bookableServicesCount', 0)
                ->where('setupChecklist.openDaysCount', 0)
                ->where('setupChecklist.hasReceivedBookings', false)
                ->where('setupChecklist.steps', function ($steps): bool {
                    $byKey = collect($steps)->keyBy('key');

                    return $byKey['booking_link']['completed'] === true
                        && $byKey['mode_reviewed']['completed'] === true
                        && $byKey['hours_configured']['completed'] === false
                        && $byKey['services_ready']['completed'] === false
                        && $byKey['go_live']['completed'] === false
                        && $byKey['share_ready']['completed'] === false
                        && $byKey['share_ready']['required'] === false;
                })
            );

        // Enable 2 active bookable services + 1 inactive bookable service (must NOT count!)
        $this->createService($orgA, ['name' => 'Active One', 'is_active' => true, 'is_bookable_online' => true]);
        $this->createService($orgA, ['name' => 'Active Two', 'is_active' => true, 'is_bookable_online' => true]);
        $this->createService($orgA, ['name' => 'Inactive Ignored', 'is_active' => false, 'is_bookable_online' => true]);

        $settingA->forceFill([
            'is_enabled' => true,
            'weekly_hours' => OnlineBookingSetting::defaultWeeklyHours(),
        ])->save();

        $this->actingAs($ownerA)
            ->get('/workspace/online-booking')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('setupChecklist.completedCount', 5)
                ->where('setupChecklist.totalRequiredCount', 5)
                ->where('setupChecklist.isReady', true)
                ->where('setupChecklist.bookableServicesCount', 2)
                ->where('setupChecklist.hasReceivedBookings', false)
                ->where('setupChecklist.steps', function ($steps): bool {
                    $byKey = collect($steps)->keyBy('key');

                    return $byKey['services_ready']['detail'] === '2 services bookable'
                        && $byKey['go_live']['completed'] === true
                        && $byKey['share_ready']['completed'] === false;
                })
            );
    }

    public function test_online_booking_date_presets_range_filter_timezone_boundary_and_org_isolation(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-29 10:00:00', 'Asia/Manila'));

        [$orgA, $ownerA] = $this->createOrgWithOwner('Date Filter A', 'date-filter-a');
        [$orgB] = $this->createOrgWithOwner('Date Filter B', 'date-filter-b');
        $serviceA = $this->createService($orgA);
        $serviceB = $this->createService($orgB);
        $this->createEnabledSetting($orgA, 'date-filter-a');
        $this->createEnabledSetting($orgB, 'date-filter-b');

        $makeRequest = static function (Organization $org, ServiceCatalogItem $service, string $ref, string $startLocal): OnlineBookingRequest {
            $start = CarbonImmutable::parse($startLocal, 'Asia/Manila')->utc();

            return OnlineBookingRequest::query()->create([
                'organization_id' => $org->id,
                'reference_code' => $ref,
                'service_id' => $service->id,
                'service_name_snapshot' => 'Consultation',
                'service_price_minor' => 50000,
                'duration_minutes' => 30,
                'client_name' => $ref,
                'client_phone' => '+63 917 800 0000',
                'requested_start_at' => $start,
                'requested_end_at' => $start->addMinutes(30),
                'status' => OnlineBookingRequest::STATUS_PENDING,
            ]);
        };

        $makeRequest($orgA, $serviceA, 'FLX-PAST', '2026-12-28 23:30:00');
        // 00:30 Asia/Manila Dec 29 is 2026-12-28 16:30 UTC -> must match Today in Asia/Manila!
        $makeRequest($orgA, $serviceA, 'FLX-TODAY', '2026-12-29 00:30:00');
        $makeRequest($orgA, $serviceA, 'FLX-TOMORROW', '2026-12-30 10:00:00');
        $makeRequest($orgA, $serviceA, 'FLX-DAY6', '2027-01-04 18:00:00');
        $makeRequest($orgA, $serviceA, 'FLX-DAY10', '2027-01-08 09:00:00');
        // Org B record on Today must never appear
        $makeRequest($orgB, $serviceB, 'FLX-ORGB', '2026-12-29 11:00:00');

        // today
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=all&date_preset=today')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('filters.datePreset', 'today')
                ->has('requests.data', 1)
                ->where('requests.data.0.reference_code', 'FLX-TODAY')
            );

        // tomorrow
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=all&date_preset=tomorrow')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('filters.datePreset', 'tomorrow')
                ->has('requests.data', 1)
                ->where('requests.data.0.reference_code', 'FLX-TOMORROW')
            );

        // next_7_days (Dec 29 .. Jan 4 inclusive)
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=all&date_preset=next_7_days')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('filters.datePreset', 'next_7_days')
                ->has('requests.data', 3)
            );

        // past
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=all&date_preset=past')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('filters.datePreset', 'past')
                ->has('requests.data', 1)
                ->where('requests.data.0.reference_code', 'FLX-PAST')
            );

        // custom range overrides date_preset
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=all&date_preset=today&date_from=2026-12-30&date_to=2027-01-05')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('filters.datePreset', 'all')
                ->where('filters.dateFrom', '2026-12-30')
                ->where('filters.dateTo', '2027-01-05')
                ->has('requests.data', 2)
            );

        // invalid date values are safely ignored
        $this->actingAs($ownerA)
            ->get('/workspace/online-booking?status=all&date_preset=bogus&date_from=not-a-date&date_to=2026-99-99')
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('filters.datePreset', 'all')
                ->where('filters.dateFrom', '')
                ->where('filters.dateTo', '')
                ->has('requests.data', 5)
            );
    }

    public function test_online_booking_notifications_deep_link_to_exact_reference_code(): void
    {
        Mail::fake();

        [$org, $owner] = $this->createOrgWithOwner('Focus Notif Org', 'focus-notif-org');
        $service = $this->createService($org);
        $this->createEnabledSetting($org, 'focus-notif-org');

        $day = $this->nextOpenWeekday();

        // 1. Submit a new request -> NewOnlineBookingNotification links straight to ref
        $response = $this->postJson('/book/focus-notif-org', [
            'service_id' => $service->id,
            'date' => $day->format('Y-m-d'),
            'time' => '10:00',
            'client_name' => 'Focused Client',
            'client_phone' => '09171112233',
        ])->assertCreated();

        $ref = (string) $response->json('booking.reference_code');
        $storedNew = $owner->fresh()?->notifications()->first();
        $this->assertNotNull($storedNew);
        $newActionUrl = (string) ($storedNew->data['action_url'] ?? '');
        $this->assertStringContainsString('status=all', $newActionUrl);
        $this->assertStringContainsString('search='.$ref, $newActionUrl);
        $this->assertStringContainsString("[{$ref}]", (string) ($storedNew->data['body'] ?? ''));

        // Visiting action_url returns strictly that single booking row
        $this->actingAs($owner)
            ->get($newActionUrl)
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('requests.data', 1)
                ->where('requests.data.0.reference_code', $ref)
            );

        // 2. Missed/expired notification also links straight to exact ref
        $stale = OnlineBookingRequest::query()->create([
            'organization_id' => $org->id,
            'reference_code' => 'FLX-2612-MISS',
            'service_id' => $service->id,
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'client_name' => 'Missed Client',
            'client_phone' => '+63 917 444 5555',
            'requested_start_at' => CarbonImmutable::now('Asia/Manila')->subHours(3)->utc(),
            'requested_end_at' => CarbonImmutable::now('Asia/Manila')->subHours(2)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);
        $this->assertNotNull($stale->id);

        $this->artisan('online-booking:process-missed', ['--org' => $org->id])
            ->assertSuccessful();

        $storedMissed = $owner->fresh()?->notifications()
            ->where('data->type_key', 'online_booking_missed')
            ->first();
        $this->assertNotNull($storedMissed);
        $missedActionUrl = (string) ($storedMissed->data['action_url'] ?? '');
        $this->assertStringContainsString('status=all', $missedActionUrl);
        $this->assertStringContainsString('search=FLX-2612-MISS', $missedActionUrl);
        $this->assertStringContainsString('[FLX-2612-MISS]', (string) ($storedMissed->data['body'] ?? ''));

        $this->actingAs($owner)
            ->get($missedActionUrl)
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('requests.data', 1)
                ->where('requests.data.0.reference_code', 'FLX-2612-MISS')
            );
    }
}
