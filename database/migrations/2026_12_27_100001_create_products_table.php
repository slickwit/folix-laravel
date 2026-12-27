<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('products', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->string('name', 255);
            $table->string('sku', 64)->nullable();
            $table->string('barcode', 64)->nullable();
            $table->string('category', 80)->nullable();
            $table->string('unit', 16)->default('pcs');
            $table->unsignedBigInteger('cost_price_centavos')->default(0);
            $table->unsignedBigInteger('selling_price_centavos')->default(0);
            $table->boolean('track_inventory')->default(true);
            $table->integer('stock_on_hand')->default(0);
            $table->unsignedInteger('low_stock_threshold')->default(5);
            $table->boolean('is_active')->default(true);
            $table->text('notes')->nullable();
            $table->softDeletes();
            $table->timestamps();

            $table->index(['organization_id', 'is_active', 'name'], 'products_org_active_name_index');
            $table->index(['organization_id', 'category'], 'products_org_category_index');
        });

        // Partial unique indexes: per-organization uniqueness for live (non-archived) products only.
        // NULL / blank SKU or barcode never collide, and soft-deleted rows free their codes for reuse.
        DB::statement('CREATE UNIQUE INDEX products_org_sku_unique ON products (organization_id, sku) WHERE sku IS NOT NULL AND deleted_at IS NULL');
        DB::statement('CREATE UNIQUE INDEX products_org_barcode_unique ON products (organization_id, barcode) WHERE barcode IS NOT NULL AND deleted_at IS NULL');
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
