<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('inventory_movements', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignUlid('product_id')->constrained('products')->restrictOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('idempotency_key', 100)->nullable();
            $table->string('type', 32);
            $table->integer('quantity_delta');
            $table->integer('balance_after');
            $table->unsignedBigInteger('unit_cost_centavos')->nullable();
            $table->string('reference_type', 64)->nullable();
            $table->string('reference_id', 64)->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('occurred_at');
            $table->timestamps();

            $table->index(['product_id', 'occurred_at'], 'inventory_movements_product_time_index');
            $table->index(['organization_id', 'occurred_at'], 'inventory_movements_org_time_index');
            $table->index(['reference_type', 'reference_id'], 'inventory_movements_reference_index');
            // NULL keys never collide, so only keyed (idempotent) movements are deduplicated per organization.
            $table->unique(['organization_id', 'idempotency_key'], 'inventory_movements_org_idempotency_unique');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE inventory_movements ADD CONSTRAINT inventory_movements_delta_nonzero CHECK (quantity_delta <> 0)');
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('inventory_movements');
    }
};
