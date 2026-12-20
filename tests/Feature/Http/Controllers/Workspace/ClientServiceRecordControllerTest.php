<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ClientServiceRecordControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_logs_and_revises_service_record_with_dental_metadata_and_revision_history(): void
    {
        $context = app(OrganizationContext::class);
        $clinic = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $dentist = User::factory()->memberOf($clinic)->create(['name' => 'Dr. Liza Arcenas']);
        app(DentalPreset::class)->applyTo($clinic);

        $client = $context->run($clinic->id, fn (): Client => Client::factory()->create());

        $storeResponse = $this->actingAs($dentist)->post(
            route('workspace.clients.service-records.store', $client),
            [
                'title' => 'Restoration (filling)',
                'occurred_at' => '2026-12-20T14:30',
                'summary' => 'Class I composite on 36.',
                'notes' => 'Articaine 1 carpule; post-op bite checked.',
                'metadata' => [
                    'dental' => [
                        'procedure' => 'restoration',
                        'teeth' => [36],
                        'surfaces' => ['O'],
                        'findings' => 'Occlusal caries on 36.',
                    ],
                ],
            ],
        );

        $storeResponse->assertRedirect(route('workspace.clients.show', $client));

        $record = $context->run($clinic->id, fn (): ServiceRecord => ServiceRecord::query()->sole());
        $this->assertSame($dentist->id, $record->recorded_by);
        $this->assertSame('2026-12-20T06:30:00.000000Z', $record->occurred_at->toJSON());
        $this->assertSame([36], $record->metadata['dental']['teeth'] ?? null);

        $reviseResponse = $this->actingAs($dentist)->patch(
            route('workspace.clients.service-records.update', [$client, $record]),
            [
                'title' => 'Restoration (filling)',
                'occurred_at' => '2026-12-20T14:30',
                'summary' => 'Class II MO composite on 36.',
                'notes' => 'Updated cavity classification.',
                'metadata' => [
                    'dental' => [
                        'procedure' => 'restoration',
                        'teeth' => [36],
                        'surfaces' => ['M', 'O'],
                        'findings' => 'Mesio-occlusal caries on 36.',
                    ],
                ],
            ],
        );

        $reviseResponse->assertRedirect(route('workspace.clients.show', $client));

        [$freshRecord, $revision] = $context->run($clinic->id, function () use ($record): array {
            $fresh = $record->fresh();

            return [$fresh, $record->revisions()->sole()];
        });

        $this->assertSame('Class II MO composite on 36.', $freshRecord?->summary);
        $this->assertSame(['M', 'O'], $freshRecord?->metadata['dental']['surfaces'] ?? null);
        $this->assertSame('Class I composite on 36.', $revision->previous_values['summary'] ?? null);
        $this->assertSame(['O'], $revision->previous_values['metadata']['dental']['surfaces'] ?? null);
        $this->assertSame('Dr. Liza Arcenas', $revision->changed_by_name);
    }

    public function test_rejects_invalid_dental_tooth_numbers_and_archived_client_service_records(): void
    {
        $context = app(OrganizationContext::class);
        $clinic = Organization::factory()->create();
        $dentist = User::factory()->memberOf($clinic)->create();
        app(DentalPreset::class)->applyTo($clinic);

        [$activeClient, $archivedClient] = $context->run($clinic->id, fn (): array => [
            Client::factory()->create(),
            Client::factory()->archived()->create(),
        ]);

        $this->actingAs($dentist)
            ->from(route('workspace.clients.show', $activeClient))
            ->post(route('workspace.clients.service-records.store', $activeClient), [
                'title' => 'Restoration',
                'occurred_at' => '2026-12-20T10:00',
                'metadata' => [
                    'dental' => [
                        'procedure' => 'restoration',
                        'teeth' => [19],
                        'surfaces' => ['O'],
                        'findings' => null,
                    ],
                ],
            ])
            ->assertRedirect(route('workspace.clients.show', $activeClient))
            ->assertSessionHasErrors('metadata.dental.teeth.0');

        $this->actingAs($dentist)
            ->from(route('workspace.clients.show', $archivedClient))
            ->post(route('workspace.clients.service-records.store', $archivedClient), [
                'title' => 'Consultation',
                'occurred_at' => '2026-12-20T10:00',
            ])
            ->assertRedirect(route('workspace.clients.show', $archivedClient))
            ->assertSessionHasErrors([
                'client' => 'Restore this archived record before adding or revising service history.',
            ]);
    }

    public function test_returns_404_for_cross_organization_or_mismatched_client_service_record_routes(): void
    {
        $context = app(OrganizationContext::class);
        $firstOrg = Organization::factory()->create();
        $secondOrg = Organization::factory()->create();
        $staff = User::factory()->memberOf($firstOrg)->create();

        [$clientA, $clientB, $recordB] = $context->run($firstOrg->id, function (): array {
            $first = Client::factory()->create();
            $second = Client::factory()->create();
            $record = ServiceRecord::factory()->for($second)->create();

            return [$first, $second, $record];
        });

        $otherOrgClient = $context->run($secondOrg->id, fn (): Client => Client::factory()->create());

        $this->actingAs($staff)
            ->post(route('workspace.clients.service-records.store', $otherOrgClient), [
                'title' => 'Cross Org Attempt',
                'occurred_at' => '2026-12-20T10:00',
            ])
            ->assertNotFound();

        $this->actingAs($staff)
            ->patch(route('workspace.clients.service-records.update', [$clientA, $recordB]), [
                'title' => 'Mismatched Client Route',
                'occurred_at' => '2026-12-20T10:00',
            ])
            ->assertNotFound();
    }
}
