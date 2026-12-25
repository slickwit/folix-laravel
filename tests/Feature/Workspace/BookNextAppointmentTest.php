<?php

namespace Tests\Feature\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class BookNextAppointmentTest extends TestCase
{
    use RefreshDatabase;

    public function test_logging_service_record_with_follow_up_date_flashes_next_appointment_prompt(): void
    {
        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        [$client, $service] = app(OrganizationContext::class)->run($org->id, function (): array {
            return [
                Client::factory()->create(['display_name' => 'Maria Santos']),
                ServiceCatalogItem::query()->create([
                    'name' => 'Oral Prophylaxis',
                    'default_price_minor' => 120000,
                    'default_duration_minutes' => 45,
                    'is_active' => true,
                ]),
            ];
        });

        $followUpDate = now('Asia/Manila')->addDays(30)->format('Y-m-d');

        $responseWithFollowUp = $this->actingAs($owner)
            ->post(route('workspace.clients.service-records.store', $client), [
                'service_catalog_item_id' => $service->id,
                'assigned_user_id' => $owner->id,
                'title' => 'Oral Prophylaxis',
                'occurred_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
                'billed_amount' => '1200.00',
                'next_follow_up_at' => $followUpDate,
            ]);

        $responseWithFollowUp->assertRedirect(route('workspace.clients.show', $client));
        $flash = session('inertia.flash_data');
        $this->assertIsArray($flash);
        $this->assertSame($client->id, data_get($flash, 'next_appointment_prompt.client_id'));
        $this->assertSame('Maria Santos', data_get($flash, 'next_appointment_prompt.client_name'));
        $this->assertSame($service->id, data_get($flash, 'next_appointment_prompt.service_catalog_item_id'));
        $this->assertSame((string) $owner->id, data_get($flash, 'next_appointment_prompt.assigned_user_id'));
        $this->assertSame($followUpDate, data_get($flash, 'next_appointment_prompt.suggested_date'));
        $this->assertSame('Book Appointment', data_get($flash, 'toast.action.label'));

        // Clear flash data from the previous request, then log a visit without follow-up date.
        session()->forget('inertia.flash_data');

        $responseWithout = $this->actingAs($owner)
            ->post(route('workspace.clients.service-records.store', $client), [
                'title' => 'Quick Check',
                'occurred_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
            ]);

        $responseWithout->assertRedirect(route('workspace.clients.show', $client));
        $this->assertNull(data_get(session('inertia.flash_data'), 'next_appointment_prompt'));
    }

    public function test_appointments_prefill_resolves_valid_org_scoped_ids_and_ignores_cross_tenant_ids(): void
    {
        $orgA = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $orgB = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);

        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create();
        $ownerB = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create();

        [$clientA, $serviceA] = app(OrganizationContext::class)->run($orgA->id, function (): array {
            return [
                Client::factory()->create(['display_name' => 'Elena Cruz', 'phone' => '+63 917 111 2222']),
                ServiceCatalogItem::query()->create([
                    'name' => 'Dental Cleaning',
                    'default_price_minor' => 120000,
                    'default_duration_minutes' => 45,
                    'is_active' => true,
                ]),
            ];
        });

        [$clientB, $serviceB] = app(OrganizationContext::class)->run($orgB->id, function (): array {
            return [
                Client::factory()->create(['display_name' => 'Other Org Client']),
                ServiceCatalogItem::query()->create([
                    'name' => 'Other Org Service',
                    'default_price_minor' => 90000,
                    'default_duration_minutes' => 30,
                    'is_active' => true,
                ]),
            ];
        });

        // Valid org-scoped pre-fill.
        $this->actingAs($ownerA)
            ->get(route('workspace.appointments.index', [
                'book' => 1,
                'client_id' => $clientA->id,
                'service_id' => $serviceA->id,
                'assigned_user_id' => $ownerA->id,
                'date' => '2027-01-15',
                'notes' => 'Dental Cleaning',
            ]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/appointments/index')
                ->where('bookingPrefill.clientId', $clientA->id)
                ->where('bookingPrefill.clientName', 'Elena Cruz')
                ->where('bookingPrefill.serviceCatalogItemId', $serviceA->id)
                ->where('bookingPrefill.assignedUserId', (string) $ownerA->id)
                ->where('bookingPrefill.suggestedDate', '2027-01-15')
                ->where('bookingPrefill.title', 'Dental Cleaning')
                ->where('bookingPrefill.notes', 'Follow-up from: Dental Cleaning')
            );

        // Cross-tenant IDs are silently ignored without leaking data or crashing.
        $this->actingAs($ownerA)
            ->get(route('workspace.appointments.index', [
                'book' => 1,
                'client_id' => $clientB->id,
                'service_id' => $serviceB->id,
                'assigned_user_id' => $ownerB->id,
                'date' => '2027-01-15',
            ]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/appointments/index')
                ->where('bookingPrefill.clientId', '')
                ->where('bookingPrefill.clientName', '')
                ->where('bookingPrefill.serviceCatalogItemId', '')
                ->where('bookingPrefill.assignedUserId', '')
                ->where('bookingPrefill.suggestedDate', '2027-01-15')
            );
    }
}
