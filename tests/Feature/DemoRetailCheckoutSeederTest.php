<?php

namespace Tests\Feature;

use App\Models\CounterSale;
use App\Models\InventoryMovement;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\Product;
use App\Services\ModuleAccessService;
use App\Support\FinancialReportBuilder;
use App\Support\OrganizationContext;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\DemoRetailCheckoutSeeder;
use Database\Seeders\DentalClinicSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DemoRetailCheckoutSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_seeder_skips_cleanly_when_target_user_is_missing(): void
    {
        $this->seed(DemoRetailCheckoutSeeder::class);

        $this->assertSame(0, Organization::query()->count());
        $this->assertSame(0, Product::withoutGlobalScopes()->count());
        $this->assertSame(0, CounterSale::withoutGlobalScopes()->count());
    }

    public function test_seeder_populates_only_test_org_and_is_strictly_idempotent(): void
    {
        $this->seed(DatabaseSeeder::class);

        $context = app(OrganizationContext::class);
        $modules = app(ModuleAccessService::class);

        $clinic = Organization::query()->where('slug', DentalClinicSeeder::CLINIC_SLUG)->firstOrFail();
        $emptyOrg = Organization::query()->where('slug', DatabaseSeeder::EMPTY_ORGANIZATION_SLUG)->firstOrFail();

        // Retail & checkout modules enabled on test@example.com org, existing modules preserved
        $this->assertTrue($modules->isActive($clinic, ModuleAccessService::MODULE_RETAIL_INVENTORY));
        $this->assertTrue($modules->isActive($clinic, ModuleAccessService::MODULE_COUNTER_CHECKOUT));
        $this->assertTrue($modules->isActive($clinic, ModuleAccessService::MODULE_DENTAL));
        $this->assertTrue($modules->isActive($clinic, ModuleAccessService::MODULE_THIRD_PARTY_PAYERS));

        // Empty org completely untouched
        $this->assertFalse($modules->isActive($emptyOrg, ModuleAccessService::MODULE_RETAIL_INVENTORY));
        $this->assertFalse($modules->isActive($emptyOrg, ModuleAccessService::MODULE_COUNTER_CHECKOUT));

        $emptyOrgCounts = $context->run($emptyOrg->id, fn (): array => [
            'products' => Product::query()->count(),
            'movements' => InventoryMovement::query()->count(),
            'sales' => CounterSale::query()->count(),
        ]);
        $this->assertSame(['products' => 0, 'movements' => 0, 'sales' => 0], $emptyOrgCounts);

        $firstRun = $context->run($clinic->id, function (): array {
            $products = Product::query()->orderBy('sku')->get();

            return [
                'product_count' => $products->count(),
                'movement_count' => InventoryMovement::query()->count(),
                'movement_types' => InventoryMovement::query()->distinct()->pluck('type')->sort()->values()->all(),
                'sale_count' => CounterSale::query()->count(),
                'completed_sales' => CounterSale::query()->where('status', CounterSale::STATUS_COMPLETED)->count(),
                'voided_sales' => CounterSale::query()->where('status', CounterSale::STATUS_VOIDED)->count(),
                'payment_count' => Payment::query()->count(),
                'stock_by_sku' => $products->pluck('stock_on_hand', 'sku')->all(),
                'statuses' => $products->map(static fn (Product $p): string => $p->stockStatus())->all(),
            ];
        });

        $this->assertSame(9, $firstRun['product_count']);
        $this->assertSame(4, $firstRun['sale_count']);
        $this->assertSame(3, $firstRun['completed_sales']);
        $this->assertSame(1, $firstRun['voided_sales']);
        $this->assertContains(InventoryMovement::TYPE_INITIAL_STOCK, $firstRun['movement_types']);
        $this->assertContains(InventoryMovement::TYPE_STOCK_IN, $firstRun['movement_types']);
        $this->assertContains(InventoryMovement::TYPE_ADJUSTMENT, $firstRun['movement_types']);
        $this->assertContains(InventoryMovement::TYPE_DAMAGE_SHRINKAGE, $firstRun['movement_types']);
        $this->assertContains(InventoryMovement::TYPE_SALE, $firstRun['movement_types']);
        $this->assertContains(InventoryMovement::TYPE_VOID_RESTOCK, $firstRun['movement_types']);
        $this->assertContains(Product::STATUS_LOW, $firstRun['statuses']);
        $this->assertContains(Product::STATUS_OUT, $firstRun['statuses']);
        $this->assertContains(Product::STATUS_UNTRACKED, $firstRun['statuses']);
        $this->assertSame(3, $firstRun['stock_by_sku']['NDC-006']);
        $this->assertSame(2, $firstRun['stock_by_sku']['NDC-007']);
        $this->assertSame(0, $firstRun['stock_by_sku']['NDC-008']);

        // Reports reconcile with zero double-counting across the seeded window (last 7 days)
        $report = $context->run(
            $clinic->id,
            fn (): array => FinancialReportBuilder::build($clinic, [
                'preset' => 'custom',
                'date_from' => now('Asia/Manila')->subDays(6)->format('Y-m-d'),
                'date_to' => now('Asia/Manila')->format('Y-m-d'),
            ], includeCost: true),
        );
        $this->assertTrue($report['retail']['showSection']);
        $this->assertGreaterThan(0, $report['retail']['retailRevenueCentavos']);
        $this->assertGreaterThan(0, $report['retail']['retailCogsCentavos']);
        $this->assertSame(3, $report['retail']['completedSlipsCount']);
        $this->assertSame(1, $report['retail']['voidedSlipsCount']);
        $methodSum = array_sum(array_column($report['methodBreakdown'], 'confirmedTotalMinor'));
        $this->assertSame($report['summary']['totalCollectedCentavos'], $methodSum);

        // Run seeder a second time -> strictly idempotent
        $this->seed(DemoRetailCheckoutSeeder::class);

        $secondRun = $context->run($clinic->id, function (): array {
            $products = Product::query()->orderBy('sku')->get();

            return [
                'product_count' => $products->count(),
                'movement_count' => InventoryMovement::query()->count(),
                'sale_count' => CounterSale::query()->count(),
                'payment_count' => Payment::query()->count(),
                'stock_by_sku' => $products->pluck('stock_on_hand', 'sku')->all(),
            ];
        });

        $this->assertSame($firstRun['product_count'], $secondRun['product_count']);
        $this->assertSame($firstRun['movement_count'], $secondRun['movement_count']);
        $this->assertSame($firstRun['sale_count'], $secondRun['sale_count']);
        $this->assertSame($firstRun['payment_count'], $secondRun['payment_count']);
        $this->assertSame($firstRun['stock_by_sku'], $secondRun['stock_by_sku']);
    }
}
