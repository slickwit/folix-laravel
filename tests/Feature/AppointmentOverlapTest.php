<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Appointment;
use App\Models\OnlineBookingRequest;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class AppointmentOverlapTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array{0: Organization, 1: User}
     */
    private function createOrgWithOwner(string $name = 'Overlap Test Clinic'): array
    {
        $org = Organization::query()->create([
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(4)),
            'contact_email' => 'owner@example.com',
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);

        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create([
            'email' => 'owner-'.Str::lower(Str::random(6)).'@example.com',
        ]);

        return [$org, $owner];
    }

    private function createAppointment(Organization $org, CarbonImmutable $startLocal, CarbonImmutable $endLocal, array $overrides = []): Appointment
    {
        return app(OrganizationContext::class)->run($org->id, static fn (): Appointment => Appointment::query()->create([
            'client_name' => 'Test Client',
            'title' => 'Consultation',
            'scheduled_start_at' => $startLocal->utc(),
            'scheduled_end_at' => $endLocal->utc(),
            'booking_type' => Appointment::BOOKING_SCHEDULED,
            'status' => Appointment::STATUS_SCHEDULED,
            ...$overrides,
        ]));
    }

    public function test_check_overlap_detects_active_appointments_and_unlinked_pending_requests_and_caps_list(): void
    {
        [$org, $owner] = $this->createOrgWithOwner();
        $day = CarbonImmutable::now('Asia/Manila')->addDay()->startOfDay();

        $statuses = [
            Appointment::STATUS_SCHEDULED,
            Appointment::STATUS_CHECKED_IN,
            Appointment::STATUS_IN_PROGRESS,
            Appointment::STATUS_COMPLETED,
        ];

        foreach ($statuses as $idx => $status) {
            $this->createAppointment(
                $org,
                $day->setTime(14, 0),
                $day->setTime(15, 0),
                [
                    'client_name' => "Active {$idx}",
                    'status' => $status,
                ],
            );
        }

        // Two unlinked pending online booking requests (total conflicts = 6, response capped at 5)
        OnlineBookingRequest::query()->create([
            'organization_id' => $org->id,
            'reference_code' => 'FLX-2612-AAA1',
            'service_name_snapshot' => 'Deep Clean',
            'service_price_minor' => 80000,
            'duration_minutes' => 60,
            'client_name' => 'Pending One',
            'client_phone' => '+63 917 000 0001',
            'requested_start_at' => $day->setTime(14, 15)->utc(),
            'requested_end_at' => $day->setTime(14, 45)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        OnlineBookingRequest::query()->create([
            'organization_id' => $org->id,
            'reference_code' => 'FLX-2612-AAA2',
            'service_name_snapshot' => 'Whitening',
            'service_price_minor' => 120000,
            'duration_minutes' => 60,
            'client_name' => 'Pending Two',
            'client_phone' => '+63 917 000 0002',
            'requested_start_at' => $day->setTime(14, 30)->utc(),
            'requested_end_at' => $day->setTime(15, 30)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        $response = $this->actingAs($owner)
            ->getJson('/workspace/appointments/check-overlap?'.http_build_query([
                'scheduled_start_at' => $day->setTime(14, 0)->format('Y-m-d\TH:i'),
                'scheduled_end_at' => $day->setTime(15, 0)->format('Y-m-d\TH:i'),
            ]))
            ->assertOk()
            ->assertJsonPath('hasOverlap', true)
            ->assertJsonPath('totalCount', 6);

        $this->assertCount(5, $response->json('conflicts'));
    }

    public function test_check_overlap_ignores_cancelled_no_show_touching_linked_and_excluded_appointment(): void
    {
        [$org, $owner] = $this->createOrgWithOwner();
        $day = CarbonImmutable::now('Asia/Manila')->addDay()->startOfDay();

        $self = $this->createAppointment($org, $day->setTime(14, 0), $day->setTime(14, 30), [
            'client_name' => 'Self Appointment',
            'status' => Appointment::STATUS_SCHEDULED,
        ]);

        // Cancelled & no-show must be ignored
        $this->createAppointment($org, $day->setTime(14, 0), $day->setTime(14, 30), [
            'client_name' => 'Cancelled Client',
            'status' => Appointment::STATUS_CANCELLED,
        ]);
        $this->createAppointment($org, $day->setTime(14, 0), $day->setTime(14, 30), [
            'client_name' => 'NoShow Client',
            'status' => Appointment::STATUS_NO_SHOW,
        ]);

        // Touching back-to-back slot (14:30–15:00) must NOT warn for 14:00–14:30
        $this->createAppointment($org, $day->setTime(14, 30), $day->setTime(15, 0), [
            'client_name' => 'Touching Client',
            'status' => Appointment::STATUS_SCHEDULED,
        ]);

        // Linked confirmed online booking request must NOT double-count
        OnlineBookingRequest::query()->create([
            'organization_id' => $org->id,
            'appointment_id' => $self->id,
            'reference_code' => 'FLX-2612-LNK1',
            'service_name_snapshot' => 'Consultation',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'client_name' => 'Linked Booking',
            'client_phone' => '+63 917 123 4567',
            'requested_start_at' => $day->setTime(14, 0)->utc(),
            'requested_end_at' => $day->setTime(14, 30)->utc(),
            'status' => OnlineBookingRequest::STATUS_CONFIRMED,
        ]);

        // Excluding self leaves zero conflicts
        $this->actingAs($owner)
            ->getJson('/workspace/appointments/check-overlap?'.http_build_query([
                'scheduled_start_at' => $day->setTime(14, 0)->format('Y-m-d\TH:i'),
                'scheduled_end_at' => $day->setTime(14, 30)->format('Y-m-d\TH:i'),
                'exclude_appointment_id' => $self->id,
            ]))
            ->assertOk()
            ->assertJsonPath('hasOverlap', false)
            ->assertJsonPath('totalCount', 0)
            ->assertJsonCount(0, 'conflicts');

        // Without excluding self, only the single appointment shows (not the linked online request)
        $this->actingAs($owner)
            ->getJson('/workspace/appointments/check-overlap?'.http_build_query([
                'scheduled_start_at' => $day->setTime(14, 0)->format('Y-m-d\TH:i'),
                'scheduled_end_at' => $day->setTime(14, 30)->format('Y-m-d\TH:i'),
            ]))
            ->assertOk()
            ->assertJsonPath('hasOverlap', true)
            ->assertJsonPath('totalCount', 1)
            ->assertJsonPath('conflicts.0.kind', 'appointment');
    }

    public function test_check_overlap_end_fallback_tenant_isolation_and_manual_override_save(): void
    {
        [$orgA, $ownerA] = $this->createOrgWithOwner('Clinic A');
        [$orgB] = $this->createOrgWithOwner('Clinic B');
        $day = CarbonImmutable::now('Asia/Manila')->addDay()->startOfDay();

        $serviceA = app(OrganizationContext::class)->run($orgA->id, static fn (): ServiceCatalogItem => ServiceCatalogItem::query()->create([
            'name' => 'Long Session',
            'category' => 'General',
            'default_price_minor' => 100000,
            'default_duration_minutes' => 90,
            'is_active' => true,
        ]));

        // Appointment in Org A at 15:00–15:30 overlaps 14:00 + 90min service fallback, not 14:00 + 30min default
        $this->createAppointment($orgA, $day->setTime(15, 0), $day->setTime(15, 30), [
            'client_name' => 'Org A 3PM',
        ]);

        // Secret appointment + pending online request in Org B must never appear to Org A
        $this->createAppointment($orgB, $day->setTime(14, 0), $day->setTime(14, 30), [
            'client_name' => 'Secret Org B Client',
        ]);
        OnlineBookingRequest::query()->create([
            'organization_id' => $orgB->id,
            'reference_code' => 'FLX-2612-ORGB',
            'service_name_snapshot' => 'Secret Service',
            'service_price_minor' => 50000,
            'duration_minutes' => 30,
            'client_name' => 'Secret Online B',
            'client_phone' => '+63 917 999 0000',
            'requested_start_at' => $day->setTime(14, 0)->utc(),
            'requested_end_at' => $day->setTime(14, 30)->utc(),
            'status' => OnlineBookingRequest::STATUS_PENDING,
        ]);

        // Default 30m fallback (14:00–14:30): no overlap in Org A, Org B hidden
        $this->actingAs($ownerA)
            ->getJson('/workspace/appointments/check-overlap?'.http_build_query([
                'scheduled_start_at' => $day->setTime(14, 0)->format('Y-m-d\TH:i'),
            ]))
            ->assertOk()
            ->assertJsonPath('hasOverlap', false)
            ->assertJsonPath('totalCount', 0);

        // Service 90m fallback (14:00–15:30): overlaps Org A 3PM appointment
        $resp = $this->actingAs($ownerA)
            ->getJson('/workspace/appointments/check-overlap?'.http_build_query([
                'scheduled_start_at' => $day->setTime(14, 0)->format('Y-m-d\TH:i'),
                'service_catalog_item_id' => $serviceA->id,
            ]))
            ->assertOk()
            ->assertJsonPath('hasOverlap', true)
            ->assertJsonPath('totalCount', 1)
            ->assertJsonPath('conflicts.0.clientName', 'Org A 3PM');

        $this->assertStringNotContainsString('Secret Org B', $resp->getContent() ?: '');
        $this->assertStringNotContainsString('Secret Online B', $resp->getContent() ?: '');

        // Manual appointment creation still succeeds as an override even when overlapping
        $this->actingAs($ownerA)
            ->post('/workspace/appointments', [
                'client_name' => 'Urgent Walk-In Override',
                'title' => 'Emergency Visit',
                'scheduled_start_at' => $day->setTime(15, 0)->format('Y-m-d\TH:i'),
                'scheduled_end_at' => $day->setTime(15, 30)->format('Y-m-d\TH:i'),
                'booking_type' => Appointment::BOOKING_WALK_IN,
            ])
            ->assertRedirect();

        $this->assertSame(
            2,
            Appointment::withoutGlobalScopes()
                ->where('organization_id', $orgA->id)
                ->count(),
        );
    }
}
