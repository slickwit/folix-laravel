<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('qr_cards', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained('organizations')->cascadeOnDelete();
            $table->string('type', 32);
            $table->string('title', 120);
            $table->string('subtitle', 255)->nullable();
            $table->string('footer_note', 255)->nullable();
            $table->text('payload')->nullable();
            $table->string('wifi_ssid', 120)->nullable();
            $table->string('wifi_password', 120)->nullable();
            $table->string('wifi_security', 16)->nullable();
            $table->string('logo_position', 32)->default('top_center');
            $table->string('accent_color', 16)->default('#0f766e');
            $table->string('print_size', 16)->default('a6');
            $table->boolean('show_org_name')->default(true);
            $table->boolean('show_slogan')->default(true);
            $table->boolean('show_phone')->default(true);
            $table->boolean('is_default_intake')->default(false);
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();

            $table->index(['organization_id', 'sort_order', 'created_at'], 'qr_cards_org_sort_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('qr_cards');
    }
};
