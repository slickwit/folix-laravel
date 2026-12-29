<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('outreach_senders', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->string('label', 120);
            $table->string('from_name', 120);
            $table->string('from_email', 190);
            $table->string('reply_to_email', 190)->nullable();
            $table->string('mailer_mode', 24)->default('default_smtp');
            $table->string('smtp_host', 190)->nullable();
            $table->unsignedInteger('smtp_port')->nullable();
            $table->string('smtp_encryption', 16)->nullable();
            $table->string('smtp_username', 190)->nullable();
            $table->text('smtp_password')->nullable();
            $table->unsignedInteger('daily_limit')->default(30);
            $table->boolean('is_default')->default(false);
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->index(['is_active', 'is_default']);
        });

        Schema::create('outreach_templates', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->string('name', 120);
            $table->string('category', 24)->default('custom');
            $table->string('subject', 200);
            $table->text('body_text');
            $table->boolean('is_default')->default(false);
            $table->timestamps();

            $table->index('category');
        });

        Schema::create('suppressed_emails', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->string('email', 190)->unique();
            $table->string('reason', 32)->default('manual');
            $table->string('notes', 500)->nullable();
            $table->timestamps();
        });

        Schema::create('outreach_campaigns', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('sender_id')->constrained('outreach_senders')->restrictOnDelete();
            $table->foreignUlid('template_id')->nullable()->constrained('outreach_templates')->nullOnDelete();
            $table->string('batch_id', 64)->nullable()->index();
            $table->string('name', 160);
            $table->string('subject', 200);
            $table->text('body_text');
            $table->unsignedSmallInteger('delay_seconds')->default(45);
            $table->string('status', 24)->default('draft')->index();
            $table->unsignedInteger('total_count')->default(0);
            $table->unsignedInteger('sent_count')->default(0);
            $table->unsignedInteger('failed_count')->default(0);
            $table->unsignedInteger('skipped_count')->default(0);
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
        });

        Schema::create('outreach_recipients', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('campaign_id')->constrained('outreach_campaigns')->cascadeOnDelete();
            $table->string('email', 190)->index();
            $table->string('business_name', 160)->nullable();
            $table->string('city', 120)->nullable();
            $table->string('status', 24)->default('pending');
            $table->string('skip_reason', 40)->nullable();
            $table->string('error_message', 500)->nullable();
            $table->timestamp('sent_at')->nullable()->index();
            $table->timestamps();

            $table->index(['campaign_id', 'status']);
            $table->index(['email', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('outreach_recipients');
        Schema::dropIfExists('outreach_campaigns');
        Schema::dropIfExists('suppressed_emails');
        Schema::dropIfExists('outreach_templates');
        Schema::dropIfExists('outreach_senders');
    }
};
