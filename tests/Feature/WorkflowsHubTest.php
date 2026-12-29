<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\CounterSale;
use App\Models\OnlineBookingRequest;
use App\Models\OnlineBookingSetting;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class WorkflowsHubTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $orgOverrides
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithMembers(array $orgOverrides = []): array
    {
        $name = is_string($orgOverrides['name'] ?? null) ? $orgOverrides['name'] : 'Workflow Clinic';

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

    public function test_owner_and_staff_access_workflows_hub_with_isolated_readiness_flags(): void
    {
        [$orgA, $ownerA, $staffA] = $this->createOrgWithMembers(['name' => 'Org Alpha']);
        [$orgB, $ownerB] = $this->createOrgWithMembers(['name' => 'Org Beta', 'accepts_third_party_payers' => false]);

        app(OrganizationContext::class)->run($orgA->id, function () use ($ownerA): void {
            $client = Client::factory()->create();
            $record = ServiceRecord::factory()->for($client)->create([
                'recorded_by' => $ownerA->id,
                'next_follow_up_at' => now()->addDays(7)->format('Y-m-d'),
            ]);
            Payment::factory()->confirmed()->for($client)->create([
                'service_record_id' => $record->id,
                'amount_minor' => 100000,
            ]);
            ServiceCatalogItem::query()->create([
                'name' => 'Consultation',
                'default_price_minor' => 50000,
                'is_active' => true,
            ]);
        });

        $this->actingAs($ownerA)
            ->get('/workspace/workflows')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/workflows/index')
                ->where('readiness.has_clients', true)
                ->where('readiness.has_appointments', false)
                ->where('readiness.has_service_records', true)
                ->where('readiness.has_payments', true)
                ->where('readiness.has_catalog_items', true)
                ->where('readiness.has_custom_qr_cards', false)
                ->where('readiness.has_follow_ups', true)
                ->where('readiness.accepts_third_party_payers', true)
                ->where('readiness.retail_inventory_active', false)
                ->where('readiness.counter_checkout_active', false)
                ->where('readiness.has_products', false)
                ->where('readiness.has_counter_sales', false)
                ->where('readiness.online_booking_live', false)
                ->where('readiness.has_online_bookings', false)
                ->where('readiness.user_role', 'owner')
            );

        $this->actingAs($staffA)
            ->get('/workspace/workflows')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/workflows/index')
                ->where('readiness.user_role', 'staff')
            );

        // Org B must see clean empty readiness (no leakage from Org A).
        $this->actingAs($ownerB)
            ->get('/workspace/workflows')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/workflows/index')
                ->where('readiness.has_clients', false)
                ->where('readiness.has_service_records', false)
                ->where('readiness.has_payments', false)
                ->where('readiness.has_catalog_items', false)
                ->where('readiness.has_follow_ups', false)
                ->where('readiness.accepts_third_party_payers', false)
                ->where('readiness.retail_inventory_active', false)
                ->where('readiness.counter_checkout_active', false)
                ->where('readiness.has_products', false)
                ->where('readiness.has_counter_sales', false)
                ->where('readiness.online_booking_live', false)
                ->where('readiness.has_online_bookings', false)
            );
    }

    public function test_workflows_hub_exposes_retail_and_checkout_readiness_when_active(): void
    {
        [$retailOrg, $retailOwner] = $this->createOrgWithMembers([
            'name' => 'Retail Clinic',
            'entitled_modules' => ['retail_inventory', 'counter_checkout'],
            'enabled_modules' => ['retail_inventory', 'counter_checkout'],
        ]);
        [, $otherOwner] = $this->createOrgWithMembers([
            'name' => 'Empty Retail Clinic',
            'entitled_modules' => ['retail_inventory', 'counter_checkout'],
            'enabled_modules' => ['retail_inventory', 'counter_checkout'],
        ]);

        app(OrganizationContext::class)->run($retailOrg->id, function () use ($retailOrg, $retailOwner): void {
            OnlineBookingSetting::query()->create([
                'organization_id' => $retailOrg->id,
                'is_enabled' => true,
                'slug' => 'retail-live-ob',
                'booking_mode' => OnlineBookingSetting::MODE_REQUEST,
                'weekly_hours' => OnlineBookingSetting::defaultWeeklyHours(),
            ]);

            OnlineBookingRequest::query()->create([
                'organization_id' => $retailOrg->id,
                'reference_code' => 'FLX-2612-WF01',
                'service_name_snapshot' => 'Consultation',
                'service_price_minor' => 50000,
                'duration_minutes' => 30,
                'client_name' => 'Workflow Client',
                'client_phone' => '+63 917 000 1234',
                'requested_start_at' => now()->addDay(),
                'requested_end_at' => now()->addDay()->addMinutes(30),
                'status' => OnlineBookingRequest::STATUS_PENDING,
            ]);

            Product::query()->create([
                'name' => 'Whitening Toothpaste',
                'selling_price_centavos' => 25000,
                'cost_price_centavos' => 12000,
                'track_inventory' => true,
                'stock_on_hand' => 10,
                'low_stock_threshold' => 3,
                'is_active' => true,
            ]);

            CounterSale::query()->create([
                'user_id' => $retailOwner->id,
                'slip_number' => 'SLIP-20261227-0001',
                'status' => CounterSale::STATUS_COMPLETED,
                'retail_gross_centavos' => 25000,
                'retail_net_centavos' => 25000,
                'grand_total_centavos' => 25000,
                'total_paid_centavos' => 25000,
                'completed_at' => now(),
            ]);
        });

        $this->actingAs($retailOwner)
            ->get('/workspace/workflows')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/workflows/index')
                ->where('readiness.retail_inventory_active', true)
                ->where('readiness.counter_checkout_active', true)
                ->where('readiness.has_products', true)
                ->where('readiness.has_counter_sales', true)
                ->where('readiness.online_booking_live', true)
                ->where('readiness.has_online_bookings', true)
            );

        $this->actingAs($otherOwner)
            ->get('/workspace/workflows')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/workflows/index')
                ->where('readiness.retail_inventory_active', true)
                ->where('readiness.counter_checkout_active', true)
                ->where('readiness.has_products', false)
                ->where('readiness.has_counter_sales', false)
                ->where('readiness.online_booking_live', false)
                ->where('readiness.has_online_bookings', false)
            );
    }

    public function test_workflows_hub_redirects_guests_unboarded_and_expired_orgs(): void
    {
        $this->get('/workspace/workflows')->assertRedirect('/login');

        [, $unboardedOwner] = $this->createOrgWithMembers([
            'onboarding_completed_at' => null,
            'plan_tier' => Organization::PLAN_FREE_TRIAL,
            'subscription_status' => Organization::SUBSCRIPTION_PENDING_TRIAL,
        ]);

        $this->actingAs($unboardedOwner)
            ->get('/workspace/workflows')
            ->assertRedirect('/setup');

        [, $expiredOwner] = $this->createOrgWithMembers([
            'plan_tier' => Organization::PLAN_FREE_TRIAL,
            'subscription_status' => Organization::SUBSCRIPTION_EXPIRED,
            'trial_ends_at' => now()->subDay(),
        ]);

        $this->actingAs($expiredOwner)
            ->get('/workspace/workflows')
            ->assertRedirect('/subscription-expired');
    }

    public function test_preview_client_returns_in_memory_vertical_adapted_payload_without_db_writes(): void
    {
        [$dentalOrg, $owner, $staff] = $this->createOrgWithMembers([
            'name' => 'Smile Dental',
            'metadata' => ['preset' => ['key' => 'dental']],
        ]);
        [$salonOrg, $salonOwner] = $this->createOrgWithMembers([
            'name' => 'Glow Salon',
            'metadata' => ['preset' => ['key' => 'salon']],
        ]);

        $clientsBefore = Client::query()->withoutGlobalScopes()->count();
        $recordsBefore = ServiceRecord::query()->withoutGlobalScopes()->count();
        $paymentsBefore = Payment::query()->withoutGlobalScopes()->count();

        $this->actingAs($owner)
            ->get('/workspace/workflows/preview/client')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/clients/show')
                ->where('is_tour_preview', true)
                ->where('client.displayName', 'Maria Santos')
                ->where('client.hasSignedIntake', true)
                ->where('balanceSummary.totalBilledMinor', 150000)
                ->where('balanceSummary.totalConfirmedPaidMinor', 100000)
                ->where('balanceSummary.totalPendingMinor', 0)
                ->where('balanceSummary.balanceDueMinor', 50000)
                ->where('serviceRecords.0.title', 'Oral Prophylaxis & Consultation')
                ->where('serviceRecords.0.summarySentCount', 0)
                ->has('payments', 1)
                ->has('intakeSubmissions', 1)
            );

        $this->actingAs($staff)
            ->get('/workspace/workflows/preview/client')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/clients/show')
                ->where('is_tour_preview', true)
                ->where('client.displayName', 'Maria Santos')
            );

        $this->actingAs($salonOwner)
            ->get('/workspace/workflows/preview/client')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/clients/show')
                ->where('is_tour_preview', true)
                ->where('serviceRecords.0.title', 'Haircut & Treatment')
            );

        $this->assertSame($clientsBefore, Client::query()->withoutGlobalScopes()->count());
        $this->assertSame($recordsBefore, ServiceRecord::query()->withoutGlobalScopes()->count());
        $this->assertSame($paymentsBefore, Payment::query()->withoutGlobalScopes()->count());
    }

    public function test_preview_client_redirects_guests_unboarded_and_expired_orgs(): void
    {
        $this->get('/workspace/workflows/preview/client')->assertRedirect('/login');

        [, $unboardedOwner] = $this->createOrgWithMembers([
            'onboarding_completed_at' => null,
            'plan_tier' => Organization::PLAN_FREE_TRIAL,
            'subscription_status' => Organization::SUBSCRIPTION_PENDING_TRIAL,
        ]);

        $this->actingAs($unboardedOwner)
            ->get('/workspace/workflows/preview/client')
            ->assertRedirect('/setup');

        [, $expiredOwner] = $this->createOrgWithMembers([
            'plan_tier' => Organization::PLAN_FREE_TRIAL,
            'subscription_status' => Organization::SUBSCRIPTION_EXPIRED,
            'trial_ends_at' => now()->subDay(),
        ]);

        $this->actingAs($expiredOwner)
            ->get('/workspace/workflows/preview/client')
            ->assertRedirect('/subscription-expired');
    }
}
