<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('clients', function (Blueprint $table) {
            $table->timestamp('archived_at')->nullable();
            $table->index(['organization_id', 'archived_at']);
        });

        Schema::create('intake_submission_link_changes', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained()->cascadeOnDelete();
            $table->ulid('intake_submission_id');
            $table->ulid('previous_client_id')->nullable();
            $table->ulid('client_id');
            $table->foreignId('changed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('changed_by_name');
            $table->timestamp('changed_at')->useCurrent();

            $table->foreign(['organization_id', 'intake_submission_id'], 'link_changes_submission_fk')
                ->references(['organization_id', 'id'])->on('intake_submissions')->cascadeOnDelete();
            $table->foreign(['organization_id', 'previous_client_id'], 'link_changes_previous_client_fk')
                ->references(['organization_id', 'id'])->on('clients');
            $table->foreign(['organization_id', 'client_id'], 'link_changes_client_fk')
                ->references(['organization_id', 'id'])->on('clients');
            $table->index(['organization_id', 'intake_submission_id', 'changed_at'], 'link_changes_lookup');
        });

        Schema::create('service_record_revisions', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained()->cascadeOnDelete();
            $table->ulid('service_record_id');
            $table->json('previous_values');
            $table->foreignId('changed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('changed_by_name');
            $table->timestamp('changed_at')->useCurrent();

            $table->foreign(['organization_id', 'service_record_id'], 'revisions_service_record_fk')
                ->references(['organization_id', 'id'])->on('service_records')->cascadeOnDelete();
            $table->index(['organization_id', 'service_record_id', 'changed_at'], 'revisions_lookup');
        });
    }

    public function down(): void
    {
        // Rolling back removes correction history and archive dates.
        Schema::dropIfExists('service_record_revisions');
        Schema::dropIfExists('intake_submission_link_changes');

        Schema::table('clients', function (Blueprint $table) {
            $table->dropIndex(['organization_id', 'archived_at']);
            $table->dropColumn('archived_at');
        });
    }
};
