<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('counter_sale_items', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('counter_sale_id')->constrained('counter_sales')->cascadeOnDelete();
            $table->foreignUlid('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->string('item_type', 24);
            $table->foreignUlid('product_id')->nullable()->constrained('products')->restrictOnDelete();
            $table->foreignUlid('service_record_id')->nullable()->constrained('service_records')->restrictOnDelete();
            $table->string('description', 255);
            $table->string('sku_snapshot', 64)->nullable();
            $table->string('unit_snapshot', 16)->nullable();
            $table->unsignedInteger('quantity')->default(1);
            $table->unsignedBigInteger('unit_price_centavos');
            $table->unsignedBigInteger('unit_cost_centavos')->default(0);
            $table->unsignedBigInteger('line_total_centavos');
            $table->timestamps();

            $table->index(['organization_id', 'counter_sale_id'], 'counter_sale_items_org_sale_index');
            $table->index(['organization_id', 'product_id'], 'counter_sale_items_org_product_index');
            $table->index(['organization_id', 'service_record_id'], 'counter_sale_items_org_service_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('counter_sale_items');
    }
};
