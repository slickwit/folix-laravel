<?php

namespace Tests\Feature\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class CsvImportTest extends TestCase
{
    use RefreshDatabase;

    private function csvFile(string $name, string $contents): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, $contents);
    }

    public function test_can_download_both_csv_templates(): void
    {
        $org = Organization::factory()->create();
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        $clientsTemplate = $this->actingAs($owner)
            ->get(route('workspace.clients.import.template'))
            ->assertOk();

        $this->assertStringContainsString('text/csv', (string) $clientsTemplate->headers->get('Content-Type'));
        $this->assertStringContainsString('display_name,phone,email,notes', $clientsTemplate->streamedContent());

        $catalogTemplate = $this->actingAs($owner)
            ->get(route('workspace.service-catalog.import.template'))
            ->assertOk();

        $this->assertStringContainsString('text/csv', (string) $catalogTemplate->headers->get('Content-Type'));
        $this->assertStringContainsString('name,category,default_price,default_duration_minutes,description', $catalogTemplate->streamedContent());
    }

    public function test_clients_csv_preview_and_import_handles_bom_ph_phone_normalization_duplicates_and_audit_log(): void
    {
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();

        // Existing client in Org A (duplicate target)
        app(OrganizationContext::class)->set($orgA->id);
        Client::factory()->create([
            'display_name' => 'Existing Client',
            'phone' => '+63 917 123 4567',
            'email' => 'existing@example.com',
        ]);

        // Existing client in Org B with same phone as a new row in Org A (must NOT collide!)
        app(OrganizationContext::class)->set($orgB->id);
        Client::factory()->create([
            'display_name' => 'Org B Client',
            'phone' => '+63 918 555 0102',
        ]);

        $csv = "\xEF\xBB\xBFdisplay_name,phone,email,notes\n"
            ."Juan Dela Cruz,09185550102,juan@example.com,Walk-in\n"
            ."Dup By Phone,09171234567,other@example.com,\n"
            .",09191112222,bad-email,\n";

        // Staff CAN preview & import Clients
        $this->actingAs($staffA)
            ->postJson(route('workspace.clients.import.preview'), [
                'file' => $this->csvFile('clients.csv', $csv),
            ])
            ->assertOk()
            ->assertJson([
                'valid_count' => 1,
                'duplicate_count' => 1,
                'error_count' => 1,
                'total_rows' => 3,
            ])
            ->assertJsonPath('rows.0.data.phone', '+63 918 555 0102');

        $this->actingAs($staffA)
            ->post(route('workspace.clients.import.store'), [
                'file' => $this->csvFile('clients.csv', $csv),
                'skip_duplicates' => true,
            ])
            ->assertRedirect();

        app(OrganizationContext::class)->set($orgA->id);
        $this->assertSame(2, Client::query()->count());
        $imported = Client::query()->where('display_name', 'Juan Dela Cruz')->firstOrFail();
        $this->assertSame('+63 918 555 0102', $imported->phone);
        $this->assertSame('Walk-in', $imported->metadata['notes'] ?? null);

        $audit = Activity::query()
            ->where('log_name', 'clients')
            ->where('event', 'csv_imported')
            ->firstOrFail();

        $this->assertSame(1, $audit->properties['imported_count']);
        $this->assertSame(1, $audit->properties['skipped_count']);
    }

    public function test_service_catalog_csv_preview_import_and_rbac(): void
    {
        $org = Organization::factory()->create();
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        app(OrganizationContext::class)->set($org->id);
        ServiceCatalogItem::factory()->create(['name' => 'Consultation']);

        $csv = "name,category,default_price,default_duration_minutes,description\n"
            ."Oral Prophylaxis,Preventive,1200.50,45,Standard cleaning\n"
            ."consultation,General,500,30,Duplicate case-insensitive\n"
            .",Preventive,-10,abc,Invalid row\n";

        // Staff gets 403 on all Service Catalog import endpoints
        $this->actingAs($staff)
            ->get(route('workspace.service-catalog.import.template'))
            ->assertForbidden();

        $this->actingAs($staff)
            ->postJson(route('workspace.service-catalog.import.preview'), [
                'file' => $this->csvFile('catalog.csv', $csv),
            ])
            ->assertForbidden();

        $this->actingAs($staff)
            ->post(route('workspace.service-catalog.import.store'), [
                'file' => $this->csvFile('catalog.csv', $csv),
            ])
            ->assertForbidden();

        // Owner can preview & import
        $this->actingAs($owner)
            ->postJson(route('workspace.service-catalog.import.preview'), [
                'file' => $this->csvFile('catalog.csv', $csv),
            ])
            ->assertOk()
            ->assertJson([
                'valid_count' => 1,
                'duplicate_count' => 1,
                'error_count' => 1,
                'total_rows' => 3,
            ])
            ->assertJsonPath('rows.0.data.default_price_minor', 120050);

        $this->actingAs($owner)
            ->post(route('workspace.service-catalog.import.store'), [
                'file' => $this->csvFile('catalog.csv', $csv),
                'skip_duplicates' => true,
            ])
            ->assertRedirect();

        app(OrganizationContext::class)->set($org->id);
        $this->assertSame(2, ServiceCatalogItem::query()->count());
        $item = ServiceCatalogItem::query()->where('name', 'Oral Prophylaxis')->firstOrFail();
        $this->assertSame(120050, $item->default_price_minor);
        $this->assertSame(45, $item->default_duration_minutes);

        $audit = Activity::query()
            ->where('log_name', 'service_catalog')
            ->where('event', 'csv_imported')
            ->firstOrFail();

        $this->assertSame(1, $audit->properties['imported_count']);
        $this->assertSame(1, $audit->properties['skipped_count']);
    }

    public function test_rejects_csv_missing_required_headers(): void
    {
        $org = Organization::factory()->create();
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        $badCsv = "wrong_header,phone\nJuan,09171234567\n";

        $this->actingAs($owner)
            ->postJson(route('workspace.clients.import.preview'), [
                'file' => $this->csvFile('bad.csv', $badCsv),
            ])
            ->assertStatus(422);
    }
}
