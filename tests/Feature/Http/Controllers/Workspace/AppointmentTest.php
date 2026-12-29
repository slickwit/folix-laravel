<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Enums\WorkspacePermission;
use App\Models\Activity;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\OnlineBookingSetting;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AppointmentTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_and_staff_can_create_walk_in_and_catalog_duration_appointments_with_audit_logs(): void
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $client = $context->run($org->id, fn (): Client => Client::factory()->create([
            'display_name' => 'Maria Santos',
            'phone' => '+63 917 555 0101',
        ]));

        $catalogWithDuration = $context->run($org->id, fn (): ServiceCatalogItem => ServiceCatalogItem::factory()->create([
            'name' => 'Oral Prophylaxis',
            'default_price_minor' => 150000,
            'default_duration_minutes' => 45,
            'is_active' => true,
        ]));

        $catalogWithoutDuration = $context->run($org->id, fn (): ServiceCatalogItem => ServiceCatalogItem::factory()->create([
            'name' => 'Quick Check',
            'default_price_minor' => 50000,
            'default_duration_minutes' => null,
            'is_active' => true,
        ]));

        // 1. Owner creates scheduled appointment with catalog item -> auto-calculates +45 min end time
        $this->actingAs($owner)
            ->post(route('workspace.appointments.store'), [
                'client_id' => $client->id,
                'service_catalog_item_id' => $catalogWithDuration->id,
                'title' => '',
                'scheduled_start_at' => '2026-12-24T09:00',
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'notes' => 'Morning slot',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $scheduled = $context->run(
            $org->id,
            fn (): Appointment => Appointment::query()->where('client_id', $client->id)->sole(),
        );
        $this->assertSame('Oral Prophylaxis', $scheduled->title);
        $this->assertSame('Maria Santos', $scheduled->client_name);
        $this->assertSame(Appointment::STATUS_SCHEDULED, $scheduled->status);
        $this->assertSame(
            '2026-12-24 09:45:00',
            $scheduled->scheduled_end_at->setTimezone('Asia/Manila')->format('Y-m-d H:i:s'),
        );

        // 2. Staff creates walk-in without client_id and catalog without duration -> fallback 30 min
        $this->actingAs($staff)
            ->post(route('workspace.appointments.store'), [
                'client_id' => null,
                'service_catalog_item_id' => $catalogWithoutDuration->id,
                'client_name' => 'Walk-In Juan',
                'client_phone' => '0918-111-2222',
                'title' => 'Walk-In Quick Check',
                'scheduled_start_at' => '2026-12-24T10:00',
                'booking_type' => Appointment::BOOKING_WALK_IN,
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $walkIn = $context->run(
            $org->id,
            fn (): Appointment => Appointment::query()->where('booking_type', Appointment::BOOKING_WALK_IN)->sole(),
        );
        $this->assertNull($walkIn->client_id);
        $this->assertSame('Walk-In Juan', $walkIn->client_name);
        $this->assertSame(
            '2026-12-24 10:30:00',
            $walkIn->scheduled_end_at->setTimezone('Asia/Manila')->format('Y-m-d H:i:s'),
        );

        // 3. Staff reschedules the scheduled appointment
        $this->actingAs($staff)
            ->patch(route('workspace.appointments.update', $scheduled), [
                'client_id' => $client->id,
                'service_catalog_item_id' => $catalogWithDuration->id,
                'title' => 'Oral Prophylaxis (Rescheduled)',
                'scheduled_start_at' => '2026-12-24T11:00',
                'scheduled_end_at' => '2026-12-24T12:00',
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'notes' => 'Moved to 11 AM',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $scheduled->refresh();
        $this->assertSame('Oral Prophylaxis (Rescheduled)', $scheduled->title);
        $this->assertSame(
            '2026-12-24 12:00:00',
            $scheduled->scheduled_end_at->setTimezone('Asia/Manila')->format('Y-m-d H:i:s'),
        );

        $events = $context->run(
            $org->id,
            fn (): array => Activity::query()
                ->where('log_name', 'services')
                ->pluck('event')
                ->all(),
        );

        $this->assertContains('appointment_created', $events);
        $this->assertContains('appointment_updated', $events);
    }

    public function test_day_and_week_views_respect_organization_timezone_and_sidebar_counts(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-24 01:30:00', 'Asia/Manila'));

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        // 2026-12-24 01:00 Asia/Manila is 2026-12-23 17:00 UTC -> belongs to Dec 24 in Manila!
        $context->run($org->id, function (): void {
            Appointment::factory()->create([
                'client_name' => 'Early Manila Patient',
                'title' => 'Midnight-Crossed Visit',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-24 01:00:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-24 01:30:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_SCHEDULED,
            ]);

            // Completed today should NOT count in todayAppointments active badge
            Appointment::factory()->create([
                'client_name' => 'Done Today',
                'title' => 'Completed Visit',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-24 00:30:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-24 01:00:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_COMPLETED,
            ]);

            // Next day in the same week
            Appointment::factory()->create([
                'client_name' => 'Tomorrow Patient',
                'title' => 'Dec 26 Visit',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-26 14:00:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-26 14:30:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
        });

        // Day view for 2026-12-24 shows both Manila Dec 24 appointments, not Dec 26
        $this->actingAs($owner)
            ->get(route('workspace.appointments.index', ['view' => 'day', 'date' => '2026-12-24']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->component('workspace/appointments/index')
                ->where('workspaceOrganization.sidebarCounts.todayAppointments', 1)
                ->has('appointments', 2)
                ->where('appointments.0.clientName', 'Done Today')
                ->where('appointments.1.clientName', 'Early Manila Patient'),
            );

        // Week view for 2026-12-24 includes Dec 26 as well
        $this->actingAs($owner)
            ->get(route('workspace.appointments.index', ['view' => 'week', 'date' => '2026-12-24']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->component('workspace/appointments/index')
                ->has('appointments', 3),
            );
    }

    public function test_row_transitions_and_service_record_handoff_link_and_complete_appointment(): void
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $client = $context->run($org->id, fn (): Client => Client::factory()->create());
        $catalogItem = $context->run($org->id, fn (): ServiceCatalogItem => ServiceCatalogItem::factory()->create([
            'name' => 'Composite Restoration',
            'default_price_minor' => 220000,
            'default_duration_minutes' => 45,
        ]));

        $appointment = $context->run($org->id, fn (): Appointment => Appointment::factory()->create([
            'client_id' => $client->id,
            'service_catalog_item_id' => $catalogItem->id,
            'client_name' => $client->display_name,
            'title' => 'Composite Restoration',
            'status' => Appointment::STATUS_SCHEDULED,
        ]));

        // Check in -> flashes Undo toast action, Undo reverts back to scheduled -> Check in again -> Start
        $this->actingAs($owner)
            ->post(route('workspace.appointments.transition', $appointment), [
                'status' => Appointment::STATUS_CHECKED_IN,
            ])
            ->assertRedirect()
            ->assertInertiaFlash('toast.action.url', route('workspace.appointments.undo-check-in', $appointment));
        $this->assertSame(Appointment::STATUS_CHECKED_IN, $appointment->fresh()->status);

        $this->actingAs($owner)
            ->post(route('workspace.appointments.undo-check-in', $appointment))
            ->assertRedirect();
        $this->assertSame(Appointment::STATUS_SCHEDULED, $appointment->fresh()->status);

        $this->actingAs($owner)
            ->post(route('workspace.appointments.transition', $appointment), [
                'status' => Appointment::STATUS_CHECKED_IN,
            ])
            ->assertRedirect();
        $this->assertSame(Appointment::STATUS_CHECKED_IN, $appointment->fresh()->status);

        $this->actingAs($owner)
            ->post(route('workspace.appointments.transition', $appointment), [
                'status' => Appointment::STATUS_IN_PROGRESS,
            ])
            ->assertRedirect();
        $this->assertSame(Appointment::STATUS_IN_PROGRESS, $appointment->fresh()->status);

        // Client show pre-fills from ?appointment_id=
        $this->actingAs($owner)
            ->get(route('workspace.clients.show', ['client' => $client, 'appointment_id' => $appointment->id]))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->component('workspace/clients/show')
                ->where('prefillAppointment.id', $appointment->id)
                ->where('prefillAppointment.serviceCatalogItemId', $catalogItem->id)
                ->where('prefillAppointment.title', 'Composite Restoration'),
            );

        // Saving ServiceRecord with appointment_id links service_record_id and marks appointment completed
        $this->actingAs($owner)
            ->post(route('workspace.clients.service-records.store', $client), [
                'appointment_id' => $appointment->id,
                'service_catalog_item_id' => $catalogItem->id,
                'title' => 'Composite Restoration',
                'occurred_at' => '2026-12-24T10:30',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $record = $context->run(
            $org->id,
            fn (): ServiceRecord => ServiceRecord::query()->where('client_id', $client->id)->sole(),
        );

        $appointment->refresh();
        $this->assertSame($record->id, $appointment->service_record_id);
        $this->assertSame(Appointment::STATUS_COMPLETED, $appointment->status);

        // Another appointment can be cancelled and logged as appointment_cancelled
        $toCancel = $context->run($org->id, fn (): Appointment => Appointment::factory()->create([
            'client_id' => $client->id,
            'status' => Appointment::STATUS_SCHEDULED,
        ]));

        $this->actingAs($owner)
            ->post(route('workspace.appointments.transition', $toCancel), [
                'status' => Appointment::STATUS_CANCELLED,
            ])
            ->assertRedirect();

        $this->assertSame(Appointment::STATUS_CANCELLED, $toCancel->fresh()->status);
        $this->assertTrue(
            $context->run(
                $org->id,
                fn (): bool => Activity::query()
                    ->where('subject_id', $toCancel->id)
                    ->where('event', 'appointment_cancelled')
                    ->exists(),
            ),
        );
    }

    public function test_enforces_appointments_permission_and_strict_cross_organization_isolation(): void
    {
        $context = app(OrganizationContext::class);
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();

        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create();
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();

        $clientA = $context->run($orgA->id, fn (): Client => Client::factory()->create());
        $clientB = $context->run($orgB->id, fn (): Client => Client::factory()->create());
        $catalogB = $context->run($orgB->id, fn (): ServiceCatalogItem => ServiceCatalogItem::factory()->create());
        $appointmentB = $context->run($orgB->id, fn (): Appointment => Appointment::factory()->create([
            'client_id' => $clientB->id,
            'client_name' => 'Org B Client',
        ]));

        // Cross-org client_id and service_catalog_item_id rejected on store
        $this->actingAs($ownerA)
            ->post(route('workspace.appointments.store'), [
                'client_id' => $clientB->id,
                'service_catalog_item_id' => $catalogB->id,
                'title' => 'Cross-Org Attempt',
                'scheduled_start_at' => '2026-12-24T09:00',
                'booking_type' => Appointment::BOOKING_SCHEDULED,
            ])
            ->assertSessionHasErrors(['client_id', 'service_catalog_item_id']);

        // Cross-org appointment_id rejected on ServiceRecord store
        $this->actingAs($ownerA)
            ->post(route('workspace.clients.service-records.store', $clientA), [
                'appointment_id' => $appointmentB->id,
                'title' => 'Cross-Org Handoff',
                'occurred_at' => '2026-12-24T10:00',
            ])
            ->assertSessionHasErrors(['appointment_id']);

        // Cross-org update / transition returns 404
        $this->actingAs($ownerA)
            ->patch(route('workspace.appointments.update', $appointmentB), [
                'title' => 'Hacked',
                'scheduled_start_at' => '2026-12-24T09:00',
                'booking_type' => Appointment::BOOKING_SCHEDULED,
            ])
            ->assertNotFound();

        $this->actingAs($ownerA)
            ->post(route('workspace.appointments.transition', $appointmentB), [
                'status' => Appointment::STATUS_CANCELLED,
            ])
            ->assertNotFound();

        // Revoking appointments.manage from staff role returns 403
        $context->run($orgA->id, function (): void {
            Role::findByName(OrganizationRole::Staff->value, 'web')
                ->revokePermissionTo(WorkspacePermission::AppointmentsManage->value);
        });

        $this->actingAs($staffA)
            ->get(route('workspace.appointments.index'))
            ->assertForbidden();
    }

    public function test_unlinked_appointment_can_be_linked_to_existing_or_new_client_with_org_isolation(): void
    {
        $context = app(OrganizationContext::class);
        $orgA = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $orgB = Organization::factory()->create(['timezone' => 'Asia/Manila']);

        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();
        $existingClientA = $context->run($orgA->id, fn (): Client => Client::factory()->create([
            'display_name' => 'Elena Navarro',
            'phone' => '+63 917 222 3333',
        ]));
        $clientB = $context->run($orgB->id, fn (): Client => Client::factory()->create());

        $walkInOne = $context->run($orgA->id, fn (): Appointment => Appointment::factory()->walkIn()->create([
            'client_id' => null,
            'client_name' => 'Walk-In Elena',
            'client_phone' => null,
            'title' => 'Consultation',
            'scheduled_start_at' => CarbonImmutable::parse('2026-12-24 09:00:00', 'Asia/Manila')->utc(),
            'scheduled_end_at' => CarbonImmutable::parse('2026-12-24 09:30:00', 'Asia/Manila')->utc(),
            'status' => Appointment::STATUS_CHECKED_IN,
        ]));

        $walkInTwo = $context->run($orgA->id, fn (): Appointment => Appointment::factory()->walkIn()->create([
            'client_id' => null,
            'client_name' => 'Marco Dizon',
            'client_phone' => '+63 917 884 1200',
            'title' => 'Dental X-ray',
            'scheduled_start_at' => CarbonImmutable::parse('2026-12-24 10:00:00', 'Asia/Manila')->utc(),
            'scheduled_end_at' => CarbonImmutable::parse('2026-12-24 10:30:00', 'Asia/Manila')->utc(),
            'status' => Appointment::STATUS_SCHEDULED,
        ]));

        $appointmentB = $context->run($orgB->id, fn (): Appointment => Appointment::factory()->walkIn()->create([
            'client_id' => null,
        ]));

        // 1. Cross-org client_id rejected & cross-org appointment returns 404
        $this->actingAs($staffA)
            ->post(route('workspace.appointments.link-client', $walkInOne), [
                'mode' => 'existing',
                'client_id' => $clientB->id,
            ])
            ->assertSessionHasErrors(['client_id']);

        $this->actingAs($staffA)
            ->post(route('workspace.appointments.link-client', $appointmentB), [
                'mode' => 'create',
                'display_name' => 'Blocked',
            ])
            ->assertNotFound();

        // 2. Link walkInOne to existingClientA
        $this->actingAs($staffA)
            ->post(route('workspace.appointments.link-client', $walkInOne), [
                'mode' => 'existing',
                'client_id' => $existingClientA->id,
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $walkInOne->refresh();
        $this->assertSame($existingClientA->id, $walkInOne->client_id);
        $this->assertSame('Elena Navarro', $walkInOne->client_name);
        $this->assertSame('+63 917 222 3333', $walkInOne->client_phone);

        // Already-linked appointment cannot be linked again
        $this->actingAs($staffA)
            ->post(route('workspace.appointments.link-client', $walkInOne), [
                'mode' => 'existing',
                'client_id' => $existingClientA->id,
            ])
            ->assertSessionHasErrors(['appointment']);

        // 3. Create & link new client from walkInTwo
        $this->actingAs($staffA)
            ->post(route('workspace.appointments.link-client', $walkInTwo), [
                'mode' => 'create',
                'display_name' => 'Marco Dizon',
                'phone' => '+63 917 884 1200',
                'email' => 'marco@example.com',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $walkInTwo->refresh();
        $this->assertNotNull($walkInTwo->client_id);
        $createdClient = $context->run(
            $orgA->id,
            fn (): Client => Client::query()->findOrFail($walkInTwo->client_id),
        );
        $this->assertSame('Marco Dizon', $createdClient->display_name);
        $this->assertSame('marco@example.com', $createdClient->email);

        // Both appointments now have canLogService = true on appointments.index
        $this->actingAs($staffA)
            ->get(route('workspace.appointments.index', ['view' => 'day', 'date' => '2026-12-24']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->has('appointments', 2)
                ->where('appointments.0.canLogService', true)
                ->where('appointments.1.canLogService', true),
            );

        // Verify Activity logs
        $serviceEvents = $context->run(
            $orgA->id,
            fn (): array => Activity::query()
                ->where('log_name', 'services')
                ->pluck('event')
                ->all(),
        );
        $this->assertContains('appointment_client_linked', $serviceEvents);

        $clientCreatedLogged = $context->run(
            $orgA->id,
            fn (): bool => Activity::query()
                ->where('log_name', 'clients')
                ->where('subject_id', $createdClient->id)
                ->where('event', 'created')
                ->exists(),
        );
        $this->assertTrue($clientCreatedLogged);
    }

    public function test_reconciliation_flags_respect_timezone_and_missed_grace_minutes_default_and_override(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-29 14:00:00', 'Asia/Manila'));

        $context = app(OrganizationContext::class);
        $orgDefault = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $ownerDefault = User::factory()->memberOf($orgDefault, OrganizationRole::Owner->value)->create();

        // No OnlineBookingSetting row -> defaults to 30 min grace
        $context->run($orgDefault->id, function (): void {
            // Ended 35 min ago today -> isPastDue=true, isPastDate=false, isOlderRecord=false
            Appointment::factory()->create([
                'client_name' => 'Earlier Today Due',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-29 12:55:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-29 13:25:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_SCHEDULED,
            ]);

            // Ended 20 min ago today -> NOT past due under default 30 min grace
            Appointment::factory()->create([
                'client_name' => 'Earlier Today Grace',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-29 13:10:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-29 13:40:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_SCHEDULED,
            ]);

            // Checked in, in progress, completed, cancelled, no_show earlier -> NEVER isPastDue
            foreach ([
                Appointment::STATUS_CHECKED_IN,
                Appointment::STATUS_IN_PROGRESS,
                Appointment::STATUS_COMPLETED,
                Appointment::STATUS_CANCELLED,
                Appointment::STATUS_NO_SHOW,
            ] as $status) {
                Appointment::factory()->create([
                    'client_name' => "Status {$status}",
                    'scheduled_start_at' => CarbonImmutable::parse('2026-12-28 09:00:00', 'Asia/Manila')->utc(),
                    'scheduled_end_at' => CarbonImmutable::parse('2026-12-28 09:30:00', 'Asia/Manila')->utc(),
                    'status' => $status,
                ]);
            }

            // Yesterday scheduled -> isPastDue=true, isPastDate=true, isOlderRecord=false
            Appointment::factory()->create([
                'client_name' => 'Yesterday Open',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-28 10:00:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-28 10:30:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_SCHEDULED,
            ]);

            // 31 days ago scheduled -> isPastDue=true, isPastDate=true, isOlderRecord=true
            Appointment::factory()->create([
                'client_name' => 'Older Open',
                'scheduled_start_at' => CarbonImmutable::parse('2026-11-28 10:00:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-11-28 10:30:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
        });

        $this->actingAs($ownerDefault)
            ->get(route('workspace.appointments.index', ['view' => 'all_time']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->where('reconciliation.missedGraceMinutes', 30)
                ->where('reconciliation.pastDueCount', 3)
                ->has('appointments', 9)
                ->where('appointments', function ($rows): bool {
                    $byName = collect($rows)->keyBy('clientName');

                    return $byName['Earlier Today Due']['isPastDue'] === true
                        && $byName['Earlier Today Due']['isPastDate'] === false
                        && $byName['Earlier Today Due']['isOlderRecord'] === false
                        && $byName['Earlier Today Grace']['isPastDue'] === false
                        && $byName['Earlier Today Grace']['isPastDate'] === false
                        && $byName['Yesterday Open']['isPastDue'] === true
                        && $byName['Yesterday Open']['isPastDate'] === true
                        && $byName['Yesterday Open']['isOlderRecord'] === false
                        && $byName['Older Open']['isPastDue'] === true
                        && $byName['Older Open']['isPastDate'] === true
                        && $byName['Older Open']['isOlderRecord'] === true
                        && $byName['Status checked_in']['isPastDue'] === false
                        && $byName['Status in_progress']['isPastDue'] === false
                        && $byName['Status completed']['isPastDue'] === false
                        && $byName['Status cancelled']['isPastDue'] === false
                        && $byName['Status no_show']['isPastDue'] === false;
                }),
            );

        // Org with custom missed_grace_minutes = 45 treats 35-min-ended slot as NOT past due
        $orgCustom = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $ownerCustom = User::factory()->memberOf($orgCustom, OrganizationRole::Owner->value)->create();
        OnlineBookingSetting::query()->create([
            'organization_id' => $orgCustom->id,
            'is_enabled' => true,
            'slug' => 'grace-custom-org',
            'booking_mode' => OnlineBookingSetting::MODE_REQUEST,
            'weekly_hours' => OnlineBookingSetting::defaultWeeklyHours(),
            'missed_grace_minutes' => 45,
        ]);

        $context->run($orgCustom->id, function (): void {
            Appointment::factory()->create([
                'client_name' => 'Within Custom Grace',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-29 12:55:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-29 13:25:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
        });

        $this->actingAs($ownerCustom)
            ->get(route('workspace.appointments.index', ['view' => 'day', 'date' => '2026-12-29']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->where('reconciliation.missedGraceMinutes', 45)
                ->where('reconciliation.pastDueCount', 0)
                ->where('appointments.0.isPastDue', false),
            );
    }

    public function test_retroactive_reconciliation_transitions_audit_log_and_date_scoped_waiting_queue(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-29 14:00:00', 'Asia/Manila'));

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        $originalStart = CarbonImmutable::parse('2026-12-26 10:00:00', 'Asia/Manila')->utc();
        $originalEnd = CarbonImmutable::parse('2026-12-26 10:30:00', 'Asia/Manila')->utc();

        [$pastComplete, $pastNoShow, $pastCancel, $pastCheckIn] = $context->run($org->id, function () use ($originalStart, $originalEnd): array {
            $todayAppt = Appointment::factory()->create([
                'client_name' => 'Today Live Client',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-29 15:00:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-29 15:30:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_CHECKED_IN,
            ]);
            unset($todayAppt);

            return [
                Appointment::factory()->create([
                    'client_name' => 'Past Complete',
                    'scheduled_start_at' => $originalStart,
                    'scheduled_end_at' => $originalEnd,
                    'status' => Appointment::STATUS_SCHEDULED,
                ]),
                Appointment::factory()->create([
                    'client_name' => 'Past NoShow',
                    'scheduled_start_at' => $originalStart,
                    'scheduled_end_at' => $originalEnd,
                    'status' => Appointment::STATUS_SCHEDULED,
                ]),
                Appointment::factory()->create([
                    'client_name' => 'Past Cancel',
                    'scheduled_start_at' => $originalStart,
                    'scheduled_end_at' => $originalEnd,
                    'status' => Appointment::STATUS_SCHEDULED,
                ]),
                Appointment::factory()->create([
                    'client_name' => 'Past CheckIn',
                    'scheduled_start_at' => $originalStart,
                    'scheduled_end_at' => $originalEnd,
                    'status' => Appointment::STATUS_SCHEDULED,
                ]),
            ];
        });

        // Direct scheduled -> completed on past date preserves scheduled times & logs retroactive audit
        $this->actingAs($owner)
            ->post(route('workspace.appointments.transition', $pastComplete), ['status' => Appointment::STATUS_COMPLETED])
            ->assertRedirect();

        $pastComplete->refresh();
        $this->assertSame(Appointment::STATUS_COMPLETED, $pastComplete->status);
        $this->assertSame($originalStart->toIso8601String(), $pastComplete->scheduled_start_at->utc()->toIso8601String());
        $this->assertSame($originalEnd->toIso8601String(), $pastComplete->scheduled_end_at->utc()->toIso8601String());

        $completeLog = $context->run($org->id, fn (): Activity => Activity::query()
            ->where('subject_id', $pastComplete->id)
            ->where('event', 'appointment_status_changed')
            ->latest('id')
            ->firstOrFail());
        $this->assertTrue((bool) data_get($completeLog->properties, 'retroactive'));
        $this->assertNotEmpty(data_get($completeLog->properties, 'reconciled_retroactively_at'));
        $this->assertSame('2026-12-26', data_get($completeLog->properties, 'scheduled_date_local'));
        $this->assertSame($owner->id, data_get($completeLog->properties, 'reconciled_by_user_id'));

        // Direct retroactive no_show and cancelled
        $this->actingAs($owner)
            ->post(route('workspace.appointments.transition', $pastNoShow), ['status' => Appointment::STATUS_NO_SHOW])
            ->assertRedirect();
        $this->assertSame(Appointment::STATUS_NO_SHOW, $pastNoShow->fresh()?->status);

        $this->actingAs($owner)
            ->post(route('workspace.appointments.transition', $pastCancel), ['status' => Appointment::STATUS_CANCELLED])
            ->assertRedirect();
        $this->assertSame(Appointment::STATUS_CANCELLED, $pastCancel->fresh()?->status);

        // Retroactively checking in a past-date appointment must NOT inflate todayAppointments (still 1)
        $this->actingAs($owner)
            ->post(route('workspace.appointments.transition', $pastCheckIn), ['status' => Appointment::STATUS_CHECKED_IN])
            ->assertRedirect();
        $this->assertSame(Appointment::STATUS_CHECKED_IN, $pastCheckIn->fresh()?->status);

        $this->actingAs($owner)
            ->get(route('workspace.appointments.index', ['view' => 'day', 'date' => '2026-12-29']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->where('workspaceOrganization.sidebarCounts.todayAppointments', 1),
            );
    }

    public function test_past_due_filter_full_period_counts_and_org_isolation(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-12-29 14:00:00', 'Asia/Manila'));

        $context = app(OrganizationContext::class);
        $orgA = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create();
        $orgB = Organization::factory()->create(['timezone' => 'Asia/Manila']);

        $context->run($orgA->id, function (): void {
            // Dec 27 (past date): 2 open scheduled + 1 completed + 1 cancelled = 4 total, 2 open
            Appointment::factory()->count(2)->create([
                'client_name' => 'Dec27 Open',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-27 09:00:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-27 09:30:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
            Appointment::factory()->create([
                'client_name' => 'Dec27 Done',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-27 10:00:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-27 10:30:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_COMPLETED,
            ]);
            Appointment::factory()->create([
                'client_name' => 'Dec27 Cancelled',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-27 11:00:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-27 11:30:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_CANCELLED,
            ]);

            // Dec 29 future -> NOT past due
            Appointment::factory()->create([
                'client_name' => 'Future Today',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-29 17:00:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-29 17:30:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
        });

        // Org B past due must stay completely isolated from Org A
        $context->run($orgB->id, function (): void {
            Appointment::factory()->create([
                'client_name' => 'Secret Org B Past Due',
                'scheduled_start_at' => CarbonImmutable::parse('2026-12-27 09:00:00', 'Asia/Manila')->utc(),
                'scheduled_end_at' => CarbonImmutable::parse('2026-12-27 09:30:00', 'Asia/Manila')->utc(),
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
        });

        // status=past_due returns only Org A's 2 past-due open scheduled rows
        $this->actingAs($ownerA)
            ->get(route('workspace.appointments.index', ['status' => 'past_due']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->where('filters.view', 'all_time')
                ->where('reconciliation.pastDueCount', 2)
                ->has('appointments', 2),
            );

        // Selecting Dec 27 with status=completed filter still reports full-day selectedDateOpenCount=2 & selectedDateTotalCount=4
        $this->actingAs($ownerA)
            ->get(route('workspace.appointments.index', ['view' => 'day', 'date' => '2026-12-27', 'status' => 'completed']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $page
                ->where('reconciliation.isPastPeriod', true)
                ->where('reconciliation.pastPeriodKind', 'day')
                ->where('reconciliation.selectedDateOpenCount', 2)
                ->where('reconciliation.selectedDateTotalCount', 4)
                ->has('appointments', 1)
                ->where('appointments.0.clientName', 'Dec27 Done'),
            );
    }
}
