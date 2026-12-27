<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\InventoryMovement;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Services\CounterCheckoutService;
use App\Services\DiscountCalculatorService;
use App\Services\InventoryLedgerService;
use App\Services\ModuleAccessService;
use App\Support\FinancialReportBuilder;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class RetailReportingAndVoidGuardTest extends TestCase
{
    use RefreshDatabase;

    private function enableRetailModules(Organization $organization, User $owner): void
    {
        $superAdmin = User::factory()->create(['is_super_admin' => true]);
        $modules = app(ModuleAccessService::class);
        $modules->updateEntitlements($organization, [
            ModuleAccessService::MODULE_RETAIL_INVENTORY,
            ModuleAccessService::MODULE_COUNTER_CHECKOUT,
        ], $superAdmin);
        $modules->toggleForOrganization($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY, true, $owner);
        $modules->toggleForOrganization($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT, true, $owner);
    }

    public function test_direct_void_and_replace_on_counter_sale_linked_payment_are_blocked(): void
    {
        $organization = Organization::factory()->create(['is_vat_registered' => false]);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $this->enableRetailModules($organization, $owner);

        [$client, $record] = app(OrganizationContext::class)->run($organization->id, function (): array {
            $client = Client::factory()->create();
            $record = ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'billed_amount_minor' => 100000,
            ]);

            return [$client, $record];
        });

        $sale = app(CounterCheckoutService::class)->checkout(
            $organization,
            [
                'client_id' => $client->id,
                'items' => [
                    [
                        'item_type' => 'service_record',
                        'service_record_id' => $record->id,
                        'settlement_centavos' => 100000,
                    ],
                ],
                'payments' => [
                    ['method' => 'cash', 'amount_centavos' => 100000],
                ],
            ],
            $owner,
        );

        $linkedPayment = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): Payment => Payment::query()->where('counter_sale_id', $sale->id)->firstOrFail(),
        );

        // Direct void via /workspace/payments/{payment}/void -> 422 referencing slip number
        $this->actingAs($owner)
            ->postJson(route('workspace.payments.void', $linkedPayment), [
                'reason' => 'Trying to void directly',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('payment');

        $this->assertStringContainsString(
            $sale->slip_number,
            (string) $this->actingAs($owner)
                ->postJson(route('workspace.payments.void', $linkedPayment), ['reason' => 'Again'])
                ->json('errors.payment.0'),
        );

        // Direct replace via /workspace/payments/{payment}/replace -> 422
        $this->actingAs($owner)
            ->postJson(route('workspace.payments.replace', $linkedPayment), [
                'reason' => 'Trying to replace directly',
                'amount' => '1000.00',
                'method' => 'gcash',
                'payer_type' => Payment::PAYER_CLIENT,
                'paid_at' => now()->format('Y-m-d\TH:i'),
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('payment');

        // Payment remains confirmed
        $this->assertSame(Payment::STATUS_CONFIRMED, $linkedPayment->fresh()?->status);

        // Payments index exposes counterSaleId and counterSaleSlipNumber
        $this->actingAs($owner)
            ->get(route('workspace.payments.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('workspace/payments/index')
                ->where('payments.data.0.counterSaleId', $sale->id)
                ->where('payments.data.0.counterSaleSlipNumber', $sale->slip_number));

        // Voiding via CounterCheckoutService::void() still succeeds and voids the linked payment
        app(CounterCheckoutService::class)->void($sale, 'Legitimate void from checkout', $owner);

        $this->assertSame(Payment::STATUS_VOIDED, $linkedPayment->fresh()?->status);
    }

    public function test_exact_centavo_reconciliation_across_standalone_mixed_split_and_voided_sales(): void
    {
        $organization = Organization::factory()->create(['is_vat_registered' => false]);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create();
        $this->enableRetailModules($organization, $owner);

        [$client, $recordToSettle, $product] = app(OrganizationContext::class)->run($organization->id, function () use ($owner): array {
            $client = Client::factory()->create();
            $record = ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'title' => 'Hair Treatment',
                'billed_amount_minor' => 120000, // ₱1,200.00
            ]);
            $product = Product::query()->create([
                'name' => 'Repair Serum',
                'sku' => 'RS-01',
                'unit' => 'bottle',
                'cost_price_centavos' => 30000, // ₱300.00
                'selling_price_centavos' => 100000, // ₱1,000.00
                'track_inventory' => true,
                'low_stock_threshold' => 2,
                'is_active' => true,
            ]);
            app(InventoryLedgerService::class)->recordMovement(
                $product,
                InventoryMovement::TYPE_INITIAL_STOCK,
                5,
                $owner,
                ['notes' => 'Opening'],
            );

            // (a) Standalone confirmed Cash service payment: ₱500.00
            Payment::query()->create([
                'client_id' => $client->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => now(),
            ]);

            return [$client, $record, $product->refresh()];
        });

        // (b) Mixed Counter Sale:
        // - Retail product ₱1,000.00 with non-VAT SC 20% -> ₱800.00 net (COGS ₱300.00 -> profit ₱500.00, 62.5% margin)
        // - Service record ₱1,200.00 (pre-discounted)
        // - Split tender: Cash ₱700.00 (tendered ₱1,000.00) + GCash ₱1,300.00 = ₱2,000.00
        app(CounterCheckoutService::class)->checkout(
            $organization,
            [
                'client_id' => $client->id,
                'discount_type' => DiscountCalculatorService::TYPE_SENIOR_CITIZEN,
                'items' => [
                    ['item_type' => 'product', 'product_id' => $product->id, 'quantity' => 1],
                    ['item_type' => 'service_record', 'service_record_id' => $recordToSettle->id, 'settlement_centavos' => 120000],
                ],
                'payments' => [
                    ['method' => 'cash', 'amount_centavos' => 70000, 'tendered_centavos' => 100000],
                    ['method' => 'gcash', 'amount_centavos' => 130000, 'reference_no' => 'GC-001'],
                ],
            ],
            $owner,
        );

        // (c) Voided Counter Sale: ₱400.00 Cash (must contribute 0 revenue and 1 voided slip)
        $voidedSale = app(CounterCheckoutService::class)->checkout(
            $organization,
            [
                'items' => [
                    ['item_type' => 'custom', 'description' => 'Cancelled Pouch', 'quantity' => 1, 'unit_price_centavos' => 40000],
                ],
                'payments' => [['method' => 'cash', 'amount_centavos' => 40000]],
            ],
            $owner,
        );
        app(CounterCheckoutService::class)->void($voidedSale, 'Customer changed mind', $owner);

        // Owner report (includeCost = true)
        $report = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): array => FinancialReportBuilder::build($organization, ['preset' => 'today'], includeCost: true),
        );

        $this->assertSame(170000, $report['summary']['serviceRevenueCentavos']); // ₱500 + ₱1,200
        $this->assertSame(80000, $report['summary']['retailRevenueCentavos']);   // ₱800
        $this->assertSame(250000, $report['summary']['totalCollectedCentavos']); // ₱2,500
        $this->assertSame(250000, $report['summary']['confirmedTotalMinor']);    // ₱2,500

        $this->assertTrue($report['retail']['showSection']);
        $this->assertSame(1, $report['retail']['completedSlipsCount']);
        $this->assertSame(1, $report['retail']['voidedSlipsCount']);
        $this->assertSame(30000, $report['retail']['retailCogsCentavos']);
        $this->assertSame(50000, $report['retail']['retailGrossProfitCentavos']);
        $this->assertSame(62.5, $report['retail']['retailMarginPercent']);
        $this->assertSame(20000, $report['retail']['retailDiscountsCentavos']);

        $methodsByKey = [];
        $methodSum = 0;
        foreach ($report['methodBreakdown'] as $row) {
            $methodsByKey[$row['key']] = $row['confirmedTotalMinor'];
            $methodSum += $row['confirmedTotalMinor'];
        }

        $this->assertSame(120000, $methodsByKey['cash']);  // ₱500 + ₱700
        $this->assertSame(130000, $methodsByKey['gcash']); // ₱1,300
        $this->assertSame(250000, $methodSum);             // Zero double-counting

        // Top product matches exact net revenue and margin
        $this->assertCount(1, $report['retail']['topProducts']);
        $this->assertSame(80000, $report['retail']['topProducts'][0]['revenueCentavos']);
        $this->assertSame(30000, $report['retail']['topProducts'][0]['cogsCentavos']);
        $this->assertSame(50000, $report['retail']['topProducts'][0]['grossProfitCentavos']);

        // Staff cost masking (includeCost = false)
        $staffReport = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): array => FinancialReportBuilder::build($organization, ['preset' => 'today'], includeCost: false),
        );
        $this->assertNull($staffReport['retail']['retailCogsCentavos']);
        $this->assertNull($staffReport['retail']['retailGrossProfitCentavos']);
        $this->assertNull($staffReport['retail']['retailMarginPercent']);
        $this->assertNull($staffReport['retail']['topProducts'][0]['cogsCentavos']);

        // Dashboard shows Service/Retail breakdown with zero double-counting
        $this->actingAs($owner)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('dashboard')
                ->where('summary.confirmedTotalMinor', 250000)
                ->where('summary.serviceRevenueCentavos', 170000)
                ->where('summary.retailRevenueCentavos', 80000)
                ->where('summary.showRetailBreakdown', true)
                ->where('summary.inventoryAlerts.lowStockCount', 0));
    }

    public function test_non_retail_organization_sees_zero_retail_sections_on_dashboard_and_reports(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();

        $report = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): array => FinancialReportBuilder::build($organization, ['preset' => 'today'], includeCost: true),
        );

        $this->assertFalse($report['retail']['showSection']);
        $this->assertNull($report['retail']['inventoryAlerts']);
        $this->assertSame([], $report['retail']['topProducts']);

        $this->actingAs($owner)
            ->get(route('dashboard'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('dashboard')
                ->where('summary.showRetailBreakdown', false)
                ->where('summary.inventoryAlerts', null));

        $this->actingAs($owner)
            ->get(route('workspace.reports.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('workspace/reports/index')
                ->where('report.retail.showSection', false));
    }
}
