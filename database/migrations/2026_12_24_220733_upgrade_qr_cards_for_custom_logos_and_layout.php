<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('qr_cards', function (Blueprint $table): void {
            $table->string('title', 120)->nullable()->change();
            $table->string('badge_label', 40)->nullable()->after('title');
            $table->boolean('show_badge')->default(true)->after('badge_label');
            $table->boolean('show_accent_bar')->default(true)->after('show_badge');
            $table->string('logo_source', 24)->default('organization')->after('logo_position');
        });
    }

    public function down(): void
    {
        Schema::table('qr_cards', function (Blueprint $table): void {
            $table->dropColumn(['badge_label', 'show_badge', 'show_accent_bar', 'logo_source']);
            $table->string('title', 120)->nullable(false)->change();
        });
    }
};
