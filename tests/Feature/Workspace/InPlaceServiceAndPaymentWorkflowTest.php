<?php

namespace Tests\Feature\Workspace;

use App\Enums\OrganizationRole;
use App\Enums\WorkspacePermission;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class InPlaceServiceAndPaymentWorkflowTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $orgOverrides
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithUsers(array $orgOverrides = []): array
    {
        $name = is_string($orgOverrides['name'] ?? null) ? $orgOverrides['name'] : 'Smile Hub';

        $org = Organization::query()->create(array_merge([
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(5)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'accepts_third_party_payers' => false,
            'is_vat_registered' => true,
        ], $orgOverrides));

        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        return [$org, $owner, $staff];
    }

    public function test_quick_action_form_options_is_tenant_scoped_and_authorized(): void
    {
        [$orgA, $ownerA, $staffA] = $this->createOrgWithUsers(['name' => 'Org Alpha', 'is_vat_registered' => true]);
        [$orgB] = $this->createOrgWithUsers(['name' => 'Org Beta', 'is_vat_registered' => false]);

        $context = app(OrganizationContext::class);

        $serviceA = $context->run($orgA->id, static fn (): ServiceCatalogItem => ServiceCatalogItem::factory()->create([
            'name' => 'Alpha Haircut',
            'default_price_minor' => 50000,
            'is_active' => true,
        ]));

        $context->run($orgA->id, static fn (): ServiceCatalogItem => ServiceCatalogItem::factory()->create([
            'name' => 'Inactive Service',
            'is_active' => false,
        ]));

        $context->run($orgB->id, static fn (): ServiceCatalogItem => ServiceCatalogItem::factory()->create([
            'name' => 'Beta Secret Service',
            'is_active' => true,
        ]));

        $this->getJson(route('workspace.quick-actions.form-options'))
            ->assertUnauthorized();

        $this->actingAs($ownerA)
            ->getJson(route('workspace.quick-actions.form-options'))
            ->assertOk()
            ->assertJsonPath('is_vat_registered', true)
            ->assertJsonPath('accepts_third_party_payers', false)
            ->assertJsonCount(2, 'providers')
            ->assertJsonCount(1, 'catalog_services')
            ->assertJsonPath('catalog_services.0.id', $serviceA->id)
            ->assertJsonPath('catalog_services.0.name', 'Alpha Haircut');

        // User with neither service-records nor payments permission gets 403
        $registrar = app(PermissionRegistrar::class);
        $registrar->setPermissionsTeamId($orgA->id);
        $viewerOnly = Role::create([
            'name' => 'clients-only-qa',
            'guard_name' => 'web',
            'organization_id' => $orgA->id,
        ]);
        $viewerOnly->givePermissionTo(WorkspacePermission::ClientsManage->value);
        $staffA->syncRoles([$viewerOnly]);

        $this->actingAs($staffA)
            ->getJson(route('workspace.quick-actions.form-options'))
            ->assertForbidden();
    }

    public function test_in_place_service_record_creation_returns_json_with_exact_vat_sc_pwd_math_and_follow_up_url(): void
    {
        [$org, $owner] = $this->createOrgWithUsers(['is_vat_registered' => true]);

        $client = app(OrganizationContext::class)->run(
            $org->id,
            static fn (): Client => Client::factory()->create(['display_name' => 'Lola Carmen']),
        );

        // VAT-registered SC: ₱1,120.00 -> base ₱1,000.00 (VAT -₱120.00) -> 20% -₱200.00 -> net ₱800.00
        $this->actingAs($owner)
            ->postJson(route('workspace.clients.service-records.store', $client), [
                'title' => 'Consultation & Care',
                'occurred_at' => '2026-12-27T10:00',
                'gross_amount' => '1120.00',
                'discount_type' => 'senior_citizen',
                'discount_id_number' => 'OSCA-8899',
                'next_follow_up_at' => '2027-01-10',
                'summary' => 'Completed check.',
            ])
            ->assertCreated()
            ->assertJsonPath('record.gross_amount_minor', 112000)
            ->assertJsonPath('record.vat_exempt_amount_minor', 12000)
            ->assertJsonPath('record.discount_amount_minor', 20000)
            ->assertJsonPath('record.billed_amount_minor', 80000)
            ->assertJsonPath('record.is_vat_exempt_applied', true)
            ->assertJsonPath('record.next_follow_up_at', '2027-01-10');

        // Toggle org to Non-VAT and log PWD: ₱1,000.00 -> straight 20% -₱200.00 -> net ₱800.00
        $org->update(['is_vat_registered' => false]);

        $this->actingAs($owner)
            ->postJson(route('workspace.clients.service-records.store', $client), [
                'title' => 'Follow-up Session',
                'occurred_at' => '2026-12-27T11:00',
                'gross_amount' => '1000.00',
                'discount_type' => 'pwd',
            ])
            ->assertCreated()
            ->assertJsonPath('record.gross_amount_minor', 100000)
            ->assertJsonPath('record.vat_exempt_amount_minor', 0)
            ->assertJsonPath('record.discount_amount_minor', 20000)
            ->assertJsonPath('record.billed_amount_minor', 80000)
            ->assertJsonPath('record.is_vat_exempt_applied', false)
            ->assertJsonPath('next_appointment_url', null);
    }

    public function test_in_place_payment_creation_enforces_overpayment_guard_and_saves_notes(): void
    {
        [$org, $owner] = $this->createOrgWithUsers(['accepts_third_party_payers' => false]);

        [$client, $record] = app(OrganizationContext::class)->run($org->id, static function (): array {
            $client = Client::factory()->create();
            $record = ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'title' => 'Treatment A',
                'billed_amount_minor' => 100000,
                'gross_amount_minor' => 100000,
            ]);

            return [$client, $record];
        });

        // Partial payment succeeds in-place (201 JSON, no redirect)
        $this->actingAs($owner)
            ->postJson(route('workspace.payments.store'), [
                'client_id' => $client->id,
                'service_record_id' => $record->id,
                'amount' => '400.00',
                'method' => 'gcash',
                'status' => 'confirmed',
                'payer_type' => 'client',
                'paid_at' => '2026-12-27T10:30',
                'notes' => 'Downpayment via GCash',
                'enforce_overpayment_guard' => true,
                'allow_overpayment' => false,
            ])
            ->assertCreated()
            ->assertJsonPath('payment.amount_minor', 40000);

        $saved = app(OrganizationContext::class)->run(
            $org->id,
            static fn (): Payment => Payment::query()->firstOrFail(),
        );
        $this->assertSame('Downpayment via GCash', $saved->metadata['notes'] ?? null);

        // Overpayment rejected when enforce_overpayment_guard is true and allow_overpayment is false
        $this->actingAs($owner)
            ->postJson(route('workspace.payments.store'), [
                'client_id' => $client->id,
                'service_record_id' => $record->id,
                'amount' => '700.00',
                'method' => 'cash',
                'status' => 'confirmed',
                'payer_type' => 'client',
                'paid_at' => '2026-12-27T10:45',
                'enforce_overpayment_guard' => true,
                'allow_overpayment' => false,
            ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['amount']);

        // Explicitly allowing overpayment succeeds
        $this->actingAs($owner)
            ->postJson(route('workspace.payments.store'), [
                'client_id' => $client->id,
                'service_record_id' => $record->id,
                'amount' => '700.00',
                'method' => 'cash',
                'status' => 'confirmed',
                'payer_type' => 'client',
                'paid_at' => '2026-12-27T10:45',
                'enforce_overpayment_guard' => true,
                'allow_overpayment' => true,
            ])
            ->assertCreated();
    }

    public function test_service_records_index_computes_billing_counts_and_filters_by_billing_status(): void
    {
        [$org, $owner] = $this->createOrgWithUsers();

        app(OrganizationContext::class)->run($org->id, static function (): void {
            $client = Client::factory()->create(['display_name' => 'Rico Diaz']);

            // Paid
            $paid = ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'title' => 'Paid Service',
                'billed_amount_minor' => 100000,
                'gross_amount_minor' => 100000,
            ]);
            Payment::factory()->confirmed()->create([
                'client_id' => $client->id,
                'service_record_id' => $paid->id,
                'amount_minor' => 100000,
                'paid_at' => now(),
            ]);

            // Partial
            $partial = ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'title' => 'Partial Service',
                'billed_amount_minor' => 200000,
                'gross_amount_minor' => 200000,
            ]);
            Payment::factory()->confirmed()->create([
                'client_id' => $client->id,
                'service_record_id' => $partial->id,
                'amount_minor' => 80000,
                'paid_at' => now(),
            ]);

            // Unpaid
            ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'title' => 'Unpaid Service',
                'billed_amount_minor' => 150000,
                'gross_amount_minor' => 150000,
            ]);

            // No charge
            ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'title' => 'Free Follow-Up',
                'billed_amount_minor' => null,
            ]);
        });

        $this->actingAs($owner)
            ->get(route('workspace.service-records.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->where('billingCounts.all', 4)
                ->where('billingCounts.paid', 1)
                ->where('billingCounts.partial', 1)
                ->where('billingCounts.unpaid', 1));

        $this->actingAs($owner)
            ->get(route('workspace.service-records.index', ['billing_status' => 'partial']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('records.data', 1)
                ->where('records.data.0.title', 'Partial Service')
                ->where('records.data.0.billingStatus', 'partial')
                ->where('records.data.0.remainingBalanceMinor', 120000));

        $this->actingAs($owner)
            ->get(route('workspace.service-records.index', ['billing_status' => 'unpaid']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('records.data', 1)
                ->where('records.data.0.title', 'Unpaid Service')
                ->where('records.data.0.billingStatus', 'unpaid'));

        $this->actingAs($owner)
            ->get(route('workspace.service-records.index', ['billing_status' => 'paid']))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->has('records.data', 1)
                ->where('records.data.0.title', 'Paid Service')
                ->where('records.data.0.billingStatus', 'paid'));
    }
}
