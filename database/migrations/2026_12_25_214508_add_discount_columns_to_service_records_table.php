<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('service_records', function (Blueprint $table): void {
            $table->unsignedBigInteger('gross_amount_minor')->nullable()->after('billed_amount_minor');
            $table->string('discount_type', 24)->default('none')->after('gross_amount_minor');
            $table->decimal('discount_value', 12, 2)->nullable()->after('discount_type');
            $table->unsignedBigInteger('vat_exempt_amount_minor')->default(0)->after('discount_value');
            $table->unsignedBigInteger('discount_amount_minor')->default(0)->after('vat_exempt_amount_minor');
            $table->boolean('is_vat_exempt_applied')->default(false)->after('discount_amount_minor');
            $table->string('discount_id_number', 64)->nullable()->after('is_vat_exempt_applied');
            $table->string('discount_reason', 120)->nullable()->after('discount_id_number');
        });

        DB::table('service_records')
            ->whereNotNull('billed_amount_minor')
            ->update([
                'gross_amount_minor' => DB::raw('billed_amount_minor'),
            ]);
    }

    public function down(): void
    {
        Schema::table('service_records', function (Blueprint $table): void {
            $table->dropColumn([
                'gross_amount_minor',
                'discount_type',
                'discount_value',
                'vat_exempt_amount_minor',
                'discount_amount_minor',
                'is_vat_exempt_applied',
                'discount_id_number',
                'discount_reason',
            ]);
        });
    }
};
