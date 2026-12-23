<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('appointments', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('client_id')->nullable()->constrained('clients')->nullOnDelete();
            $table->foreignUlid('service_catalog_item_id')->nullable()->constrained('service_catalog_items')->nullOnDelete();
            $table->foreignUlid('service_record_id')->nullable()->constrained('service_records')->nullOnDelete();
            $table->string('client_name');
            $table->string('client_phone', 40)->nullable();
            $table->string('title');
            $table->timestamp('scheduled_start_at');
            $table->timestamp('scheduled_end_at');
            $table->string('booking_type', 24)->default('scheduled');
            $table->string('status', 24)->default('scheduled');
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'scheduled_start_at', 'status'], 'appointments_org_start_status_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('appointments');
    }
};
