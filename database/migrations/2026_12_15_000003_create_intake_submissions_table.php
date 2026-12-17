<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('intake_submissions', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained()->cascadeOnDelete();
            $table->ulid('intake_form_id');
            $table->ulid('client_id')->nullable();
            $table->json('answers');
            $table->json('consent_snapshot')->nullable();
            $table->string('signature_path')->nullable();
            $table->timestamp('submitted_at')->useCurrent();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->unique(['organization_id', 'id']);
            $table->foreign(['organization_id', 'intake_form_id'])
                ->references(['organization_id', 'id'])
                ->on('intake_forms')
                ->cascadeOnDelete();
            $table->foreign(['organization_id', 'client_id'])
                ->references(['organization_id', 'id'])
                ->on('clients');
            $table->index(['organization_id', 'submitted_at']);
            $table->index(['organization_id', 'client_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('intake_submissions');
    }
};
