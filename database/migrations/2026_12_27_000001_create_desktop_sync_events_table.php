<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('desktop_sync_events', function (Blueprint $table): void {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->uuid('device_id');
            $table->string('idempotency_key', 100);
            $table->string('entity_type', 40);
            $table->string('entity_id', 64);
            $table->string('server_entity_id', 36)->nullable();
            $table->string('action', 40);
            $table->string('status', 24);
            $table->json('response_json');
            $table->timestamp('processed_at');
            $table->timestamps();

            $table->unique(['organization_id', 'idempotency_key'], 'desktop_sync_events_org_idem_unique');
            $table->index(['organization_id', 'entity_type', 'entity_id'], 'desktop_sync_events_org_entity_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('desktop_sync_events');
    }
};
