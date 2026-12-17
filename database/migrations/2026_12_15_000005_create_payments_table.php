<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payments', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained()->cascadeOnDelete();
            $table->ulid('client_id');
            $table->ulid('service_record_id')->nullable();
            $table->bigInteger('amount_minor');
            $table->char('currency', 3);
            $table->string('method', 32);
            $table->string('status', 24)->default('pending');
            $table->string('provider_reference')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->foreign(['organization_id', 'client_id'])
                ->references(['organization_id', 'id'])
                ->on('clients');
            $table->foreign(['organization_id', 'service_record_id'])
                ->references(['organization_id', 'id'])
                ->on('service_records');
            $table->index(['organization_id', 'paid_at']);
            $table->index(['organization_id', 'client_id', 'created_at']);
            $table->index(['organization_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payments');
    }
};
