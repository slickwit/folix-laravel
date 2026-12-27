<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table): void {
            $table->foreignUlid('counter_sale_id')
                ->nullable()
                ->after('service_record_id')
                ->constrained('counter_sales')
                ->nullOnDelete();

            $table->index(['organization_id', 'counter_sale_id'], 'payments_org_counter_sale_index');
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table): void {
            $table->dropIndex('payments_org_counter_sale_index');
            $table->dropConstrainedForeignId('counter_sale_id');
        });
    }
};
