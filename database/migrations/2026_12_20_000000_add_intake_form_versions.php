<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('intake_form_versions', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('organization_id')->constrained()->cascadeOnDelete();
            $table->ulid('intake_form_id');
            $table->unsignedInteger('version_number');
            $table->string('name');
            $table->json('definition');
            $table->json('consent_config')->nullable();
            $table->timestamp('published_at');
            $table->timestamp('created_at')->useCurrent();

            $table->foreign(['organization_id', 'intake_form_id'], 'form_versions_form_fk')
                ->references(['organization_id', 'id'])->on('intake_forms')->cascadeOnDelete();
            $table->unique(['intake_form_id', 'version_number']);
            $table->unique(['intake_form_id', 'id']);
        });

        // Preserve the current published definition for future submissions. Earlier
        // submissions have no reliable version information and remain unversioned.
        DB::table('intake_forms')
            ->where(function ($query) {
                $query->where('status', 'published')->orWhereNotNull('published_at');
            })
            ->chunkById(100, function ($forms) {
                foreach ($forms as $form) {
                    DB::table('intake_form_versions')->insert([
                        'id' => (string) Str::ulid(),
                        'organization_id' => $form->organization_id,
                        'intake_form_id' => $form->id,
                        'version_number' => 1,
                        'name' => $form->name,
                        'definition' => $form->definition,
                        'consent_config' => $form->consent_config,
                        'published_at' => $form->published_at ?? now(),
                        'created_at' => now(),
                    ]);
                }
            });

        Schema::table('intake_submissions', function (Blueprint $table) {
            $table->ulid('form_version_id')->nullable();
            $table->string('signer_name')->nullable();
            $table->string('signer_relationship', 64)->nullable();
            $table->timestamp('consented_at')->nullable();

            $table->foreign(['intake_form_id', 'form_version_id'])
                ->references(['intake_form_id', 'id'])->on('intake_form_versions');
        });
    }

    public function down(): void
    {
        // Rolling back removes published version history and signer details.
        Schema::table('intake_submissions', function (Blueprint $table) {
            $table->dropForeign(['intake_form_id', 'form_version_id']);
        });

        Schema::table('intake_submissions', function (Blueprint $table) {
            $table->dropColumn(['form_version_id', 'signer_name', 'signer_relationship', 'consented_at']);
        });

        Schema::dropIfExists('intake_form_versions');
    }
};
