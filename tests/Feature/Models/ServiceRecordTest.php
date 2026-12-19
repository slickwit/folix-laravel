<?php

namespace Tests\Feature\Models;

use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use LogicException;
use Tests\TestCase;

class ServiceRecordTest extends TestCase
{
    use RefreshDatabase;

    public function test_rejects_creating_service_record_for_an_archived_client(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $archivedClient = Client::factory()->archived()->create();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Restore the client before adding a service record.');

            ServiceRecord::factory()->for($archivedClient)->create();
        });
    }

    public function test_rejects_direct_update_without_using_correct(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $record = ServiceRecord::factory()->create(['title' => 'Initial Title']);

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Use correct() to change a service record.');

            $record->update(['title' => 'Direct Edit']);
        });
    }

    public function test_rejects_deleting_service_record(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $record = ServiceRecord::factory()->create();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Service records cannot be deleted.');

            $record->delete();
        });
    }

    public function test_correct_updates_record_and_retains_immutable_revision_history(): void
    {
        $organization = Organization::factory()->create();
        $actor = User::factory()->memberOf($organization)->create(['name' => 'Dr. Liza Arcenas']);

        app(OrganizationContext::class)->run($organization->id, function () use ($actor): void {
            $record = ServiceRecord::factory()->create([
                'title' => 'Consultation',
                'summary' => 'Original summary',
            ]);

            $record->correct([
                'title' => 'Tooth extraction',
                'summary' => 'Corrected summary',
            ], $actor);

            $revision = $record->revisions()->sole();

            $this->assertSame('Tooth extraction', $record->title);
            $this->assertSame('Corrected summary', $record->summary);
            $this->assertSame('Consultation', $revision->previous_values['title']);
            $this->assertSame('Original summary', $revision->previous_values['summary']);
            $this->assertSame($actor->id, $revision->changed_by);
            $this->assertSame('Dr. Liza Arcenas', $revision->changed_by_name);

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Service record history cannot be deleted.');

            $revision->delete();
        });
    }
}
