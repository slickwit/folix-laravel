<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\CounterSale;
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
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class CounterCheckoutTest extends TestCase
{
    use RefreshDatabase;

    private function enableCheckout(Organization $organization, User $owner): void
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

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function createProductWithStock(Organization $organization, User $actor, int $openingStock, array $attributes = []): Product
    {
        return app(OrganizationContext::class)->run($organization->id, function () use ($actor, $openingStock, $attributes): Product {
            $product = Product::query()->create(array_merge([
                'name' => 'Test Product',
                'sku' => 'TP-001',
                'unit' => 'pcs',
                'cost_price_centavos' => 20000,
                'selling_price_centavos' => 50000,
                'track_inventory' => true,
                'low_stock_threshold' => 2,
                'is_active' => true,
            ], $attributes));

            if ($product->track_inventory && $openingStock > 0) {
                app(InventoryLedgerService::class)->recordMovement(
                    $product,
                    InventoryMovement::TYPE_INITIAL_STOCK,
                    $openingStock,
                    $actor,
                    ['notes' => 'Opening stock'],
                );
            }

            return $product->refresh();
        });
    }

    public function test_module_gating_and_retail_inventory_dependency(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $superAdmin = User::factory()->create(['is_super_admin' => true]);
        $modules = app(ModuleAccessService::class);

        // Neither entitled nor enabled -> 403
        $this->actingAs($owner)
            ->get(route('workspace.checkout.index'))
            ->assertForbidden();

        // Entitle both, try enabling counter_checkout WITHOUT retail_inventory -> ValidationException
        $modules->updateEntitlements($organization, [
            ModuleAccessService::MODULE_RETAIL_INVENTORY,
            ModuleAccessService::MODULE_COUNTER_CHECKOUT,
        ], $superAdmin);

        try {
            $modules->toggleForOrganization($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT, true, $owner);
            $this->fail('Expected ValidationException when enabling counter_checkout without retail_inventory.');
        } catch (ValidationException $e) {
            $this->assertStringContainsString('Retail Inventory', $e->getMessage());
        }

        // Enable both -> 200
        $modules->toggleForOrganization($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY, true, $owner);
        $modules->toggleForOrganization($organization, ModuleAccessService::MODULE_COUNTER_CHECKOUT, true, $owner);

        $this->actingAs($owner)
            ->get(route('workspace.checkout.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page->component('workspace/checkout/index'));

        // Disabling retail_inventory automatically disables counter_checkout -> 403
        $modules->toggleForOrganization($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY, false, $owner);

        $this->assertFalse($modules->isActive($organization->fresh(), ModuleAccessService::MODULE_COUNTER_CHECKOUT));
        $this->actingAs($owner)
            ->get(route('workspace.checkout.index'))
            ->assertForbidden();
    }

    public function test_retail_only_vat_registered_senior_citizen_checkout_and_slip(): void
    {
        $organization = Organization::factory()->create(['is_vat_registered' => true]);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $this->enableCheckout($organization, $owner);

        $product = $this->createProductWithStock($organization, $owner, 10, [
            'name' => 'Premium Serum',
            'selling_price_centavos' => 112000, // ₱1,120.00 gross
        ]);

        $response = $this->actingAs($owner)
            ->postJson(route('workspace.checkout.store'), [
                'discount_type' => DiscountCalculatorService::TYPE_SENIOR_CITIZEN,
                'osca_pwd_id' => 'OSCA-12345',
                'items' => [
                    [
                        'item_type' => 'product',
                        'product_id' => $product->id,
                        'quantity' => 1,
                    ],
                ],
                'payments' => [
                    [
                        'method' => 'cash',
                        'amount_centavos' => 80000,
                        'tendered_centavos' => 100000,
                    ],
                ],
            ])
            ->assertCreated();

        $response->assertJsonPath('sale.retailGrossCentavos', 112000)
            ->assertJsonPath('sale.retailVatExemptCentavos', 12000)
            ->assertJsonPath('sale.retailDiscountCentavos', 20000)
            ->assertJsonPath('sale.retailNetCentavos', 80000)
            ->assertJsonPath('sale.grandTotalCentavos', 80000)
            ->assertJsonPath('sale.changeCentavos', 20000)
            ->assertJsonPath('sale.taxStatusSnapshot', 'vat')
            ->assertJsonPath('sale.oscaPwdId', 'OSCA-12345')
            ->assertJsonPath('sale.slipTitle', CounterCheckoutService::SLIP_TITLE)
            ->assertJsonPath('sale.eoptNotice', CounterCheckoutService::EOPT_NOTICE);

        $slipNumber = (string) $response->json('sale.slipNumber');
        $this->assertMatchesRegularExpression('/^SLIP-\d{8}-0001$/', $slipNumber);

        app(OrganizationContext::class)->run($organization->id, function () use ($product): void {
            $fresh = Product::query()->findOrFail($product->id);
            $this->assertSame(9, $fresh->stock_on_hand);

            $saleMove = InventoryMovement::query()
                ->where('product_id', $product->id)
                ->where('type', InventoryMovement::TYPE_SALE)
                ->firstOrFail();

            $this->assertSame(-1, $saleMove->quantity_delta);
            $this->assertSame(9, $saleMove->balance_after);
        });

        // Slip print page renders BIR EOPT notice
        $saleId = (string) $response->json('sale.id');
        $this->actingAs($owner)
            ->get(route('workspace.checkout.slip', $saleId))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('workspace/print/order-slip')
                ->where('sale.slipTitle', 'ORDER / ACKNOWLEDGMENT SLIP')
                ->where('sale.eoptNotice', 'THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.'));
    }

    public function test_mixed_cart_with_split_payment_does_not_double_discount_service_record(): void
    {
        $organization = Organization::factory()->create(['is_vat_registered' => false]);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $this->enableCheckout($organization, $owner);

        $product = $this->createProductWithStock($organization, $owner, 5, [
            'name' => 'Aftercare Cream',
            'selling_price_centavos' => 50000, // ₱500.00 -> 20% SC = ₱400.00
        ]);

        [$client, $record] = app(OrganizationContext::class)->run($organization->id, function (): array {
            $client = Client::factory()->create();
            $record = ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'title' => 'Facial Session',
                'billed_amount_minor' => 100000, // ₱1,000.00 already discounted
            ]);

            return [$client, $record];
        });

        $response = $this->actingAs($owner)
            ->postJson(route('workspace.checkout.store'), [
                'client_id' => $client->id,
                'discount_type' => DiscountCalculatorService::TYPE_SENIOR_CITIZEN,
                'items' => [
                    ['item_type' => 'product', 'product_id' => $product->id, 'quantity' => 1],
                    ['item_type' => 'service_record', 'service_record_id' => $record->id, 'settlement_centavos' => 100000],
                ],
                'payments' => [
                    ['method' => 'cash', 'amount_centavos' => 60000, 'tendered_centavos' => 100000],
                    ['method' => 'gcash', 'amount_centavos' => 80000, 'reference_no' => 'GC-998877'],
                ],
            ])
            ->assertCreated();

        // Retail ₱500 - 20% = ₱400; Service ₱1,000 untouched -> Grand Total ₱1,400
        $response->assertJsonPath('sale.retailGrossCentavos', 50000)
            ->assertJsonPath('sale.retailDiscountCentavos', 10000)
            ->assertJsonPath('sale.retailNetCentavos', 40000)
            ->assertJsonPath('sale.serviceSettlementCentavos', 100000)
            ->assertJsonPath('sale.grandTotalCentavos', 140000)
            ->assertJsonPath('sale.totalPaidCentavos', 140000)
            ->assertJsonPath('sale.changeCentavos', 40000);

        $saleId = (string) $response->json('sale.id');

        app(OrganizationContext::class)->run($organization->id, function () use ($product, $record, $saleId): void {
            $this->assertSame(4, Product::query()->findOrFail($product->id)->stock_on_hand);

            $linked = Payment::query()->where('counter_sale_id', $saleId)->firstOrFail();
            $this->assertSame($record->id, $linked->service_record_id);
            $this->assertSame(100000, $linked->amount_minor);
            $this->assertSame(Payment::STATUS_CONFIRMED, $linked->status);
        });
    }

    public function test_stock_overpayment_and_split_mismatch_guardrails(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $this->enableCheckout($organization, $owner);

        $product = $this->createProductWithStock($organization, $owner, 2, [
            'selling_price_centavos' => 10000,
        ]);

        $record = app(OrganizationContext::class)->run($organization->id, function (): ServiceRecord {
            $client = Client::factory()->create();

            return ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'billed_amount_minor' => 50000,
            ]);
        });

        // Selling 3 when only 2 in stock -> 422 and rollback
        $this->actingAs($owner)
            ->postJson(route('workspace.checkout.store'), [
                'items' => [['item_type' => 'product', 'product_id' => $product->id, 'quantity' => 3]],
                'payments' => [['method' => 'cash', 'amount_centavos' => 30000]],
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('quantity');

        // Over-settling a Service Record -> 422
        $this->actingAs($owner)
            ->postJson(route('workspace.checkout.store'), [
                'items' => [['item_type' => 'service_record', 'service_record_id' => $record->id, 'settlement_centavos' => 60000]],
                'payments' => [['method' => 'cash', 'amount_centavos' => 60000]],
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('items.0.settlement_centavos');

        // Split payment sum mismatch -> 422
        $this->actingAs($owner)
            ->postJson(route('workspace.checkout.store'), [
                'items' => [['item_type' => 'product', 'product_id' => $product->id, 'quantity' => 1]],
                'payments' => [['method' => 'cash', 'amount_centavos' => 5000]],
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('payments');

        app(OrganizationContext::class)->run($organization->id, function () use ($product): void {
            $this->assertSame(0, CounterSale::query()->count());
            $this->assertSame(2, Product::query()->findOrFail($product->id)->stock_on_hand);
        });
    }

    public function test_idempotency_key_returns_existing_sale_without_double_deduction(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $this->enableCheckout($organization, $owner);

        $product = $this->createProductWithStock($organization, $owner, 10, ['selling_price_centavos' => 10000]);

        $payload = [
            'idempotency_key' => 'checkout-idem-001',
            'items' => [['item_type' => 'product', 'product_id' => $product->id, 'quantity' => 2]],
            'payments' => [['method' => 'cash', 'amount_centavos' => 20000]],
        ];

        $first = $this->actingAs($owner)->postJson(route('workspace.checkout.store'), $payload)->assertCreated();
        $second = $this->actingAs($owner)->postJson(route('workspace.checkout.store'), $payload)->assertCreated();

        $this->assertSame($first->json('sale.id'), $second->json('sale.id'));
        $this->assertSame($first->json('sale.slipNumber'), $second->json('sale.slipNumber'));

        app(OrganizationContext::class)->run($organization->id, function () use ($product): void {
            $this->assertSame(1, CounterSale::query()->count());
            $this->assertSame(8, Product::query()->findOrFail($product->id)->stock_on_hand);
            $this->assertSame(1, InventoryMovement::query()->where('product_id', $product->id)->where('type', InventoryMovement::TYPE_SALE)->count());
        });
    }

    public function test_atomic_void_restocks_product_and_voids_linked_payment(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $this->enableCheckout($organization, $owner);

        $product = $this->createProductWithStock($organization, $owner, 10, ['selling_price_centavos' => 20000]);

        [$client, $record] = app(OrganizationContext::class)->run($organization->id, function (): array {
            $client = Client::factory()->create();
            $record = ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'billed_amount_minor' => 50000,
            ]);

            return [$client, $record];
        });

        $sale = $this->actingAs($owner)
            ->postJson(route('workspace.checkout.store'), [
                'client_id' => $client->id,
                'items' => [
                    ['item_type' => 'product', 'product_id' => $product->id, 'quantity' => 3],
                    ['item_type' => 'service_record', 'service_record_id' => $record->id, 'settlement_centavos' => 50000],
                ],
                'payments' => [['method' => 'cash', 'amount_centavos' => 110000]],
            ])
            ->assertCreated();

        $saleId = (string) $sale->json('sale.id');

        $this->actingAs($owner)
            ->postJson(route('workspace.checkout.void', $saleId), ['reason' => 'Wrong customer'])
            ->assertOk()
            ->assertJsonPath('sale.status', 'voided')
            ->assertJsonPath('sale.voidReason', 'Wrong customer');

        app(OrganizationContext::class)->run($organization->id, function () use ($product, $saleId): void {
            $this->assertSame(10, Product::query()->findOrFail($product->id)->stock_on_hand);

            $restock = InventoryMovement::query()
                ->where('product_id', $product->id)
                ->where('type', InventoryMovement::TYPE_VOID_RESTOCK)
                ->firstOrFail();
            $this->assertSame(3, $restock->quantity_delta);
            $this->assertSame(10, $restock->balance_after);

            $linked = Payment::query()->where('counter_sale_id', $saleId)->firstOrFail();
            $this->assertSame(Payment::STATUS_VOIDED, $linked->status);
        });

        // Re-voiding returns 422
        $this->actingAs($owner)
            ->postJson(route('workspace.checkout.void', $saleId), ['reason' => 'Duplicate void'])
            ->assertUnprocessable();
    }

    public function test_cross_tenant_isolation_and_staff_permissions(): void
    {
        $orgA = Organization::factory()->create();
        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create();
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();
        $this->enableCheckout($orgA, $ownerA);

        $orgB = Organization::factory()->create();
        $ownerB = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create();
        $this->enableCheckout($orgB, $ownerB);

        $productA = $this->createProductWithStock($orgA, $ownerA, 5, ['selling_price_centavos' => 10000]);

        // Org B cannot sell Org A's product
        $this->actingAs($ownerB)
            ->postJson(route('workspace.checkout.store'), [
                'items' => [['item_type' => 'product', 'product_id' => $productA->id, 'quantity' => 1]],
                'payments' => [['method' => 'cash', 'amount_centavos' => 10000]],
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('items.0.product_id');

        // Staff A can access register and ring up a sale
        $this->actingAs($staffA)->get(route('workspace.checkout.index'))->assertOk();
        $sale = $this->actingAs($staffA)
            ->postJson(route('workspace.checkout.store'), [
                'items' => [['item_type' => 'product', 'product_id' => $productA->id, 'quantity' => 1]],
                'payments' => [['method' => 'cash', 'amount_centavos' => 10000]],
            ])
            ->assertCreated();

        $saleId = (string) $sale->json('sale.id');

        // Staff A cannot void
        $this->actingAs($staffA)
            ->postJson(route('workspace.checkout.void', $saleId), ['reason' => 'No permission'])
            ->assertForbidden();

        // Org B gets 404 on Org A's slip and void route
        $this->actingAs($ownerB)->get(route('workspace.checkout.slip', $saleId))->assertNotFound();
        $this->actingAs($ownerB)
            ->postJson(route('workspace.checkout.void', $saleId), ['reason' => 'Cross tenant'])
            ->assertNotFound();
    }
}
