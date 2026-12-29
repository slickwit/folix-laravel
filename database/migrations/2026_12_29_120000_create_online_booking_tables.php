<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('online_booking_settings', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->unique()->constrained('organizations')->cascadeOnDelete();
            $table->boolean('is_enabled')->default(false);
            $table->string('slug', 60)->unique();
            $table->string('booking_mode', 20)->default('request');
            $table->string('headline', 140)->nullable();
            $table->text('welcome_message')->nullable();
            $table->string('accent_color', 16)->default('#059669');
            $table->json('weekly_hours');
            $table->json('blocked_dates')->nullable();
            $table->unsignedSmallInteger('slot_interval_minutes')->default(30);
            $table->unsignedSmallInteger('default_duration_minutes')->default(30);
            $table->unsignedSmallInteger('buffer_minutes')->default(0);
            $table->unsignedSmallInteger('max_concurrent_bookings')->default(1);
            $table->unsignedSmallInteger('min_lead_time_minutes')->default(120);
            $table->unsignedSmallInteger('max_advance_days')->default(30);
            $table->boolean('show_prices')->default(true);
            $table->boolean('require_email')->default(false);
            $table->boolean('link_intake_form')->default(true);
            $table->string('notification_email', 190)->nullable();
            $table->text('custom_reply_template')->nullable();
            $table->text('confirmation_note')->nullable();
            $table->timestamps();
        });

        Schema::create('online_booking_requests', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->string('reference_code', 24)->unique();
            $table->string('idempotency_key', 100)->nullable();
            $table->foreignUlid('service_id')->nullable()->constrained('service_catalog_items')->nullOnDelete();
            $table->string('service_name_snapshot', 160);
            $table->unsignedBigInteger('service_price_minor')->nullable();
            $table->unsignedSmallInteger('duration_minutes');
            $table->foreignUlid('appointment_id')->nullable()->constrained('appointments')->nullOnDelete();
            $table->string('client_name', 160);
            $table->string('client_phone', 40);
            $table->string('client_email', 190)->nullable();
            $table->text('client_notes')->nullable();
            $table->timestamp('requested_start_at');
            $table->timestamp('requested_end_at');
            $table->string('status', 24)->default('pending')->index();
            $table->text('staff_note')->nullable();
            $table->string('source_channel', 32)->nullable();
            $table->foreignId('handled_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('handled_at')->nullable();
            $table->timestamps();

            $table->unique(['organization_id', 'idempotency_key'], 'obr_org_idempotency_unique');
            $table->index(['organization_id', 'status', 'requested_start_at'], 'obr_org_status_start_idx');
        });

        Schema::table('service_catalog_items', function (Blueprint $table): void {
            $table->boolean('is_bookable_online')->default(true)->after('is_active');
            $table->unsignedSmallInteger('booking_duration_minutes')->nullable()->after('is_bookable_online');
        });

        Schema::table('appointments', function (Blueprint $table): void {
            $table->string('source', 32)->nullable()->after('booking_type');
        });
    }

    public function down(): void
    {
        Schema::table('appointments', function (Blueprint $table): void {
            $table->dropColumn('source');
        });

        Schema::table('service_catalog_items', function (Blueprint $table): void {
            $table->dropColumn(['is_bookable_online', 'booking_duration_minutes']);
        });

        Schema::dropIfExists('online_booking_requests');
        Schema::dropIfExists('online_booking_settings');
    }
};
