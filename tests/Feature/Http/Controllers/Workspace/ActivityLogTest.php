<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ActivityLogTest extends TestCase
{
    use RefreshDatabase;

    private const SAMPLE_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    public function test_key_events_write_org_scoped_privacy_safe_audit_rows_and_exclude_sensitive_data(): void
    {
        Storage::fake('local');
        config()->set('folix.signatures_disk', 'local');
        config()->set('folix.media_disk', 'local');

        $this->travelTo('2026-12-20 06:00:00'); // 14:00 Asia/Manila

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create(['name' => 'Dr. Liza']);
        $form = app(DentalPreset::class)->applyTo($org);
        $version = $context->run($org->id, fn () => $form->publish());

        // 1. Public intake submission (anonymous causer, no raw signature or answers in properties)
        $this->post(route('intake.store', $form), [
            'form_version_id' => $version->id,
            'answers' => [
                'full_name' => 'Sensitive Patient Name',
                'birthdate' => '1990-05-10',
                'sex' => 'female',
                'mobile_number' => '+63 917 555 0100',
                'home_address' => '123 Davao St',
                'emergency_contact_name' => 'Juan',
                'emergency_contact_phone' => '+63 917 555 0101',
                'emergency_contact_relationship' => 'Spouse',
                'reason_for_visit' => 'Toothache',
                'in_good_health' => false,
                'under_medical_treatment' => true,
                'medical_conditions' => ['Diabetes'],
                'allergies' => ['Penicillin or antibiotics'],
                'smoker' => false,
            ],
            'consented' => true,
            'signer_name' => 'Sensitive Patient Name',
            'signer_relationship' => 'Self',
            'signature_data' => self::SAMPLE_PNG_DATA_URL,
        ])->assertRedirect()->assertSessionHasNoErrors();

        // 2. Client creation, attachment upload (filename+mime only), payment + CSV export, invite creation
        $this->actingAs($owner)
            ->post(route('workspace.clients.store'), [
                'display_name' => 'Ana Morales',
                'phone' => '+63 917 111 2222',
            ])
            ->assertRedirect();

        $client = $context->run($org->id, fn (): Client => Client::query()->where('display_name', 'Ana Morales')->sole());

        $this->actingAs($owner)
            ->post(route('workspace.clients.attachments.store', $client), [
                'file' => UploadedFile::fake()->image('xray.png'),
                'label' => 'Panoramic X-Ray',
            ])
            ->assertRedirect();

        $this->actingAs($owner)
            ->post(route('workspace.payments.store'), [
                'client_id' => $client->id,
                'amount' => '1500.00',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => '2026-12-20T14:00',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $this->actingAs($owner)
            ->get(route('workspace.payments.export', [
                'date_from' => '2026-12-20',
                'date_to' => '2026-12-20',
                'status' => 'confirmed',
            ]))
            ->assertOk();

        $this->actingAs($owner)
            ->post(route('team.invites.store'), [
                'email' => 'newstaff@example.com',
                'role' => OrganizationRole::Staff->value,
            ])
            ->assertRedirect();

        $activities = $context->run($org->id, fn () => Activity::query()->orderBy('id')->get());

        $this->assertTrue($activities->every(fn (Activity $a): bool => (string) $a->organization_id === (string) $org->id));

        $intakeEntry = $activities->firstWhere('event', 'submitted');
        $this->assertNotNull($intakeEntry);
        $this->assertNull($intakeEntry->causer_id);
        $this->assertSame('intake', $intakeEntry->log_name);
        $intakePropsJson = json_encode($intakeEntry->properties?->toArray() ?? []);
        $this->assertIsString($intakePropsJson);
        $this->assertStringNotContainsString('iVBORw0KGgo', $intakePropsJson);
        $this->assertStringNotContainsString('Diabetes', $intakePropsJson);

        $attachmentEntry = $activities->firstWhere('event', 'attachment_uploaded');
        $this->assertNotNull($attachmentEntry);
        $this->assertSame('xray.png', $attachmentEntry->properties['filename'] ?? null);
        $this->assertSame('image/png', $attachmentEntry->properties['mime_type'] ?? null);

        $exportEntry = $activities->firstWhere('event', 'exported');
        $this->assertNotNull($exportEntry);
        $this->assertSame(1, $exportEntry->properties['row_count'] ?? null);

        $inviteEntry = $activities->firstWhere('event', 'invite_created');
        $this->assertNotNull($inviteEntry);
        $inviteProps = $inviteEntry->properties?->toArray() ?? [];
        $this->assertArrayNotHasKey('token', $inviteProps);
    }

    public function test_owner_can_view_and_filter_activity_log_while_staff_gets_403_and_cross_org_is_isolated(): void
    {
        $this->travelTo('2026-12-20 06:00:00');

        $context = app(OrganizationContext::class);
        $orgA = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $orgB = Organization::factory()->create(['timezone' => 'Asia/Manila']);

        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create(['name' => 'Owner A']);
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create(['name' => 'Staff A']);
        $ownerB = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create(['name' => 'Owner B']);

        // Staff A creates a client in Org A
        $this->actingAs($staffA)
            ->post(route('workspace.clients.store'), [
                'display_name' => 'Org A Client',
                'phone' => '+63 917 111 0001',
            ])
            ->assertRedirect();

        // Owner B creates a client in Org B
        $this->actingAs($ownerB)
            ->post(route('workspace.clients.store'), [
                'display_name' => 'Org B Secret Client',
                'phone' => '+63 917 222 0002',
            ])
            ->assertRedirect();

        // Staff A gets 403 on /workspace/activity-log
        $this->actingAs($staffA)
            ->get(route('workspace.activity-log.index'))
            ->assertForbidden();

        // Owner A sees only Org A entries, with filters working
        $this->actingAs($ownerA)
            ->get(route('workspace.activity-log.index', ['category' => 'clients', 'actor' => (string) $staffA->id]))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/activity-log/index')
                    ->where('filters.category', 'clients')
                    ->where('filters.actor', (string) $staffA->id)
                    ->has('activities.data', 1)
                    ->where('activities.data.0.actorName', 'Staff A')
                    ->where('activities.data.0.description', 'Created client Org A Client.'),
            );

        // Confirm Org B's log is never visible in Org A context
        $orgAActivities = $context->run($orgA->id, fn () => Activity::query()->pluck('description')->all());
        $this->assertNotContains('Created client Org B Secret Client.', $orgAActivities);
    }
}
