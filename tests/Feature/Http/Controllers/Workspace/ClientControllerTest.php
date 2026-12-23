<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ClientControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_redirects_guests_and_forbids_authenticated_users_without_organization_membership(): void
    {
        $this->get(route('workspace.clients.index'))
            ->assertRedirect(route('login'));

        $orphanUser = User::factory()->create();

        $this->actingAs($orphanUser)
            ->get(route('workspace.clients.index'))
            ->assertForbidden();
    }

    public function test_lists_clients_with_preset_labels_search_by_name_or_phone_archive_filter_and_unlinked_intakes(): void
    {
        $context = app(OrganizationContext::class);
        $clinic = Organization::factory()->create(['name' => 'Ngiti Dental Clinic']);
        $otherOrg = Organization::factory()->create();
        $staff = User::factory()->memberOf($clinic)->create();
        $form = app(DentalPreset::class)->applyTo($clinic);

        $context->run($clinic->id, function () use ($form): void {
            $version = $form->publish();
            Client::factory()->create([
                'display_name' => 'Maria Lourdes Dela Cruz',
                'phone' => '+63 917 482 1035',
            ]);
            Client::factory()->create([
                'display_name' => 'Jose Villanueva',
                'phone' => '+63 918 223 4410',
            ]);
            Client::factory()->archived()->create([
                'display_name' => 'Teresita Alcantara',
                'phone' => '+63 915 640 2271',
            ]);

            $form->submit($version, [
                'answers' => [
                    'full_name' => 'Gerald Mondejar',
                    'birthdate' => '1991-04-16',
                    'mobile_number' => '+63 917 245 6630',
                    'home_address' => 'Catalunan Pequeño, Davao City',
                    'emergency_contact_name' => 'Carla Mondejar',
                    'emergency_contact_phone' => '+63 917 245 6631',
                    'reason_for_visit' => 'Toothache',
                    'in_good_health' => true,
                    'under_medical_treatment' => false,
                ],
                'consented_at' => now(),
                'signer_name' => 'Gerald Mondejar',
                'signer_relationship' => 'self',
                'signature_path' => "signatures/{$form->organization_id}/walkin.png",
            ]);
        });

        $context->run($otherOrg->id, fn (): Client => Client::factory()->create([
            'display_name' => 'Maria Outsider',
            'phone' => '+63 917 482 1035',
        ]));

        $this->actingAs($staff)
            ->get(route('workspace.clients.index', ['search' => '09174821035']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/clients/index')
                    ->where('workspaceOrganization.labels.client', 'Patient')
                    ->where('workspaceOrganization.labels.clients', 'Patients')
                    ->where('counts.active', 2)
                    ->where('counts.archived', 1)
                    ->where('unlinkedCount', 1)
                    ->has('clients.data', 1)
                    ->where('clients.data.0.displayName', 'Maria Lourdes Dela Cruz')
                    ->where('unlinkedSubmissions.0.suggestedClient.displayName', 'Gerald Mondejar'),
            );

        $this->actingAs($staff)
            ->get(route('workspace.clients.index', ['status' => 'archived']))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('clients.data', 1)
                    ->where('clients.data.0.displayName', 'Teresita Alcantara')
                    ->where('clients.data.0.isArchived', true),
            );
    }

    public function test_creates_updates_archives_restores_client_and_links_intake_submission(): void
    {
        $context = app(OrganizationContext::class);
        $clinic = Organization::factory()->create();
        $staff = User::factory()->memberOf($clinic)->create(['name' => 'Joy Pacaña']);
        app(DentalPreset::class)->applyTo($clinic);

        [$firstSubmission, $secondSubmission] = $context->run($clinic->id, function (): array {
            $form = IntakeForm::factory()->published()->create();

            return [
                IntakeSubmission::factory()->for($form)->create(),
                IntakeSubmission::factory()->for($form)->create(),
            ];
        });

        $createResponse = $this->actingAs($staff)->post(route('workspace.clients.store'), [
            'display_name' => 'Gerald Mondejar',
            'phone' => '+63 917 245 6630',
            'email' => 'gerald@example.com',
            'link_submission_id' => $firstSubmission->id,
            'metadata' => [
                'dental' => [
                    'birthdate' => '1991-04-16',
                    'sex' => 'male',
                    'medical_conditions' => ['Asthma'],
                    'allergies' => ['Aspirin'],
                    'other_allergies' => null,
                    'medications' => null,
                    'emergency_contact' => [
                        'name' => 'Carla Mondejar',
                        'phone' => '+63 917 245 6631',
                        'relationship' => 'Spouse',
                    ],
                    'hmo' => [
                        'provider' => 'Maxicare',
                        'member_id' => 'MX-12345',
                    ],
                ],
            ],
        ]);

        $client = $context->run($clinic->id, fn (): Client => Client::query()->sole());
        $createResponse->assertRedirect(route('workspace.clients.show', $client));
        $this->assertSame($client->id, $context->run($clinic->id, fn (): ?string => $firstSubmission->fresh()?->client_id));

        $this->actingAs($staff)
            ->patch(route('workspace.clients.update', $client), [
                'display_name' => 'Gerald R. Mondejar',
                'phone' => '+63 917 245 9999',
                'email' => 'gerald.r@example.com',
            ])
            ->assertRedirect(route('workspace.clients.show', $client));

        $this->assertSame('Gerald R. Mondejar', $context->run($clinic->id, fn (): ?string => $client->fresh()?->display_name));

        $this->actingAs($staff)
            ->patch(route('workspace.intake-submissions.link-client', $secondSubmission), [
                'client_id' => $client->id,
            ])
            ->assertRedirect();

        $this->assertSame($client->id, $context->run($clinic->id, fn (): ?string => $secondSubmission->fresh()?->client_id));

        $this->actingAs($staff)
            ->post(route('workspace.clients.archive', $client))
            ->assertRedirect();
        $this->assertTrue($context->run($clinic->id, fn (): bool => (bool) $client->fresh()?->isArchived()));

        $this->actingAs($staff)
            ->delete(route('workspace.clients.restore', $client))
            ->assertRedirect();
        $this->assertFalse($context->run($clinic->id, fn (): bool => (bool) $client->fresh()?->isArchived()));
    }

    public function test_returns_404_when_accessing_or_mutating_another_organizations_client_or_submission(): void
    {
        $context = app(OrganizationContext::class);
        $firstOrg = Organization::factory()->create();
        $secondOrg = Organization::factory()->create();
        $firstOrgStaff = User::factory()->memberOf($firstOrg)->create();

        $firstOrgClient = $context->run($firstOrg->id, fn (): Client => Client::factory()->create());
        [$otherClient, $otherSubmission] = $context->run($secondOrg->id, function (): array {
            return [
                Client::factory()->create(),
                IntakeSubmission::factory()->create(),
            ];
        });

        $this->actingAs($firstOrgStaff)
            ->get(route('workspace.clients.show', $otherClient))
            ->assertNotFound();

        $this->actingAs($firstOrgStaff)
            ->patch(route('workspace.clients.update', $otherClient), [
                'display_name' => 'Cross Tenant Edit',
            ])
            ->assertNotFound();

        $this->actingAs($firstOrgStaff)
            ->post(route('workspace.clients.archive', $otherClient))
            ->assertNotFound();

        $this->actingAs($firstOrgStaff)
            ->patch(route('workspace.intake-submissions.link-client', $otherSubmission), [
                'client_id' => $firstOrgClient->id,
            ])
            ->assertNotFound();
    }
}
