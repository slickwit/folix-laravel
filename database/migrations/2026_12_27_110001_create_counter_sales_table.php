<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('counter_sales', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignUlid('client_id')->nullable()->constrained('clients')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('idempotency_key', 100)->nullable();
            $table->string('slip_number', 32);
            $table->string('status', 20)->default('completed');

            $table->unsignedBigInteger('retail_gross_centavos')->default(0);
            $table->unsignedBigInteger('retail_vat_exempt_centavos')->default(0);
            $table->unsignedBigInteger('retail_discount_centavos')->default(0);
            $table->unsignedBigInteger('retail_net_centavos')->default(0);
            $table->unsignedBigInteger('service_settlement_centavos')->default(0);
            $table->unsignedBigInteger('grand_total_centavos')->default(0);
            $table->unsignedBigInteger('total_paid_centavos')->default(0);
            $table->unsignedBigInteger('change_centavos')->default(0);

            $table->string('discount_type', 32)->default('none');
            $table->decimal('discount_value', 10, 2)->nullable();
            $table->string('osca_pwd_id', 64)->nullable();
            $table->string('tax_status_snapshot', 16)->default('non_vat');

            $table->text('notes')->nullable();
            $table->timestamp('completed_at');
            $table->timestamp('voided_at')->nullable();
            $table->foreignId('voided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('void_reason')->nullable();
            $table->timestamps();

            $table->unique(['organization_id', 'slip_number'], 'counter_sales_org_slip_unique');
            $table->unique(['organization_id', 'idempotency_key'], 'counter_sales_org_idempotency_unique');
            $table->index(['organization_id', 'status', 'completed_at'], 'counter_sales_org_status_time_index');
            $table->index(['organization_id', 'client_id'], 'counter_sales_org_client_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('counter_sales');
    }
};
