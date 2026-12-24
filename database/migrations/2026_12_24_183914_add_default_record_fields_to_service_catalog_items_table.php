<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('service_catalog_items', function (Blueprint $table): void {
            $table->string('default_summary', 255)->nullable()->after('description');
            $table->text('default_detailed_notes')->nullable()->after('default_summary');
            $table->unsignedSmallInteger('default_follow_up_days')->nullable()->after('default_detailed_notes');
            $table->string('default_follow_up_note', 255)->nullable()->after('default_follow_up_days');
        });
    }

    public function down(): void
    {
        Schema::table('service_catalog_items', function (Blueprint $table): void {
            $table->dropColumn([
                'default_summary',
                'default_detailed_notes',
                'default_follow_up_days',
                'default_follow_up_note',
            ]);
        });
    }
};
