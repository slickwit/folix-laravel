<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('online_booking_settings', function (Blueprint $table): void {
            $table->boolean('notify_missed_bookings')->default(true)->after('allow_overlapping_bookings');
            $table->unsignedSmallInteger('missed_grace_minutes')->default(30)->after('notify_missed_bookings');
        });

        Schema::table('online_booking_requests', function (Blueprint $table): void {
            $table->timestamp('expired_at')->nullable()->after('handled_at');
            $table->timestamp('missed_notified_at')->nullable()->index()->after('expired_at');
        });
    }

    public function down(): void
    {
        Schema::table('online_booking_requests', function (Blueprint $table): void {
            $table->dropIndex(['missed_notified_at']);
            $table->dropColumn(['expired_at', 'missed_notified_at']);
        });

        Schema::table('online_booking_settings', function (Blueprint $table): void {
            $table->dropColumn(['notify_missed_bookings', 'missed_grace_minutes']);
        });
    }
};
