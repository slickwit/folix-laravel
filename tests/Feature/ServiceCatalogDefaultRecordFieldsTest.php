<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Services\CsvImportService;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ServiceCatalogDefaultRecordFieldsTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_create_and_update_catalog_default_record_fields_and_staff_is_forbidden(): void
    {
        $organization = Organization::factory()->create(['default_currency' => 'PHP']);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create();

        // Staff forbidden
        $this->actingAs($staff)
            ->post(route('workspace.service-catalog.store'), [
                'name' => 'Cleaning',
                'default_price' => '1200.00',
                'default_summary' => 'Unauthorized',
            ])
            ->assertForbidden();

        // Invalid default_follow_up_days rejected
        foreach ([0, 9999] as $invalidDays) {
            $this->actingAs($owner)
                ->post(route('workspace.service-catalog.store'), [
                    'name' => 'Cleaning',
                    'default_price' => '1200.00',
                    'default_follow_up_days' => $invalidDays,
                ])
                ->assertSessionHasErrors('default_follow_up_days');
        }

        // Owner creates item with defaults
        $this->actingAs($owner)
            ->post(route('workspace.service-catalog.store'), [
                'name' => 'Oral Prophylaxis',
                'category' => 'Preventive',
                'default_price' => '1200.00',
                'default_duration_minutes' => 45,
                'default_summary' => 'Routine cleaning completed',
                'default_detailed_notes' => 'Scaling and polishing performed across all quadrants.',
                'default_follow_up_days' => 180,
                'default_follow_up_note' => 'Schedule 6-month recall visit',
            ])
            ->assertRedirect();

        $item = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): ServiceCatalogItem => ServiceCatalogItem::query()->firstOrFail(),
        );

        $this->assertSame('Routine cleaning completed', $item->default_summary);
        $this->assertSame('Scaling and polishing performed across all quadrants.', $item->default_detailed_notes);
        $this->assertSame(180, $item->default_follow_up_days);
        $this->assertSame('Schedule 6-month recall visit', $item->default_follow_up_note);

        // Owner updates defaults
        $this->actingAs($owner)
            ->patch(route('workspace.service-catalog.update', $item), [
                'name' => 'Oral Prophylaxis',
                'category' => 'Preventive',
                'default_price' => '1500.00',
                'default_duration_minutes' => 60,
                'default_summary' => 'Deep cleaning completed',
                'default_detailed_notes' => 'Updated note template.',
                'default_follow_up_days' => 90,
                'default_follow_up_note' => 'Re-evaluate gum health',
            ])
            ->assertRedirect();

        $fresh = $item->fresh();
        $this->assertNotNull($fresh);
        $this->assertSame('Deep cleaning completed', $fresh->default_summary);
        $this->assertSame('Updated note template.', $fresh->default_detailed_notes);
        $this->assertSame(90, $fresh->default_follow_up_days);
        $this->assertSame('Re-evaluate gum health', $fresh->default_follow_up_note);

        // Client profile passes catalog defaults without lazy-loading errors
        $client = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): Client => Client::factory()->create(['display_name' => 'Maria Santos']),
        );

        $this->actingAs($owner)
            ->get(route('workspace.clients.show', $client))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/clients/show')
                    ->where('serviceCatalogItems.0.defaultSummary', 'Deep cleaning completed')
                    ->where('serviceCatalogItems.0.defaultDetailedNotes', 'Updated note template.')
                    ->where('serviceCatalogItems.0.defaultFollowUpDays', 90)
                    ->where('serviceCatalogItems.0.defaultFollowUpNote', 'Re-evaluate gum health'),
            );
    }

    public function test_service_catalog_csv_import_works_with_and_without_optional_default_columns(): void
    {
        $organization = Organization::factory()->create(['default_currency' => 'PHP']);
        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $importer = app(CsvImportService::class);

        // Legacy CSV without default columns
        $legacyCsv = "name,category,default_price,default_duration_minutes,description\n"
            ."Basic Checkup,Consultation,500.00,30,Quick exam\n";
        $legacyFile = UploadedFile::fake()->createWithContent('legacy.csv', $legacyCsv);

        app(OrganizationContext::class)->run($organization->id, function () use ($importer, $legacyFile, $organization, $owner): void {
            $result = $importer->importServiceCatalog($legacyFile, $organization, true, $owner);
            $this->assertSame(1, $result['imported_count']);

            $legacyItem = ServiceCatalogItem::query()->where('name', 'Basic Checkup')->firstOrFail();
            $this->assertNull($legacyItem->default_summary);
            $this->assertNull($legacyItem->default_follow_up_days);
        });

        // New CSV with optional default columns
        $extendedCsv = "name,category,default_price,default_duration_minutes,description,default_summary,default_detailed_notes,default_follow_up_days,default_follow_up_note\n"
            ."Recall Cleaning,Preventive,1200.00,45,Cleaning,Cleaning done,All teeth polished,180,Book 6-month recall\n";
        $extendedFile = UploadedFile::fake()->createWithContent('extended.csv', $extendedCsv);

        app(OrganizationContext::class)->run($organization->id, function () use ($importer, $extendedFile, $organization, $owner): void {
            $result = $importer->importServiceCatalog($extendedFile, $organization, true, $owner);
            $this->assertSame(1, $result['imported_count']);

            $extendedItem = ServiceCatalogItem::query()->where('name', 'Recall Cleaning')->firstOrFail();
            $this->assertSame('Cleaning done', $extendedItem->default_summary);
            $this->assertSame('All teeth polished', $extendedItem->default_detailed_notes);
            $this->assertSame(180, $extendedItem->default_follow_up_days);
            $this->assertSame('Book 6-month recall', $extendedItem->default_follow_up_note);
        });
    }
}
