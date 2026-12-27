<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('counter_sale_payments', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('counter_sale_id')->constrained('counter_sales')->cascadeOnDelete();
            $table->foreignUlid('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->string('method', 32);
            $table->unsignedBigInteger('amount_centavos');
            $table->unsignedBigInteger('tendered_centavos')->nullable();
            $table->unsignedBigInteger('change_centavos')->default(0);
            $table->string('reference_no', 120)->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'counter_sale_id'], 'counter_sale_payments_org_sale_index');
            $table->index(['organization_id', 'method'], 'counter_sale_payments_org_method_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('counter_sale_payments');
    }
};
