<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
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
