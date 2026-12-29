<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('online_booking_settings', function (Blueprint $table): void {
            $table->boolean('allow_overlapping_bookings')->default(false)->after('buffer_minutes');
        });
    }

    public function down(): void
    {
        Schema::table('online_booking_settings', function (Blueprint $table): void {
            $table->dropColumn('allow_overlapping_bookings');
        });
    }
};
