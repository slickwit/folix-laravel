<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $invalidPayment = DB::table('payments')
            ->where(function ($query) {
                $query->where('amount_minor', '<=', 0)
                    ->orWhereNotIn('status', ['pending', 'confirmed', 'failed', 'voided'])
                    ->orWhere(function ($query) {
                        $query->where('status', 'confirmed')->whereNull('paid_at');
                    });
            })->exists();

        $mismatchedClient = DB::table('payments')
            ->join('service_records', 'payments.service_record_id', '=', 'service_records.id')
            ->whereColumn('payments.client_id', '<>', 'service_records.client_id')
            ->exists();

        if ($invalidPayment || $mismatchedClient) {
            throw new RuntimeException('Resolve invalid payment amounts, states, dates, or service record clients before migrating.');
        }

        Schema::table('service_records', function (Blueprint $table) {
            $table->unique(['organization_id', 'client_id', 'id'], 'service_records_org_client_id_unique');
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->string('payer_type', 24)->nullable();
            $table->string('payer_name')->nullable();
            $table->ulid('replaces_payment_id')->nullable();
            $table->timestamp('voided_at')->nullable();
            $table->foreignId('voided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('voided_by_name')->nullable();
            $table->text('void_reason')->nullable();

            $table->unique(['organization_id', 'id'], 'payments_org_id_unique');
            $table->unique(['organization_id', 'replaces_payment_id'], 'payments_org_replaces_unique');
            $table->foreign(['organization_id', 'client_id', 'service_record_id'])
                ->references(['organization_id', 'client_id', 'id'])->on('service_records');
            $table->foreign(['organization_id', 'replaces_payment_id'])
                ->references(['organization_id', 'id'])->on('payments');
        });
    }

    public function down(): void
    {
        // Rolling back removes payer, void, and replacement history.
        Schema::table('payments', function (Blueprint $table) {
            $table->dropForeign(['organization_id', 'client_id', 'service_record_id']);
            $table->dropForeign(['organization_id', 'replaces_payment_id']);
            $table->dropForeign(['voided_by']);
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->dropUnique('payments_org_replaces_unique');
            $table->dropUnique('payments_org_id_unique');
            $table->dropColumn(['payer_type', 'payer_name', 'replaces_payment_id', 'voided_at', 'voided_by', 'voided_by_name', 'void_reason']);
        });

        Schema::table('service_records', function (Blueprint $table) {
            $table->dropUnique('service_records_org_client_id_unique');
        });
    }
};
