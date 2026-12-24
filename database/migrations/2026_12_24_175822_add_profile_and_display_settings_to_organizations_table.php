<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('organizations', function (Blueprint $table): void {
            $table->string('contact_email', 160)->nullable()->after('slogan');
            $table->string('address', 255)->nullable()->after('contact_email');
            $table->boolean('accepts_third_party_payers')->default(true)->after('default_currency');
            $table->json('display_settings')->nullable()->after('accepts_third_party_payers');
        });
    }

    public function down(): void
    {
        Schema::table('organizations', function (Blueprint $table): void {
            $table->dropColumn([
                'contact_email',
                'address',
                'accepts_third_party_payers',
                'display_settings',
            ]);
        });
    }
};
