<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('service_records', function (Blueprint $table): void {
            $table->timestamp('summary_sent_at')->nullable()->after('follow_up_completed_at');
            $table->unsignedSmallInteger('summary_sent_count')->default(0)->after('summary_sent_at');
            $table->string('summary_last_channel', 32)->nullable()->after('summary_sent_count');
            $table->string('summary_last_recipient', 255)->nullable()->after('summary_last_channel');
        });
    }

    public function down(): void
    {
        Schema::table('service_records', function (Blueprint $table): void {
            $table->dropColumn([
                'summary_sent_at',
                'summary_sent_count',
                'summary_last_channel',
                'summary_last_recipient',
            ]);
        });
    }
};
