<?php

namespace Tests\Feature\Api;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\CounterSale;
use App\Models\InventoryMovement;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\Product;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Services\ModuleAccessService;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class DesktopRetailSyncTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithMembers(): array
    {
        $organization = Organization::factory()->create([
            'is_vat_registered' => false,
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);

        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create([
            'password' => 'secret-pass-123',
        ]);
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create([
            'password' => 'secret-pass-123',
        ]);

        return [$organization, $owner, $staff];
    }

    private function loginDesktop(User $user, string $deviceId): string
    {
        return (string) $this->postJson('/api/v1/desktop/auth/login', [
            'email' => $user->email,
            'password' => 'secret-pass-123',
            'device_id' => $deviceId,
            'device_name' => 'Counter Terminal',
        ])->assertOk()->json('token');
    }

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

    public function test_bootstrap_includes_products_and_counter_sales_only_when_modules_active(): void
    {
        [$organization, $owner] = $this->createOrgWithMembers();
        $token = $this->loginDesktop($owner, (string) Str::uuid());

        // Inactive modules -> empty arrays, all existing v1 keys intact
        $this->withToken($token)
            ->getJson('/api/v1/desktop/bootstrap')
            ->assertOk()
            ->assertJsonPath('products', [])
            ->assertJsonPath('counter_sales', [])
            ->assertJsonPath('deleted_ids.products', []);

        // Enable modules and seed a product + archived product
        $this->enableRetailModules($organization, $owner);

        $beforeDelta = CarbonImmutable::now('UTC')->subSecond()->toIso8601String();

        [$activeProduct, $deletedProduct] = app(OrganizationContext::class)->run($organization->id, function (): array {
            $active = Product::query()->create([
                'name' => 'Active Shampoo',
                'sku' => 'AS-01',
                'unit' => 'bottle',
                'cost_price_centavos' => 10000,
                'selling_price_centavos' => 25000,
                'track_inventory' => true,
                'low_stock_threshold' => 3,
                'is_active' => true,
            ]);

            $deleted = Product::query()->create([
                'name' => 'Old Balm',
                'unit' => 'jar',
                'cost_price_centavos' => 5000,
                'selling_price_centavos' => 12000,
                'track_inventory' => true,
                'low_stock_threshold' => 2,
                'is_active' => true,
            ]);
            $deleted->delete();

            return [$active, $deleted];
        });

        // Initial bootstrap returns active product only
        $this->withToken($token)
            ->getJson('/api/v1/desktop/bootstrap')
            ->assertOk()
            ->assertJsonCount(1, 'products')
            ->assertJsonPath('products.0.id', $activeProduct->id);

        // Delta bootstrap returns active product AND deleted product ID in deleted_ids.products
        $this->withToken($token)
            ->getJson('/api/v1/desktop/bootstrap?since='.urlencode($beforeDelta))
            ->assertOk()
            ->assertJsonPath('is_delta', true)
            ->assertJsonPath('products.0.id', $activeProduct->id)
            ->assertJsonPath('deleted_ids.products.0', $deletedProduct->id);
    }

    public function test_sync_inventory_movement_counter_sale_negative_stock_warning_idempotency_and_void(): void
    {
        [$organization, $owner, $staff] = $this->createOrgWithMembers();
        $deviceId = (string) Str::uuid();
        $ownerToken = $this->loginDesktop($owner, $deviceId);
        $staffToken = $this->loginDesktop($staff, (string) Str::uuid());

        $product = app(OrganizationContext::class)->run($organization->id, fn (): Product => Product::query()->create([
            'name' => 'Whitening Kit',
            'sku' => 'WK-01',
            'unit' => 'box',
            'cost_price_centavos' => 30000,
            'selling_price_centavos' => 80000,
            'track_inventory' => true,
            'low_stock_threshold' => 2,
            'is_active' => true,
        ]));

        // Module disabled -> rejected with module_disabled
        $this->withToken($ownerToken)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceId,
                'operations' => [[
                    'idempotency_key' => 'disabled-mov-1',
                    'entity_type' => 'inventory_movement',
                    'entity_id' => (string) Str::ulid(),
                    'action' => 'create',
                    'payload' => [
                        'product_id' => $product->id,
                        'type' => InventoryMovement::TYPE_STOCK_IN,
                        'quantity_delta' => 1,
                    ],
                ]],
            ])
            ->assertOk()
            ->assertJsonPath('results.0.status', 'rejected')
            ->assertJsonPath('results.0.error_code', 'module_disabled');

        // Enable modules
        $this->enableRetailModules($organization, $owner);

        // 1. Sync inventory_movement.create (+1) and replay idempotently
        $movPayload = [
            'device_id' => $deviceId,
            'operations' => [[
                'idempotency_key' => 'mov-in-001',
                'entity_type' => 'inventory_movement',
                'entity_id' => (string) Str::ulid(),
                'action' => 'create',
                'payload' => [
                    'product_id' => $product->id,
                    'type' => InventoryMovement::TYPE_STOCK_IN,
                    'quantity_delta' => 1,
                    'notes' => 'Offline restock',
                ],
            ]],
        ];

        $this->withToken($ownerToken)->postJson('/api/v1/desktop/sync', $movPayload)
            ->assertOk()
            ->assertJsonPath('results.0.status', 'applied')
            ->assertJsonPath('results.0.record.product.stock_on_hand', 1);

        $this->withToken($ownerToken)->postJson('/api/v1/desktop/sync', $movPayload)
            ->assertOk()
            ->assertJsonPath('results.0.replayed', true);

        // 2. Sync offline counter_sale.create selling qty 2 when only 1 on hand (allowNegativeStock: true)
        [$client, $record] = app(OrganizationContext::class)->run($organization->id, function (): array {
            $client = Client::factory()->create();
            $record = ServiceRecord::factory()->create([
                'client_id' => $client->id,
                'billed_amount_minor' => 50000,
            ]);

            return [$client, $record];
        });

        $salePayload = [
            'device_id' => $deviceId,
            'operations' => [[
                'idempotency_key' => 'offline-sale-001',
                'entity_type' => 'counter_sale',
                'entity_id' => (string) Str::ulid(),
                'action' => 'create',
                'payload' => [
                    'client_id' => $client->id,
                    'items' => [
                        ['item_type' => 'product', 'product_id' => $product->id, 'quantity' => 2],
                        ['item_type' => 'service_record', 'service_record_id' => $record->id, 'settlement_centavos' => 50000],
                    ],
                    'payments' => [
                        ['method' => 'cash', 'amount_centavos' => 210000],
                    ],
                ],
            ]],
        ];

        $saleRes = $this->withToken($ownerToken)->postJson('/api/v1/desktop/sync', $salePayload)
            ->assertOk()
            ->assertJsonPath('results.0.status', 'applied')
            ->assertJsonPath('results.0.record.counter_sale.grand_total_centavos', 210000)
            ->assertJsonPath('results.0.record.stock_warnings.0.product_id', $product->id)
            ->assertJsonPath('results.0.record.stock_warnings.0.stock_on_hand', -1)
            ->assertJsonCount(1, 'results.0.record.linked_payments');

        $saleId = (string) $saleRes->json('results.0.server_id');

        // Replaying the same sale idempotency key does NOT double-deduct
        $this->withToken($ownerToken)->postJson('/api/v1/desktop/sync', $salePayload)
            ->assertOk()
            ->assertJsonPath('results.0.replayed', true);

        app(OrganizationContext::class)->run($organization->id, function () use ($product, $saleId): void {
            $this->assertSame(-1, Product::query()->findOrFail($product->id)->stock_on_hand);
            $this->assertSame(1, CounterSale::query()->count());
            $this->assertSame(Payment::STATUS_CONFIRMED, Payment::query()->where('counter_sale_id', $saleId)->firstOrFail()->status);
        });

        // 3. Staff without PaymentsVoid gets rejected on counter_sale.void
        $this->app->make('auth')->forgetGuards();
        $this->withToken($staffToken)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceId,
                'operations' => [[
                    'idempotency_key' => 'staff-void-001',
                    'entity_type' => 'counter_sale',
                    'entity_id' => $saleId,
                    'action' => 'void',
                    'payload' => ['reason' => 'Not allowed'],
                ]],
            ])
            ->assertOk()
            ->assertJsonPath('results.0.status', 'rejected')
            ->assertJsonPath('results.0.error_code', 'forbidden');

        // 4. Owner voids via sync -> restocks back to 1 and voids linked payment
        $this->app->make('auth')->forgetGuards();
        $this->withToken($ownerToken)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceId,
                'operations' => [[
                    'idempotency_key' => 'owner-void-001',
                    'entity_type' => 'counter_sale',
                    'entity_id' => $saleId,
                    'action' => 'void',
                    'payload' => ['reason' => 'Duplicate ring-up'],
                ]],
            ])
            ->assertOk()
            ->assertJsonPath('results.0.status', 'applied')
            ->assertJsonPath('results.0.record.counter_sale.status', 'voided')
            ->assertJsonPath('results.0.record.restocked_products.0.stock_on_hand', 1)
            ->assertJsonPath('results.0.record.linked_payments.0.status', 'voided');

        app(OrganizationContext::class)->run($organization->id, function () use ($product, $saleId): void {
            $this->assertSame(1, Product::query()->findOrFail($product->id)->stock_on_hand);
            $this->assertSame(Payment::STATUS_VOIDED, Payment::query()->where('counter_sale_id', $saleId)->firstOrFail()->status);
        });
    }

    public function test_desktop_sync_masks_cost_fields_for_non_manager_staff_only(): void
    {
        [$organization, $owner, $staff] = $this->createOrgWithMembers();
        $this->enableRetailModules($organization, $owner);

        $deviceId = (string) Str::uuid();
        $ownerToken = $this->loginDesktop($owner, $deviceId);
        $staffToken = $this->loginDesktop($staff, (string) Str::uuid());

        $beforeDelta = CarbonImmutable::now('UTC')->subSecond()->toIso8601String();

        $product = app(OrganizationContext::class)->run($organization->id, fn (): Product => Product::query()->create([
            'name' => 'Clinic Serum',
            'sku' => 'CS-01',
            'unit' => 'bottle',
            'cost_price_centavos' => 35000,
            'selling_price_centavos' => 95000,
            'track_inventory' => true,
            'low_stock_threshold' => 2,
            'is_active' => true,
        ]));

        // Owner syncs movement & counter sale -> receives real cost values
        $this->withToken($ownerToken)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceId,
                'operations' => [[
                    'idempotency_key' => 'cost-owner-mov-1',
                    'entity_type' => 'inventory_movement',
                    'entity_id' => (string) Str::ulid(),
                    'action' => 'create',
                    'payload' => [
                        'product_id' => $product->id,
                        'type' => InventoryMovement::TYPE_STOCK_IN,
                        'quantity_delta' => 5,
                        'unit_cost_centavos' => 32000,
                    ],
                ]],
            ])
            ->assertOk()
            ->assertJsonPath('results.0.status', 'applied')
            ->assertJsonPath('results.0.record.movement.unit_cost_centavos', 32000)
            ->assertJsonPath('results.0.record.product.cost_price_centavos', 35000);

        $this->app->make('auth')->forgetGuards();
        $ownerSaleRes = $this->withToken($ownerToken)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceId,
                'operations' => [[
                    'idempotency_key' => 'cost-owner-sale-1',
                    'entity_type' => 'counter_sale',
                    'entity_id' => (string) Str::ulid(),
                    'action' => 'create',
                    'payload' => [
                        'items' => [
                            ['item_type' => 'product', 'product_id' => $product->id, 'quantity' => 1],
                        ],
                        'payments' => [
                            ['method' => 'cash', 'amount_centavos' => 95000],
                        ],
                    ],
                ]],
            ])
            ->assertOk()
            ->assertJsonPath('results.0.status', 'applied')
            ->assertJsonPath('results.0.record.counter_sale.items.0.unit_cost_centavos', 35000);

        $ownerSaleId = (string) $ownerSaleRes->json('results.0.server_id');

        // Owner bootstrap (initial & delta) -> sees real cost fields
        $this->app->make('auth')->forgetGuards();
        $this->withToken($ownerToken)
            ->getJson('/api/v1/desktop/bootstrap')
            ->assertOk()
            ->assertJsonPath('products.0.cost_price_centavos', 35000)
            ->assertJsonPath('counter_sales.0.items.0.unit_cost_centavos', 35000);

        $this->app->make('auth')->forgetGuards();
        $this->withToken($ownerToken)
            ->getJson('/api/v1/desktop/bootstrap?since='.urlencode($beforeDelta))
            ->assertOk()
            ->assertJsonPath('products.0.cost_price_centavos', 35000)
            ->assertJsonPath('counter_sales.0.items.0.unit_cost_centavos', 35000);

        // Staff bootstrap (initial & delta) -> cost fields strictly masked
        $this->app->make('auth')->forgetGuards();
        $this->withToken($staffToken)
            ->getJson('/api/v1/desktop/bootstrap')
            ->assertOk()
            ->assertJsonPath('products.0.cost_price_centavos', null)
            ->assertJsonPath('counter_sales.0.items.0.unit_cost_centavos', 0);

        $this->app->make('auth')->forgetGuards();
        $this->withToken($staffToken)
            ->getJson('/api/v1/desktop/bootstrap?since='.urlencode($beforeDelta))
            ->assertOk()
            ->assertJsonPath('products.0.cost_price_centavos', null)
            ->assertJsonPath('counter_sales.0.items.0.unit_cost_centavos', 0);

        // Staff sync (movement & counter sale) -> cost fields strictly masked
        $this->app->make('auth')->forgetGuards();
        $this->withToken($staffToken)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceId,
                'operations' => [[
                    'idempotency_key' => 'cost-staff-mov-1',
                    'entity_type' => 'inventory_movement',
                    'entity_id' => (string) Str::ulid(),
                    'action' => 'create',
                    'payload' => [
                        'product_id' => $product->id,
                        'type' => InventoryMovement::TYPE_STOCK_IN,
                        'quantity_delta' => 2,
                        'unit_cost_centavos' => 33000,
                    ],
                ]],
            ])
            ->assertOk()
            ->assertJsonPath('results.0.status', 'applied')
            ->assertJsonPath('results.0.record.movement.unit_cost_centavos', null)
            ->assertJsonPath('results.0.record.product.cost_price_centavos', null);

        $this->app->make('auth')->forgetGuards();
        $this->withToken($staffToken)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceId,
                'operations' => [[
                    'idempotency_key' => 'cost-staff-sale-1',
                    'entity_type' => 'counter_sale',
                    'entity_id' => (string) Str::ulid(),
                    'action' => 'create',
                    'payload' => [
                        'items' => [
                            ['item_type' => 'product', 'product_id' => $product->id, 'quantity' => 1],
                        ],
                        'payments' => [
                            ['method' => 'cash', 'amount_centavos' => 95000],
                        ],
                    ],
                ]],
            ])
            ->assertOk()
            ->assertJsonPath('results.0.status', 'applied')
            ->assertJsonPath('results.0.record.counter_sale.items.0.unit_cost_centavos', 0);

        // Owner void -> receives real cost on both counter_sale.items and restocked_products
        $this->app->make('auth')->forgetGuards();
        $this->withToken($ownerToken)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceId,
                'operations' => [[
                    'idempotency_key' => 'cost-owner-void-1',
                    'entity_type' => 'counter_sale',
                    'entity_id' => $ownerSaleId,
                    'action' => 'void',
                    'payload' => ['reason' => 'Audit check'],
                ]],
            ])
            ->assertOk()
            ->assertJsonPath('results.0.status', 'applied')
            ->assertJsonPath('results.0.record.counter_sale.items.0.unit_cost_centavos', 35000)
            ->assertJsonPath('results.0.record.restocked_products.0.cost_price_centavos', 35000);
    }
}
