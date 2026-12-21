<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('service_records', function (Blueprint $table): void {
            $table->date('next_follow_up_at')->nullable()->after('occurred_at');
            $table->text('follow_up_note')->nullable()->after('next_follow_up_at');
            $table->timestamp('follow_up_completed_at')->nullable()->after('follow_up_note');

            $table->index(
                ['organization_id', 'follow_up_completed_at', 'next_follow_up_at'],
                'service_records_follow_up_idx',
            );
        });
    }

    public function down(): void
    {
        Schema::table('service_records', function (Blueprint $table): void {
            $table->dropIndex('service_records_follow_up_idx');
            $table->dropColumn(['next_follow_up_at', 'follow_up_note', 'follow_up_completed_at']);
        });
    }
};
