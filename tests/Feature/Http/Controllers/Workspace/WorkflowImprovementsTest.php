<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Enums\WorkspacePermission;
use App\Models\Activity;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class WorkflowImprovementsTest extends TestCase
{
    use RefreshDatabase;

    public function test_client_search_endpoint_handles_over_250_clients_balances_and_tenant_isolation(): void
    {
        $context = app(OrganizationContext::class);
        $orgA = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $orgB = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);

        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();

        $targetClient = $context->run($orgA->id, function () use ($staffA): Client {
            Client::factory()->count(255)->create();

            $target = Client::factory()->create([
                'display_name' => 'ZeldaBeyondUnique',
                'phone' => '+63 917 999 8877',
            ]);

            ServiceRecord::query()->create([
                'client_id' => $target->id,
                'recorded_by' => $staffA->id,
                'billed_amount_minor' => 150000,
                'title' => 'Consultation',
                'occurred_at' => now(),
            ]);

            return $target;
        });

        $context->run($orgB->id, fn (): Client => Client::factory()->create([
            'display_name' => 'ZeldaBeyondUnique Org B',
            'phone' => '+63 917 999 8877',
        ]));

        // Empty query returns up to 15 active clients in Org A
        $this->actingAs($staffA)
            ->getJson(route('workspace.clients.search'))
            ->assertOk()
            ->assertJsonCount(15, 'clients');

        // Searching by name finds client #256 and excludes Org B
        $this->actingAs($staffA)
            ->getJson(route('workspace.clients.search', ['q' => 'ZeldaBeyondUnique']))
            ->assertOk()
            ->assertJsonCount(1, 'clients')
            ->assertJsonPath('clients.0.id', $targetClient->id)
            ->assertJsonPath('clients.0.balanceDueMinor', 150000);

        // Searching by phone digits finds the same client
        $this->actingAs($staffA)
            ->getJson(route('workspace.clients.search', ['q' => '9998877']))
            ->assertOk()
            ->assertJsonCount(1, 'clients')
            ->assertJsonPath('clients.0.id', $targetClient->id);

        // Revoking clients.manage returns 403
        $context->run($orgA->id, function (): void {
            Role::findByName(OrganizationRole::Staff->value, 'web')
                ->revokePermissionTo(WorkspacePermission::ClientsManage->value);
        });

        $this->actingAs($staffA)
            ->getJson(route('workspace.clients.search', ['q' => 'Zelda']))
            ->assertForbidden();
    }

    public function test_client_search_normalizes_philippine_phone_formats(): void
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $localClient = null;
        $intlClient = null;

        $context->run($org->id, function () use ($org, &$localClient, &$intlClient): void {
            $localClient = Client::factory()->for($org)->create([
                'display_name' => 'Local Mobile Client',
                'phone' => '0917 123 4567',
            ]);

            $intlClient = Client::factory()->for($org)->create([
                'display_name' => 'Intl Mobile Client',
                'phone' => '+63 918 765 4321',
            ]);
        });

        // 09171234567 and +63 917 123 4567 both match "0917 123 4567"
        $this->actingAs($staff)
            ->getJson(route('workspace.clients.search', ['q' => '09171234567']))
            ->assertOk()
            ->assertJsonCount(1, 'clients')
            ->assertJsonPath('clients.0.id', $localClient->id);

        $this->actingAs($staff)
            ->getJson(route('workspace.clients.search', ['q' => '+63 917 123 4567']))
            ->assertOk()
            ->assertJsonCount(1, 'clients')
            ->assertJsonPath('clients.0.id', $localClient->id);

        // 0918 765 and 09187654321 both match "+63 918 765 4321"
        $this->actingAs($staff)
            ->getJson(route('workspace.clients.search', ['q' => '0918 765']))
            ->assertOk()
            ->assertJsonCount(1, 'clients')
            ->assertJsonPath('clients.0.id', $intlClient->id);

        $this->actingAs($staff)
            ->getJson(route('workspace.clients.search', ['q' => '09187654321']))
            ->assertOk()
            ->assertJsonCount(1, 'clients')
            ->assertJsonPath('clients.0.id', $intlClient->id);
    }

    public function test_linking_existing_client_from_check_in_can_add_walk_in_to_todays_queue(): void
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $form = app(DentalPreset::class)->applyTo($org);

        [$client, $submission] = $context->run($org->id, function () use ($form, $org): array {
            $c = Client::factory()->create(['display_name' => 'Walk-In Existing']);
            $version = $form->publish();
            $sub = $form->submit($version, [
                'answers' => [
                    'full_name' => 'Walk-In Existing',
                    'mobile_number' => '+63 917 555 0100',
                ],
                'consented_at' => now(),
                'signature_path' => "signatures/{$org->id}/walkin.png",
                'signer_name' => 'Walk-In Existing',
                'signer_relationship' => 'Self',
            ]);

            return [$c, $sub];
        });

        $this->actingAs($staff)
            ->patch(route('workspace.intake-submissions.link-client', $submission), [
                'client_id' => $client->id,
                'add_to_queue' => true,
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->assertSame($client->id, $submission->fresh()->client_id);

        $appointment = $context->run(
            $org->id,
            fn (): Appointment => Appointment::query()->where('client_id', $client->id)->sole(),
        );
        $this->assertSame(Appointment::BOOKING_WALK_IN, $appointment->booking_type);
        $this->assertSame(Appointment::STATUS_CHECKED_IN, $appointment->status);
        $this->assertSame('Walk-In Check-In', $appointment->title);

        $logged = $context->run(
            $org->id,
            fn (): bool => Activity::query()
                ->where('subject_id', $appointment->id)
                ->where('event', 'appointment_created')
                ->exists(),
        );
        $this->assertTrue($logged);
    }

    public function test_creating_and_linking_client_from_check_ins_stays_on_check_ins_and_can_queue_walk_in(): void
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $form = app(DentalPreset::class)->applyTo($org);

        $submission = $context->run($org->id, function () use ($form, $org): IntakeSubmission {
            $version = $form->publish();

            return $form->submit($version, [
                'answers' => [
                    'full_name' => 'New Queue Patient',
                    'mobile_number' => '+63 917 555 1234',
                ],
                'consented_at' => now(),
                'signature_path' => "signatures/{$org->id}/new-queue.png",
                'signer_name' => 'New Queue Patient',
                'signer_relationship' => 'Self',
            ]);
        });

        $response = $this->actingAs($staff)
            ->post(route('workspace.clients.store'), [
                'display_name' => 'New Queue Patient',
                'phone' => '+63 917 555 1234',
                'link_submission_id' => $submission->id,
                'add_to_queue' => true,
                'stay_on_check_ins' => true,
            ])
            ->assertRedirect(route('workspace.check-ins.index'))
            ->assertSessionHasNoErrors();

        $client = $context->run(
            $org->id,
            fn (): Client => Client::query()->where('display_name', 'New Queue Patient')->sole(),
        );

        $response->assertInertiaFlash('toast.action.label', 'Open Profile');
        $response->assertInertiaFlash('toast.action.url', route('workspace.clients.show', $client));

        $this->assertSame($client->id, $submission->fresh()->client_id);

        $appointment = $context->run(
            $org->id,
            fn (): Appointment => Appointment::query()->where('client_id', $client->id)->sole(),
        );
        $this->assertSame(Appointment::BOOKING_WALK_IN, $appointment->booking_type);
        $this->assertSame(Appointment::STATUS_CHECKED_IN, $appointment->status);
    }
}
