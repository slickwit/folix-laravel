<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('outreach_templates', function (Blueprint $table): void {
            $table->string('cta_label', 80)->nullable()->after('body_text');
        });

        Schema::table('outreach_campaigns', function (Blueprint $table): void {
            $table->string('cta_label', 80)->nullable()->after('body_text');
        });
    }

    public function down(): void
    {
        Schema::table('outreach_templates', function (Blueprint $table): void {
            $table->dropColumn('cta_label');
        });

        Schema::table('outreach_campaigns', function (Blueprint $table): void {
            $table->dropColumn('cta_label');
        });
    }
};
