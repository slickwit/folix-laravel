<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('appointments', function (Blueprint $table): void {
            $table->foreignId('assigned_user_id')
                ->nullable()
                ->after('service_record_id')
                ->constrained('users')
                ->nullOnDelete();

            $table->index(['organization_id', 'assigned_user_id'], 'appointments_org_assigned_user_idx');
        });

        Schema::table('service_records', function (Blueprint $table): void {
            $table->foreignId('assigned_user_id')
                ->nullable()
                ->after('recorded_by')
                ->constrained('users')
                ->nullOnDelete();

            $table->index(['organization_id', 'assigned_user_id'], 'service_records_org_assigned_user_idx');
        });
    }

    public function down(): void
    {
        Schema::table('appointments', function (Blueprint $table): void {
            $table->dropIndex('appointments_org_assigned_user_idx');
            $table->dropConstrainedForeignId('assigned_user_id');
        });

        Schema::table('service_records', function (Blueprint $table): void {
            $table->dropIndex('service_records_org_assigned_user_idx');
            $table->dropConstrainedForeignId('assigned_user_id');
        });
    }
};
