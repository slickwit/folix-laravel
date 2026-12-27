<?php

namespace Tests\Feature\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class ClientPreviewTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $orgOverrides
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithUsers(array $orgOverrides = []): array
    {
        $name = is_string($orgOverrides['name'] ?? null) ? $orgOverrides['name'] : 'Harbor Studio';

        $org = Organization::query()->create(array_merge([
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(5)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'accepts_third_party_payers' => true,
        ], $orgOverrides));

        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        return [$org, $owner, $staff];
    }

    public function test_unauthenticated_and_cross_org_requests_are_blocked(): void
    {
        [$orgA, $ownerA] = $this->createOrgWithUsers(['name' => 'Org Alpha']);
        [$orgB] = $this->createOrgWithUsers(['name' => 'Org Beta']);

        $clientB = app(OrganizationContext::class)->run(
            $orgB->id,
            static fn (): Client => Client::factory()->create(['display_name' => 'Secret Client']),
        );

        $this->getJson(route('workspace.clients.preview', $clientB))
            ->assertUnauthorized();

        $this->actingAs($ownerA)
            ->getJson(route('workspace.clients.preview', $clientB))
            ->assertNotFound();
    }

    public function test_same_org_owner_and_staff_receive_accurate_balances_recent_activity_and_module_scoped_counts(): void
    {
        [$org, $owner, $staff] = $this->createOrgWithUsers([
            'accepts_third_party_payers' => true,
        ]);

        [$client, $appointment] = app(OrganizationContext::class)->run($org->id, function () use ($owner): array {
            $client = Client::factory()->create([
                'display_name' => 'Elena Cruz',
                'phone' => '09171234567',
                'email' => 'elena@example.com',
                'important_alerts' => 'Allergic to latex',
                'metadata' => ['date_of_birth' => '1994-05-10'],
            ]);

            // Create 6 service records so we verify top-5 cap + full lifetime totals
            $records = [];
            for ($i = 1; $i <= 6; $i++) {
                $records[] = ServiceRecord::factory()->create([
                    'client_id' => $client->id,
                    'recorded_by' => $owner->id,
                    'assigned_user_id' => $owner->id,
                    'title' => "Visit {$i}",
                    'billed_amount_minor' => 100000, // ₱1,000.00 each => ₱6,000.00 total
                    'gross_amount_minor' => 100000,
                    'occurred_at' => now()->subDays(10 - $i),
                ]);
            }

            // Confirmed client payment on Visit 1 (fully paid)
            Payment::factory()->confirmed()->create([
                'client_id' => $client->id,
                'service_record_id' => $records[0]->id,
                'amount_minor' => 100000,
                'method' => 'gcash',
                'payer_type' => 'client',
                'paid_at' => now()->subDays(5),
            ]);

            // Confirmed partial payment on Visit 2
            Payment::factory()->confirmed()->create([
                'client_id' => $client->id,
                'service_record_id' => $records[1]->id,
                'amount_minor' => 40000,
                'method' => 'cash',
                'payer_type' => 'client',
                'paid_at' => now()->subDays(4),
            ]);

            // Pending third-party (HMO) receivable on Visit 3
            Payment::factory()->fromThirdParty('Maxicare')->create([
                'client_id' => $client->id,
                'service_record_id' => $records[2]->id,
                'amount_minor' => 50000,
                'method' => 'other',
                'status' => Payment::STATUS_PENDING,
            ]);

            // 4 extra confirmed payments so we verify top-5 recent payments cap
            for ($p = 0; $p < 4; $p++) {
                Payment::factory()->confirmed()->create([
                    'client_id' => $client->id,
                    'service_record_id' => $records[3]->id,
                    'amount_minor' => 10000,
                    'method' => 'cash',
                    'payer_type' => 'client',
                    'paid_at' => now()->subHours(24 - $p),
                ]);
            }

            $appointment = Appointment::factory()->create([
                'client_id' => $client->id,
                'assigned_user_id' => $owner->id,
                'client_name' => $client->display_name,
                'title' => 'Follow-up Check',
                'status' => Appointment::STATUS_SCHEDULED,
                'scheduled_start_at' => now()->addDay(),
                'scheduled_end_at' => now()->addDay()->addHour(),
            ]);

            return [$client, $appointment];
        });

        // Total billed: 6 * 100000 = 600000
        // Confirmed paid: 100000 + 40000 + 40000 = 180000
        // Unpaid balance across records: 0 + 60000 + 100000 + 60000 + 100000 + 100000 = 420000
        // Unpaid records: 5
        foreach ([$owner, $staff] as $user) {
            $response = $this->actingAs($user)
                ->getJson(route('workspace.clients.preview', $client))
                ->assertOk()
                ->assertJsonPath('client.id', $client->id)
                ->assertJsonPath('client.full_name', 'Elena Cruz')
                ->assertJsonPath('client.pinned_alert', 'Allergic to latex')
                ->assertJsonPath('client.is_archived', false)
                ->assertJsonPath('financials.total_billed_centavos', 600000)
                ->assertJsonPath('financials.total_paid_centavos', 180000)
                ->assertJsonPath('financials.unpaid_balance_centavos', 420000)
                ->assertJsonPath('financials.unpaid_record_count', 5)
                ->assertJsonPath('financials.total_visits_count', 6)
                ->assertJsonPath('financials.unpaid_third_party_count', 1)
                ->assertJsonPath('upcoming_appointment.id', $appointment->id)
                ->assertJsonCount(5, 'recent_service_records')
                ->assertJsonCount(5, 'recent_payments')
                ->assertJsonPath('full_profile_url', route('workspace.clients.show', $client))
                ->assertJsonPath('log_service_url', route('workspace.clients.show', [$client, 'action' => 'log_service']));

            $recentPayments = $response->json('recent_payments');
            $this->assertIsArray($recentPayments);
            $confirmedPayment = collect($recentPayments)->firstWhere('status', Payment::STATUS_CONFIRMED);
            $pendingPayment = collect($recentPayments)->firstWhere('status', Payment::STATUS_PENDING);
            $this->assertNotNull($confirmedPayment);
            $this->assertNotNull($confirmedPayment['receipt_number'] ?? null);
            $this->assertNotNull($pendingPayment);
            $this->assertNull($pendingPayment['receipt_number'] ?? null);
            $this->assertNotNull($response->json('client.age'));
        }

        // Disable third-party payers -> unpaid_third_party_count becomes null
        $org->update(['accepts_third_party_payers' => false]);

        $this->actingAs($owner)
            ->getJson(route('workspace.clients.preview', $client))
            ->assertOk()
            ->assertJsonPath('accepts_third_party_payers', false)
            ->assertJsonPath('financials.unpaid_third_party_count', null);
    }

    public function test_archived_client_preview_returns_is_archived_true(): void
    {
        [$org, $owner] = $this->createOrgWithUsers();

        $client = app(OrganizationContext::class)->run($org->id, static function (): Client {
            $client = Client::factory()->create(['display_name' => 'Past Client']);
            $client->archive();

            return $client;
        });

        $this->actingAs($owner)
            ->getJson(route('workspace.clients.preview', $client))
            ->assertOk()
            ->assertJsonPath('client.is_archived', true)
            ->assertJsonPath('client.tags.0', 'Archived');
    }
}
