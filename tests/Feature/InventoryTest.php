<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\InventoryMovement;
use App\Models\Organization;
use App\Models\Product;
use App\Models\User;
use App\Services\InventoryLedgerService;
use App\Services\ModuleAccessService;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia;
use LogicException;
use Tests\TestCase;

class InventoryTest extends TestCase
{
    use RefreshDatabase;

    private function enableRetailInventory(Organization $organization, User $owner): void
    {
        $superAdmin = User::factory()->create(['is_super_admin' => true]);
        $modules = app(ModuleAccessService::class);
        $modules->updateEntitlements($organization, [ModuleAccessService::MODULE_RETAIL_INVENTORY], $superAdmin);
        $modules->toggleForOrganization($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY, true, $owner);
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function createProductFor(Organization $organization, array $attributes = []): Product
    {
        return app(OrganizationContext::class)->run(
            $organization->id,
            fn (): Product => Product::query()->create(array_merge([
                'name' => 'Sample Product',
                'unit' => 'pcs',
                'cost_price_centavos' => 10000,
                'selling_price_centavos' => 25000,
                'track_inventory' => true,
                'low_stock_threshold' => 5,
                'is_active' => true,
            ], $attributes)),
        );
    }

    public function test_inventory_routes_are_module_gated(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();

        // Neither entitled nor enabled -> 403
        $this->actingAs($owner)
            ->get(route('workspace.inventory.index'))
            ->assertForbidden();

        // Entitled by Super Admin, not yet enabled by Owner -> still 403
        $superAdmin = User::factory()->create(['is_super_admin' => true]);
        $modules = app(ModuleAccessService::class);
        $modules->updateEntitlements($organization, [ModuleAccessService::MODULE_RETAIL_INVENTORY], $superAdmin);

        $this->actingAs($owner)
            ->get(route('workspace.inventory.index'))
            ->assertForbidden();

        // Enabled by Owner -> 200
        $modules->toggleForOrganization($organization, ModuleAccessService::MODULE_RETAIL_INVENTORY, true, $owner);

        $this->actingAs($owner)
            ->get(route('workspace.inventory.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('workspace/inventory/index')
                ->where('canManage', true));
    }

    public function test_creating_tracked_product_with_opening_stock_writes_initial_stock_movement(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $this->enableRetailInventory($organization, $owner);

        $response = $this->actingAs($owner)
            ->postJson(route('workspace.inventory.store'), [
                'name' => 'Whitening Toothpaste 100g',
                'sku' => 'WT-100',
                'barcode' => '4800123456789',
                'category' => 'Oral Care',
                'unit' => 'tube',
                'cost_price' => '120.50',
                'selling_price' => '250.00',
                'track_inventory' => true,
                'low_stock_threshold' => 4,
                'opening_stock' => 15,
            ]);

        $response->assertCreated()
            ->assertJsonPath('product.stockOnHand', 15)
            ->assertJsonPath('product.costPriceCentavos', 12050)
            ->assertJsonPath('product.sellingPriceCentavos', 25000);

        $productId = (string) $response->json('product.id');

        app(OrganizationContext::class)->run($organization->id, function () use ($productId): void {
            $product = Product::query()->findOrFail($productId);
            $this->assertSame(15, $product->stock_on_hand);

            $movements = InventoryMovement::query()->where('product_id', $productId)->get();
            $this->assertCount(1, $movements);
            $this->assertSame(InventoryMovement::TYPE_INITIAL_STOCK, $movements[0]->type);
            $this->assertSame(15, $movements[0]->quantity_delta);
            $this->assertSame(15, $movements[0]->balance_after);
        });

        // Untracked product ignores opening_stock and creates zero movements
        $untracked = $this->actingAs($owner)
            ->postJson(route('workspace.inventory.store'), [
                'name' => 'Gift Voucher',
                'selling_price' => '500.00',
                'track_inventory' => false,
                'opening_stock' => 20,
            ])
            ->assertCreated()
            ->assertJsonPath('product.stockOnHand', 0)
            ->assertJsonPath('product.stockStatus', Product::STATUS_UNTRACKED);

        $untrackedId = (string) $untracked->json('product.id');
        app(OrganizationContext::class)->run($organization->id, function () use ($untrackedId): void {
            $this->assertSame(0, InventoryMovement::query()->where('product_id', $untrackedId)->count());
        });
    }

    public function test_updating_product_ignores_injected_stock_on_hand_and_opening_stock(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $this->enableRetailInventory($organization, $owner);

        $created = $this->actingAs($owner)
            ->postJson(route('workspace.inventory.store'), [
                'name' => 'Shampoo',
                'selling_price' => '300.00',
                'track_inventory' => true,
                'opening_stock' => 12,
            ])
            ->assertCreated();

        $productId = (string) $created->json('product.id');

        $this->actingAs($owner)
            ->patchJson(route('workspace.inventory.update', $productId), [
                'name' => 'Herbal Shampoo',
                'selling_price' => '350.00',
                'stock_on_hand' => 999,
                'opening_stock' => 999,
            ])
            ->assertOk()
            ->assertJsonPath('product.name', 'Herbal Shampoo')
            ->assertJsonPath('product.sellingPriceCentavos', 35000)
            ->assertJsonPath('product.stockOnHand', 12);

        app(OrganizationContext::class)->run($organization->id, function () use ($productId): void {
            $product = Product::query()->findOrFail($productId);
            $this->assertSame(12, $product->stock_on_hand);
            $this->assertSame(1, InventoryMovement::query()->where('product_id', $productId)->count());
        });
    }

    public function test_stock_movements_update_balance_guard_negatives_and_stay_append_only(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $this->enableRetailInventory($organization, $owner);

        $product = $this->createProductFor($organization, ['name' => 'Serum']);

        // Stock in +10 -> 10
        $this->actingAs($owner)
            ->postJson(route('workspace.inventory.movements.store', $product), [
                'type' => InventoryMovement::TYPE_STOCK_IN,
                'quantity' => 10,
                'unit_cost' => '150.00',
                'notes' => 'Supplier DR #100',
            ])
            ->assertCreated()
            ->assertJsonPath('product.stockOnHand', 10)
            ->assertJsonPath('movement.balanceAfter', 10);

        // Adjustment requires notes
        $this->actingAs($owner)
            ->postJson(route('workspace.inventory.movements.store', $product), [
                'type' => InventoryMovement::TYPE_ADJUSTMENT,
                'direction' => 'deduct',
                'quantity' => 3,
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('notes');

        // Negative adjustment -3 -> 7
        $this->actingAs($owner)
            ->postJson(route('workspace.inventory.movements.store', $product), [
                'type' => InventoryMovement::TYPE_ADJUSTMENT,
                'direction' => 'deduct',
                'quantity' => 3,
                'notes' => 'Physical count variance',
            ])
            ->assertCreated()
            ->assertJsonPath('product.stockOnHand', 7)
            ->assertJsonPath('movement.balanceAfter', 7);

        // Damage/shrinkage -2 -> 5
        $this->actingAs($owner)
            ->postJson(route('workspace.inventory.movements.store', $product), [
                'type' => InventoryMovement::TYPE_DAMAGE_SHRINKAGE,
                'quantity' => 2,
                'notes' => 'Broken bottle',
            ])
            ->assertCreated()
            ->assertJsonPath('product.stockOnHand', 5)
            ->assertJsonPath('movement.balanceAfter', 5);

        // HTTP blocks going negative (allowNegative = false)
        $this->actingAs($owner)
            ->postJson(route('workspace.inventory.movements.store', $product), [
                'type' => InventoryMovement::TYPE_DAMAGE_SHRINKAGE,
                'quantity' => 6,
                'notes' => 'Too much deducted',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('quantity');

        // Service allows negative when allowNegative = true
        app(OrganizationContext::class)->run($organization->id, function () use ($product, $owner): void {
            $fresh = Product::query()->findOrFail($product->id);
            $this->assertSame(5, $fresh->stock_on_hand);

            $ledger = app(InventoryLedgerService::class);

            try {
                $ledger->recordMovement($fresh, InventoryMovement::TYPE_SALE, -6, $owner, ['notes' => 'Blocked'], allowNegative: false);
                $this->fail('Expected ValidationException when allowNegative is false.');
            } catch (ValidationException) {
                $this->assertSame(5, $fresh->fresh()?->stock_on_hand);
            }

            $negative = $ledger->recordMovement($fresh, InventoryMovement::TYPE_SALE, -6, $owner, ['notes' => 'Offline sync sale'], allowNegative: true);
            $this->assertSame(-1, $negative->balance_after);
            $this->assertSame(-1, $fresh->fresh()?->stock_on_hand);

            // Append-only invariant
            try {
                $negative->update(['notes' => 'Tampered']);
                $this->fail('Expected LogicException on movement update.');
            } catch (LogicException) {
                $this->addToAssertionCount(1);
            }

            try {
                $negative->delete();
                $this->fail('Expected LogicException on movement delete.');
            } catch (LogicException) {
                $this->addToAssertionCount(1);
            }
        });
    }

    public function test_idempotency_key_prevents_double_counting_stock(): void
    {
        $organization = Organization::factory()->create();
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $this->enableRetailInventory($organization, $owner);

        $product = $this->createProductFor($organization, ['name' => 'Mouthwash']);

        $first = $this->actingAs($owner)
            ->postJson(route('workspace.inventory.movements.store', $product), [
                'type' => InventoryMovement::TYPE_STOCK_IN,
                'quantity' => 8,
                'idempotency_key' => 'sync-key-12345',
                'notes' => 'Delivery #1',
            ])
            ->assertCreated()
            ->assertJsonPath('product.stockOnHand', 8);

        $second = $this->actingAs($owner)
            ->postJson(route('workspace.inventory.movements.store', $product), [
                'type' => InventoryMovement::TYPE_STOCK_IN,
                'quantity' => 8,
                'idempotency_key' => 'sync-key-12345',
                'notes' => 'Retry of delivery #1',
            ])
            ->assertCreated()
            ->assertJsonPath('product.stockOnHand', 8);

        $this->assertSame($first->json('movement.id'), $second->json('movement.id'));

        app(OrganizationContext::class)->run($organization->id, function () use ($product): void {
            $this->assertSame(1, InventoryMovement::query()->where('product_id', $product->id)->count());
            $this->assertSame(8, Product::query()->findOrFail($product->id)->stock_on_hand);
        });
    }

    public function test_sku_and_barcode_uniqueness_is_per_org_allows_blanks_and_frees_on_archive(): void
    {
        $orgA = Organization::factory()->create();
        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create();
        $this->enableRetailInventory($orgA, $ownerA);

        $orgB = Organization::factory()->create();
        $ownerB = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create();
        $this->enableRetailInventory($orgB, $ownerB);

        // Org A creates product with SKU & barcode
        $productA = $this->actingAs($ownerA)
            ->postJson(route('workspace.inventory.store'), [
                'name' => 'Org A Item',
                'sku' => 'SKU-001',
                'barcode' => '4800123456789',
                'selling_price' => '100.00',
            ])
            ->assertCreated();

        // Org B can reuse identical SKU & barcode
        $this->actingAs($ownerB)
            ->postJson(route('workspace.inventory.store'), [
                'name' => 'Org B Item',
                'sku' => 'SKU-001',
                'barcode' => '4800123456789',
                'selling_price' => '120.00',
            ])
            ->assertCreated();

        // Duplicate SKU & barcode inside Org A -> 422
        $this->actingAs($ownerA)
            ->postJson(route('workspace.inventory.store'), [
                'name' => 'Org A Duplicate',
                'sku' => 'SKU-001',
                'barcode' => '4800123456789',
                'selling_price' => '100.00',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['sku', 'barcode']);

        // Multiple blank/null SKU & barcode allowed inside Org A
        $this->actingAs($ownerA)
            ->postJson(route('workspace.inventory.store'), [
                'name' => 'No Code Item 1',
                'sku' => '   ',
                'barcode' => '',
                'selling_price' => '50.00',
            ])
            ->assertCreated();

        $this->actingAs($ownerA)
            ->postJson(route('workspace.inventory.store'), [
                'name' => 'No Code Item 2',
                'sku' => null,
                'barcode' => null,
                'selling_price' => '60.00',
            ])
            ->assertCreated();

        // Archiving frees the SKU & barcode in Org A
        $productAId = (string) $productA->json('product.id');
        $this->actingAs($ownerA)
            ->deleteJson(route('workspace.inventory.destroy', $productAId))
            ->assertOk();

        $this->actingAs($ownerA)
            ->postJson(route('workspace.inventory.store'), [
                'name' => 'Replacement Item',
                'sku' => 'SKU-001',
                'barcode' => '4800123456789',
                'selling_price' => '110.00',
            ])
            ->assertCreated();
    }

    public function test_cross_tenant_isolation_and_staff_role_boundaries(): void
    {
        $orgA = Organization::factory()->create();
        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create();
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();
        $this->enableRetailInventory($orgA, $ownerA);

        $orgB = Organization::factory()->create();
        $ownerB = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create();
        $this->enableRetailInventory($orgB, $ownerB);

        $productA = $this->createProductFor($orgA, [
            'name' => 'Secret Lotion',
            'cost_price_centavos' => 20000,
            'selling_price_centavos' => 50000,
        ]);

        // Cross-tenant access -> 404
        $this->actingAs($ownerB)
            ->getJson(route('workspace.inventory.preview', $productA->id))
            ->assertNotFound();
        $this->actingAs($ownerB)
            ->patchJson(route('workspace.inventory.update', $productA->id), ['name' => 'Hacked'])
            ->assertNotFound();
        $this->actingAs($ownerB)
            ->deleteJson(route('workspace.inventory.destroy', $productA->id))
            ->assertNotFound();
        $this->actingAs($ownerB)
            ->postJson(route('workspace.inventory.movements.store', $productA->id), [
                'type' => InventoryMovement::TYPE_STOCK_IN,
                'quantity' => 5,
            ])
            ->assertNotFound();

        // Staff can view index with cost masked
        $this->actingAs($staffA)
            ->get(route('workspace.inventory.index'))
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page) => $page
                ->component('workspace/inventory/index')
                ->where('canManage', false)
                ->where('kpis.costValueCentavos', null)
                ->where('products.data.0.costPriceCentavos', null));

        // Staff can preview (cost masked) and record stock movements
        $this->actingAs($staffA)
            ->getJson(route('workspace.inventory.preview', $productA->id))
            ->assertOk()
            ->assertJsonPath('product.costPriceCentavos', null);

        $this->actingAs($staffA)
            ->postJson(route('workspace.inventory.movements.store', $productA->id), [
                'type' => InventoryMovement::TYPE_STOCK_IN,
                'quantity' => 5,
            ])
            ->assertCreated()
            ->assertJsonPath('product.stockOnHand', 5)
            ->assertJsonPath('product.costPriceCentavos', null);

        // Staff cannot create, update, or archive products
        $this->actingAs($staffA)
            ->postJson(route('workspace.inventory.store'), [
                'name' => 'Unauthorized Item',
                'selling_price' => '100.00',
            ])
            ->assertForbidden();

        $this->actingAs($staffA)
            ->patchJson(route('workspace.inventory.update', $productA->id), [
                'name' => 'Renamed by Staff',
            ])
            ->assertForbidden();

        $this->actingAs($staffA)
            ->deleteJson(route('workspace.inventory.destroy', $productA->id))
            ->assertForbidden();
    }

    public function test_optional_product_image_upload_stream_replace_remove_and_security(): void
    {
        Storage::fake('local');

        $orgA = Organization::factory()->create();
        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create();
        $this->enableRetailInventory($orgA, $ownerA);

        $orgB = Organization::factory()->create();
        $ownerB = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create();
        $this->enableRetailInventory($orgB, $ownerB);

        // Reject SVG upload (XSS / disallowed MIME)
        $svg = UploadedFile::fake()->createWithContent(
            'evil.svg',
            '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
        );

        $this->actingAs($ownerA)
            ->post(route('workspace.inventory.store'), [
                'name' => 'Bad Image Item',
                'selling_price' => '100.00',
                'image' => $svg,
            ], ['Accept' => 'application/json'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('image');

        // Create product with optional PNG image
        $png = UploadedFile::fake()->image('serum.png', 600, 600);

        $created = $this->actingAs($ownerA)
            ->post(route('workspace.inventory.store'), [
                'name' => 'Hydrating Serum',
                'selling_price' => '450.00',
                'track_inventory' => '1',
                'image' => $png,
            ], ['Accept' => 'application/json'])
            ->assertCreated();

        $productId = (string) $created->json('product.id');
        $this->assertNotNull($created->json('product.imageUrl'));
        $this->assertNotNull($created->json('product.imageThumbUrl'));

        // Streams privately with nosniff header
        $streamRes = $this->actingAs($ownerA)
            ->get(route('workspace.inventory.image', ['product' => $productId, 'variant' => 'thumb']))
            ->assertOk();

        $this->assertSame('nosniff', $streamRes->headers->get('X-Content-Type-Options'));
        $this->assertStringContainsString('private', (string) $streamRes->headers->get('Cache-Control'));

        // Cross-tenant image access -> 404
        $this->actingAs($ownerB)
            ->get(route('workspace.inventory.image', $productId))
            ->assertNotFound();

        // Remove image via multipart PATCH
        $removed = $this->actingAs($ownerA)
            ->post(route('workspace.inventory.update', $productId), [
                '_method' => 'PATCH',
                'name' => 'Hydrating Serum',
                'selling_price' => '450.00',
                'remove_image' => '1',
            ], ['Accept' => 'application/json'])
            ->assertOk();

        $this->assertNull($removed->json('product.imageUrl'));
        $this->assertNull($removed->json('product.imageThumbUrl'));

        $this->actingAs($ownerA)
            ->get(route('workspace.inventory.image', $productId))
            ->assertNotFound();
    }
}
