<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('service_catalog_items', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('category', 80)->nullable();
            $table->text('description')->nullable();
            $table->bigInteger('default_price_minor');
            $table->unsignedSmallInteger('default_duration_minutes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->unique(['organization_id', 'id']);
            $table->index(['organization_id', 'is_active', 'name'], 'service_catalog_items_org_active_name_idx');
        });

        Schema::table('service_records', function (Blueprint $table) {
            $table->foreignUlid('service_catalog_item_id')
                ->nullable()
                ->after('client_id')
                ->constrained('service_catalog_items')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('service_records', function (Blueprint $table) {
            $table->dropConstrainedForeignId('service_catalog_item_id');
        });

        Schema::dropIfExists('service_catalog_items');
    }
};
