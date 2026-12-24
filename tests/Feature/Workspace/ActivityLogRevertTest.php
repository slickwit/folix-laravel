<?php

namespace Tests\Feature\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

class ActivityLogRevertTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        app(PermissionRegistrar::class)->forgetCachedPermissions();
        app(OrganizationContext::class)->clear();
    }

    /**
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithOwnerAndStaff(string $orgName = 'Apex Dental'): array
    {
        $organization = Organization::factory()->create([
            'name' => $orgName,
            'timezone' => 'Asia/Manila',
            'metadata' => ['preset' => 'dental'],
        ]);

        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create(['name' => 'Owner User']);
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create(['name' => 'Staff User']);

        return [$organization, $owner, $staff];
    }

    public function test_owner_can_revert_a_service_catalog_archive_once_and_records_reverted_activity(): void
    {
        [$organization, $owner] = $this->createOrgWithOwnerAndStaff();

        app(OrganizationContext::class)->set($organization->id);
        $item = ServiceCatalogItem::factory()->create([
            'name' => 'Oral Prophylaxis',
            'is_active' => true,
        ]);

        $this->actingAs($owner)
            ->post(route('workspace.service-catalog.toggle', $item))
            ->assertRedirect();

        $this->assertFalse($item->fresh()->is_active);

        app(OrganizationContext::class)->set($organization->id);
        $archiveActivity = Activity::query()
            ->where('event', 'catalog_archived')
            ->where('subject_id', $item->id)
            ->firstOrFail();

        $this->actingAs($owner)
            ->get(route('workspace.activity-log.index'))
            ->assertOk()
            ->assertInertia(fn ($page) => $page
                ->component('workspace/activity-log/index')
                ->where('activities.data.0.id', $archiveActivity->id)
                ->where('activities.data.0.can_revert', true)
                ->where('activities.data.0.is_reverted', false));

        $this->actingAs($owner)
            ->post(route('workspace.activity-log.revert', $archiveActivity))
            ->assertRedirect();

        $this->assertTrue($item->fresh()->is_active);

        app(OrganizationContext::class)->set($organization->id);
        $revertedActivity = Activity::query()
            ->where('event', 'reverted')
            ->where('subject_id', $item->id)
            ->firstOrFail();

        $this->assertSame($archiveActivity->id, $revertedActivity->properties['reverted_activity_id']);
        $this->assertSame('catalog_archived', $revertedActivity->properties['reverted_event']);
        $this->assertTrue($revertedActivity->properties['restored_is_active']);

        $archiveActivity->refresh();
        $this->assertSame($revertedActivity->id, $archiveActivity->properties['reverted_by_activity_id']);
        $this->assertNotNull($archiveActivity->properties['reverted_at']);

        $this->actingAs($owner)
            ->post(route('workspace.activity-log.revert', $archiveActivity))
            ->assertStatus(422);
    }

    public function test_owner_can_revert_a_follow_up_completion_and_reopen_the_follow_up(): void
    {
        [$organization, $owner] = $this->createOrgWithOwnerAndStaff();

        app(OrganizationContext::class)->set($organization->id);
        $client = Client::factory()->create();
        $record = ServiceRecord::factory()->create([
            'client_id' => $client->id,
            'recorded_by' => $owner->id,
            'title' => 'Scaling & Polishing',
            'next_follow_up_at' => '2026-12-30',
            'follow_up_completed_at' => null,
        ]);

        $this->actingAs($owner)
            ->post(route('workspace.service-records.follow-up.complete', $record))
            ->assertRedirect();

        $this->assertNotNull($record->fresh()->follow_up_completed_at);

        app(OrganizationContext::class)->set($organization->id);
        $completeActivity = Activity::query()
            ->where('event', 'follow_up_completed')
            ->where('subject_id', $record->id)
            ->firstOrFail();

        $this->actingAs($owner)
            ->post(route('workspace.activity-log.revert', $completeActivity))
            ->assertRedirect();

        $record->refresh();
        $this->assertNull($record->follow_up_completed_at);
        $this->assertSame('2026-12-30', $record->next_follow_up_at?->format('Y-m-d'));

        app(OrganizationContext::class)->set($organization->id);
        $this->assertTrue(
            Activity::query()
                ->where('event', 'reverted')
                ->where('subject_id', $record->id)
                ->exists()
        );

        $this->actingAs($owner)
            ->post(route('workspace.activity-log.revert', $completeActivity))
            ->assertStatus(422);
    }

    public function test_owner_can_revert_a_non_completed_appointment_status_change(): void
    {
        [$organization, $owner] = $this->createOrgWithOwnerAndStaff();

        app(OrganizationContext::class)->set($organization->id);
        $appointment = Appointment::factory()->create([
            'status' => Appointment::STATUS_SCHEDULED,
            'service_record_id' => null,
        ]);

        $this->actingAs($owner)
            ->post(route('workspace.appointments.transition', $appointment), [
                'status' => Appointment::STATUS_CHECKED_IN,
            ])
            ->assertRedirect();

        $this->assertSame(Appointment::STATUS_CHECKED_IN, $appointment->fresh()->status);

        app(OrganizationContext::class)->set($organization->id);
        $statusActivity = Activity::query()
            ->where('event', 'appointment_status_changed')
            ->where('subject_id', $appointment->id)
            ->firstOrFail();

        $this->actingAs($owner)
            ->post(route('workspace.activity-log.revert', $statusActivity))
            ->assertRedirect();

        $this->assertSame(Appointment::STATUS_SCHEDULED, $appointment->fresh()->status);

        app(OrganizationContext::class)->set($organization->id);
        $this->assertTrue(
            Activity::query()
                ->where('event', 'reverted')
                ->where('subject_id', $appointment->id)
                ->exists()
        );
    }

    public function test_rejects_reverting_completed_appointments_or_appointments_linked_to_a_service_record(): void
    {
        [$organization, $owner] = $this->createOrgWithOwnerAndStaff();

        app(OrganizationContext::class)->set($organization->id);
        $client = Client::factory()->create();
        $record = ServiceRecord::factory()->create([
            'client_id' => $client->id,
            'recorded_by' => $owner->id,
        ]);

        $completed = Appointment::factory()->create([
            'status' => Appointment::STATUS_CHECKED_IN,
            'service_record_id' => null,
        ]);

        $this->actingAs($owner)
            ->post(route('workspace.appointments.transition', $completed), [
                'status' => Appointment::STATUS_COMPLETED,
            ])
            ->assertRedirect();

        app(OrganizationContext::class)->set($organization->id);
        $completedActivity = Activity::query()
            ->where('event', 'appointment_status_changed')
            ->where('subject_id', $completed->id)
            ->firstOrFail();

        $this->actingAs($owner)
            ->post(route('workspace.activity-log.revert', $completedActivity))
            ->assertStatus(422);

        app(OrganizationContext::class)->set($organization->id);
        $linked = Appointment::factory()->create([
            'status' => Appointment::STATUS_SCHEDULED,
            'service_record_id' => null,
        ]);

        $this->actingAs($owner)
            ->post(route('workspace.appointments.transition', $linked), [
                'status' => Appointment::STATUS_CHECKED_IN,
            ])
            ->assertRedirect();

        app(OrganizationContext::class)->set($organization->id);
        $linked->forceFill(['service_record_id' => $record->id])->save();

        $linkedActivity = Activity::query()
            ->where('event', 'appointment_status_changed')
            ->where('subject_id', $linked->id)
            ->firstOrFail();

        $this->actingAs($owner)
            ->post(route('workspace.activity-log.revert', $linkedActivity))
            ->assertStatus(422);
    }

    public function test_rejects_non_allowlisted_activities_stale_state_staff_users_and_cross_org_ids(): void
    {
        [$orgA, $ownerA, $staffA] = $this->createOrgWithOwnerAndStaff('Org A');
        [$orgB, $ownerB] = $this->createOrgWithOwnerAndStaff('Org B');

        app(OrganizationContext::class)->set($orgA->id);
        $client = Client::factory()->create();
        $payment = Payment::factory()->confirmed()->create([
            'client_id' => $client->id,
        ]);

        $paymentActivity = AuditLog::record(
            'payments',
            'payment_confirmed',
            'Confirmed payment.',
            $payment,
            ['status' => 'confirmed'],
        );

        $item = ServiceCatalogItem::factory()->create(['is_active' => true]);
        $this->actingAs($ownerA)
            ->post(route('workspace.service-catalog.toggle', $item))
            ->assertRedirect();

        app(OrganizationContext::class)->set($orgA->id);
        $archiveActivity = Activity::query()
            ->where('event', 'catalog_archived')
            ->where('subject_id', $item->id)
            ->firstOrFail();

        // Mutate item again so archiveActivity is now stale.
        $item->refresh()->forceFill(['is_active' => true])->save();

        $this->actingAs($ownerA)
            ->post(route('workspace.activity-log.revert', $paymentActivity))
            ->assertStatus(422);

        $this->actingAs($ownerA)
            ->post(route('workspace.activity-log.revert', $archiveActivity))
            ->assertStatus(422);

        $this->actingAs($staffA)
            ->post(route('workspace.activity-log.revert', $archiveActivity))
            ->assertForbidden();

        // Cross-org access from Org B must return 404.
        app(OrganizationContext::class)->set($orgB->id);
        app(PermissionRegistrar::class)->setPermissionsTeamId($orgB->id);

        $this->actingAs($ownerB)
            ->withSession(['active_organization_id' => $orgB->id])
            ->post(route('workspace.activity-log.revert', $archiveActivity))
            ->assertNotFound();
    }
}
