<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('communication_logs', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')
                ->nullable()
                ->constrained('organizations')
                ->nullOnDelete();
            $table->foreignUlid('client_id')
                ->nullable()
                ->constrained('clients')
                ->nullOnDelete();
            $table->foreignId('triggered_by_user_id')
                ->nullable()
                ->constrained('users')
                ->nullOnDelete();
            $table->ulid('resent_from_id')->nullable();

            $table->string('channel', 32)->default('email')->index();
            $table->string('category', 32)->default('general')->index();
            $table->string('template_key', 120)->nullable()->index();
            $table->string('status', 24)->default('sent')->index();

            $table->string('recipient_name', 160)->nullable();
            $table->string('recipient_address', 255)->index();
            $table->string('from_address', 255)->nullable();
            $table->string('reply_to_address', 255)->nullable();

            $table->string('subject', 255);
            $table->string('excerpt', 240)->nullable();
            $table->longText('html_body')->nullable();
            $table->longText('text_body')->nullable();
            $table->boolean('is_sensitive')->default(false);

            $table->string('mailer', 60)->nullable();
            $table->string('provider_message_id', 255)->nullable();
            $table->text('error_message')->nullable();
            $table->json('metadata')->nullable();

            $table->timestamp('sent_at')->nullable()->index();
            $table->timestamp('body_pruned_at')->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'sent_at']);
            $table->index(['organization_id', 'status']);
            $table->index(['organization_id', 'category']);
        });

        Schema::table('communication_logs', function (Blueprint $table) {
            $table->foreign('resent_from_id')
                ->references('id')
                ->on('communication_logs')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('communication_logs');
    }
};
