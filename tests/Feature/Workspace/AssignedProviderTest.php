<?php

namespace Tests\Feature\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class AssignedProviderTest extends TestCase
{
    use RefreshDatabase;

    public function test_can_create_and_update_appointment_with_org_member_provider_and_reject_outside_user(): void
    {
        $orgA = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $orgB = Organization::factory()->create(['timezone' => 'Asia/Manila']);

        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create(['name' => 'Dr. Ana']);
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create(['name' => 'Nurse Ben']);
        $outsider = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create(['name' => 'Outsider']);

        app(OrganizationContext::class)->set($orgA->id);
        $client = Client::factory()->create(['display_name' => 'Juan Dela Cruz']);

        $this->actingAs($ownerA)
            ->post(route('workspace.appointments.store'), [
                'client_id' => $client->id,
                'assigned_user_id' => $staffA->id,
                'title' => 'Consultation',
                'scheduled_start_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
            ])
            ->assertRedirect();

        app(OrganizationContext::class)->set($orgA->id);
        $appointment = Appointment::query()->firstOrFail();
        $this->assertSame($staffA->id, $appointment->assigned_user_id);

        // Reject outside org user on create (422)
        $this->actingAs($ownerA)
            ->postJson(route('workspace.appointments.store'), [
                'client_id' => $client->id,
                'assigned_user_id' => $outsider->id,
                'title' => 'Blocked Visit',
                'scheduled_start_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['assigned_user_id']);

        // Update appointment to ownerA
        $this->actingAs($ownerA)
            ->patch(route('workspace.appointments.update', $appointment), [
                'client_id' => $client->id,
                'assigned_user_id' => $ownerA->id,
                'title' => 'Consultation Updated',
                'scheduled_start_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
            ])
            ->assertRedirect();

        $this->assertSame($ownerA->id, $appointment->fresh()->assigned_user_id);

        // Reject outside org user on update (422)
        $this->actingAs($ownerA)
            ->patchJson(route('workspace.appointments.update', $appointment), [
                'client_id' => $client->id,
                'assigned_user_id' => $outsider->id,
                'title' => 'Consultation Blocked',
                'scheduled_start_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['assigned_user_id']);
    }

    public function test_can_create_and_update_service_record_with_org_member_provider_and_reject_outside_user(): void
    {
        $orgA = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $orgB = Organization::factory()->create(['timezone' => 'Asia/Manila']);

        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create(['name' => 'Dr. Ana']);
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create(['name' => 'Nurse Ben']);
        $outsider = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create(['name' => 'Outsider']);

        app(OrganizationContext::class)->set($orgA->id);
        $client = Client::factory()->create(['display_name' => 'Maria Santos']);

        $this->actingAs($ownerA)
            ->post(route('workspace.clients.service-records.store', $client), [
                'assigned_user_id' => $staffA->id,
                'title' => 'Oral Prophylaxis',
                'occurred_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
            ])
            ->assertRedirect();

        app(OrganizationContext::class)->set($orgA->id);
        $record = ServiceRecord::query()->firstOrFail();
        $this->assertSame($staffA->id, $record->assigned_user_id);

        // Reject outside org user on create (422)
        $this->actingAs($ownerA)
            ->postJson(route('workspace.clients.service-records.store', $client), [
                'assigned_user_id' => $outsider->id,
                'title' => 'Blocked Service',
                'occurred_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['assigned_user_id']);

        // Update service record to ownerA
        $this->actingAs($ownerA)
            ->patch(route('workspace.clients.service-records.update', [$client, $record]), [
                'assigned_user_id' => $ownerA->id,
                'title' => 'Oral Prophylaxis Revised',
                'occurred_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
            ])
            ->assertRedirect();

        $this->assertSame($ownerA->id, $record->fresh()->assigned_user_id);
    }

    public function test_filters_appointments_and_service_records_by_provider_without_lazy_loading(): void
    {
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create(['name' => 'Dr. Ana']);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create(['name' => 'Nurse Ben']);

        app(OrganizationContext::class)->set($org->id);
        $client = Client::factory()->create(['display_name' => 'Pedro Cruz']);
        $today = now('Asia/Manila')->format('Y-m-d');
        $visitStart = now('Asia/Manila')->setTime(10, 0)->utc();

        Appointment::factory()->create([
            'client_id' => $client->id,
            'assigned_user_id' => $owner->id,
            'title' => 'Owner Appt',
            'scheduled_start_at' => $visitStart,
            'scheduled_end_at' => $visitStart->copy()->addMinutes(30),
        ]);

        Appointment::factory()->create([
            'client_id' => $client->id,
            'assigned_user_id' => null,
            'title' => 'Unassigned Appt',
            'scheduled_start_at' => $visitStart->copy()->addHour(),
            'scheduled_end_at' => $visitStart->copy()->addMinutes(90),
        ]);

        $ownerRecord = ServiceRecord::factory()->create([
            'client_id' => $client->id,
            'recorded_by' => $owner->id,
            'assigned_user_id' => $owner->id,
            'title' => 'Owner Record',
        ]);

        ServiceRecord::factory()->create([
            'client_id' => $client->id,
            'recorded_by' => $staff->id,
            'assigned_user_id' => null,
            'title' => 'Unassigned Record',
        ]);

        // Appointments filter by owner
        $this->actingAs($owner)
            ->get(route('workspace.appointments.index', ['date' => $today, 'provider' => (string) $owner->id]))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('workspace/appointments/index')
                ->has('appointments', 1)
                ->where('appointments.0.title', 'Owner Appt')
                ->where('appointments.0.assignedUserName', 'Dr. Ana'));

        // Appointments filter by unassigned
        $this->actingAs($owner)
            ->get(route('workspace.appointments.index', ['date' => $today, 'provider' => 'unassigned']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('appointments', 1)
                ->where('appointments.0.title', 'Unassigned Appt'));

        // Service records filter by owner
        $this->actingAs($owner)
            ->get(route('workspace.service-records.index', ['provider' => (string) $owner->id]))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('workspace/service-records/index')
                ->has('records.data', 1)
                ->where('records.data.0.title', 'Owner Record')
                ->where('records.data.0.assignedUserName', 'Dr. Ana'));

        // Service records filter by unassigned
        $this->actingAs($owner)
            ->get(route('workspace.service-records.index', ['provider' => 'unassigned']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('records.data', 1)
                ->where('records.data.0.title', 'Unassigned Record'));

        // Client profile and print summary load cleanly without lazy loading errors
        $this->actingAs($owner)
            ->get(route('workspace.clients.show', $client))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('workspace/clients/show')
                ->has('providers', 2));

        $this->actingAs($owner)
            ->get(route('workspace.service-records.print', $ownerRecord))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('workspace/print/visit-summary')
                ->where('serviceRecord.assignedUserName', 'Dr. Ana'));
    }
}
