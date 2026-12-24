<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('organizations', function (Blueprint $table): void {
            $table->string('plan_tier', 32)->default('free_trial')->after('onboarding_completed_at');
            $table->string('subscription_status', 32)->default('pending_trial')->after('plan_tier');
            $table->unsignedSmallInteger('trial_duration_days')->default(30)->after('subscription_status');
            $table->timestamp('trial_started_at')->nullable()->after('trial_duration_days');
            $table->timestamp('trial_ends_at')->nullable()->after('trial_started_at');
            $table->timestamp('subscription_ends_at')->nullable()->after('trial_ends_at');

            $table->index(['subscription_status', 'trial_ends_at'], 'organizations_subscription_status_idx');
        });

        DB::table('organizations')
            ->whereNotNull('onboarding_completed_at')
            ->update([
                'plan_tier' => 'pilot',
                'subscription_status' => 'active',
            ]);

        DB::table('organizations')
            ->whereNull('onboarding_completed_at')
            ->update([
                'plan_tier' => 'free_trial',
                'subscription_status' => 'pending_trial',
            ]);
    }

    public function down(): void
    {
        Schema::table('organizations', function (Blueprint $table): void {
            $table->dropIndex('organizations_subscription_status_idx');
            $table->dropColumn([
                'plan_tier',
                'subscription_status',
                'trial_duration_days',
                'trial_started_at',
                'trial_ends_at',
                'subscription_ends_at',
            ]);
        });
    }
};
