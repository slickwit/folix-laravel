<?php

namespace Tests\Feature\Api;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Services\PaymentReceiptService;
use App\Support\OrganizationContext;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class DesktopSyncTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $orgOverrides
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithMembers(array $orgOverrides = []): array
    {
        $name = is_string($orgOverrides['name'] ?? null) ? $orgOverrides['name'] : 'Folix Dental';

        $organization = Organization::query()->create(array_merge([
            'name' => $name,
            'slogan' => 'Care Made Simple',
            'address' => '123 Ayala Ave, Makati',
            'contact_email' => 'hello@folix.test',
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(5)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'is_vat_registered' => true,
            'accepts_third_party_payers' => true,
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ], $orgOverrides));

        $owner = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create([
            'password' => 'secret-pass-123',
        ]);
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create([
            'password' => 'secret-pass-123',
        ]);

        return [$organization, $owner, $staff];
    }

    private function loginDesktop(User $user, string $deviceId, string $deviceName = 'Front Desk PC'): string
    {
        $response = $this->postJson('/api/v1/desktop/auth/login', [
            'email' => $user->email,
            'password' => 'secret-pass-123',
            'device_id' => $deviceId,
            'device_name' => $deviceName,
        ])->assertOk();

        $token = $response->json('token');
        $this->assertIsString($token);

        return $token;
    }

    public function test_auth_lifecycle_revocation_and_invalid_credentials(): void
    {
        [$organization, $owner] = $this->createOrgWithMembers();
        $deviceA = (string) Str::uuid();
        $deviceB = (string) Str::uuid();

        $this->postJson('/api/v1/desktop/auth/login', [
            'email' => $owner->email,
            'password' => 'wrong-password',
            'device_id' => $deviceA,
        ])->assertUnauthorized();

        $this->postJson('/api/v1/desktop/auth/login', [
            'email' => 'not-an-email',
            'password' => '',
            'device_id' => 'not-a-uuid',
        ])->assertUnprocessable();

        $tokenA1 = $this->loginDesktop($owner, $deviceA, 'Counter 1');
        $tokenB = $this->loginDesktop($owner, $deviceB, 'Counter 2');

        $this->withToken($tokenA1)
            ->getJson('/api/v1/desktop/auth/me')
            ->assertOk()
            ->assertJsonPath('user.email', $owner->email)
            ->assertJsonPath('organization.id', $organization->id)
            ->assertJsonPath('organization.tax_status', 'vat_registered')
            ->assertJsonPath('organization.slogan', 'Care Made Simple')
            ->assertJsonPath('organization.address', '123 Ayala Ave, Makati')
            ->assertJsonPath('organization.contact_email', 'hello@folix.test')
            ->assertJsonStructure([
                'server_time',
                'user' => ['id', 'name', 'email', 'role', 'permissions'],
                'organization' => ['id', 'name', 'tax_status', 'terminology', 'enabled_modules'],
            ]);

        // Re-logging in on Device A revokes only Device A's previous token.
        $tokenA2 = $this->loginDesktop($owner, $deviceA, 'Counter 1');
        $this->assertSame(2, $owner->tokens()->count());

        $this->app['auth']->forgetGuards();
        $this->withToken($tokenA1)->getJson('/api/v1/desktop/auth/me')->assertUnauthorized();

        $this->app['auth']->forgetGuards();
        $this->withToken($tokenB)->getJson('/api/v1/desktop/auth/me')->assertOk();

        // Logout revokes only the current token (Device A2), leaving Device B active.
        $this->app['auth']->forgetGuards();
        $this->withToken($tokenA2)->postJson('/api/v1/desktop/auth/logout')->assertOk();

        $this->app['auth']->forgetGuards();
        $this->withToken($tokenA2)->getJson('/api/v1/desktop/auth/me')->assertUnauthorized();

        $this->app['auth']->forgetGuards();
        $this->withToken($tokenB)->getJson('/api/v1/desktop/auth/me')->assertOk();

        // Deactivated user cannot log in.
        $deactivated = User::factory()->deactivated()->memberOf($organization, OrganizationRole::Staff->value)->create([
            'password' => 'secret-pass-123',
        ]);
        $this->postJson('/api/v1/desktop/auth/login', [
            'email' => $deactivated->email,
            'password' => 'secret-pass-123',
            'device_id' => (string) Str::uuid(),
        ])->assertForbidden();
    }

    public function test_initial_bootstrap_and_delta_pull_with_server_time_cursor(): void
    {
        [$organization, $owner] = $this->createOrgWithMembers();
        $token = $this->loginDesktop($owner, (string) Str::uuid());

        $context = app(OrganizationContext::class);
        $context->run($organization->id, function () use ($owner): void {
            ServiceCatalogItem::query()->create([
                'name' => 'Oral Prophylaxis',
                'category' => 'Preventive',
                'default_price_minor' => 150000,
                'default_summary' => 'Routine cleaning',
                'default_detailed_notes' => 'Scaling and polishing',
                'default_follow_up_days' => 180,
                'is_active' => true,
            ]);

            $client = Client::query()->create([
                'display_name' => 'Juan Dela Cruz',
                'phone' => '09171234567',
            ]);

            $toArchive = Client::query()->create([
                'display_name' => 'Archived Later',
                'phone' => '09170000000',
            ]);

            // Inside rolling window (-30d .. +60d)
            Appointment::query()->create([
                'client_id' => $client->id,
                'assigned_user_id' => $owner->id,
                'client_name' => $client->display_name,
                'title' => 'Cleaning Visit',
                'scheduled_start_at' => now()->addDays(2),
                'scheduled_end_at' => now()->addDays(2)->addMinutes(30),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'status' => Appointment::STATUS_SCHEDULED,
            ]);

            // Outside rolling window (> 30 days ago and > 60 days ahead)
            Appointment::query()->create([
                'client_id' => $client->id,
                'client_name' => $client->display_name,
                'title' => 'Old Appointment',
                'scheduled_start_at' => now()->subDays(45),
                'scheduled_end_at' => now()->subDays(45)->addMinutes(30),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'status' => Appointment::STATUS_COMPLETED,
            ]);
            Appointment::query()->create([
                'client_id' => $client->id,
                'client_name' => $client->display_name,
                'title' => 'Far Future Appointment',
                'scheduled_start_at' => now()->addDays(90),
                'scheduled_end_at' => now()->addDays(90)->addMinutes(30),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'status' => Appointment::STATUS_SCHEDULED,
            ]);

            // Keep archived target accessible via metadata check in delta test below.
            $toArchive->refresh();
        });

        $initial = $this->withToken($token)
            ->getJson('/api/v1/desktop/bootstrap')
            ->assertOk()
            ->assertJsonPath('is_delta', false)
            ->assertJsonCount(1, 'services')
            ->assertJsonPath('services.0.default_fee_centavos', 150000)
            ->assertJsonPath('services.0.default_summary', 'Routine cleaning')
            ->assertJsonPath('services.0.default_notes', 'Scaling and polishing')
            ->assertJsonPath('services.0.default_followup_days', 180)
            ->assertJsonCount(2, 'clients')
            ->assertJsonCount(1, 'appointments')
            ->assertJsonPath('appointments.0.title', 'Cleaning Visit');

        $cursor = (string) $initial->json('server_time');
        $this->assertNotEmpty($cursor);

        $this->travel(5)->seconds();

        $newClientId = '';
        $archivedClientId = '';
        $context->run($organization->id, function () use (&$newClientId, &$archivedClientId): void {
            $newClient = Client::query()->create([
                'display_name' => 'Maria Clara',
                'phone' => '09189998888',
            ]);
            $newClientId = $newClient->id;

            $toArchive = Client::query()->where('display_name', 'Archived Later')->firstOrFail();
            $toArchive->archive();
            $archivedClientId = $toArchive->id;
        });

        $this->app['auth']->forgetGuards();
        $delta = $this->withToken($token)
            ->getJson('/api/v1/desktop/bootstrap?since='.urlencode($cursor))
            ->assertOk()
            ->assertJsonPath('is_delta', true)
            ->assertJsonPath('organization', null)
            ->assertJsonCount(1, 'clients')
            ->assertJsonPath('clients.0.id', $newClientId)
            ->assertJsonCount(0, 'appointments')
            ->assertJsonPath('deleted_ids.clients.0', $archivedClientId);

        $nextCursor = (string) $delta->json('server_time');
        $this->assertTrue(CarbonImmutable::parse($nextCursor)->gt(CarbonImmutable::parse($cursor)));
    }

    public function test_full_offline_chain_in_single_batch_enforces_vat_senior_math_and_receipt(): void
    {
        [$organization, $owner] = $this->createOrgWithMembers(['is_vat_registered' => true]);
        $deviceId = (string) Str::uuid();
        $token = $this->loginDesktop($owner, $deviceId);

        $localClientId = (string) Str::uuid();
        $localAppointmentId = (string) Str::uuid();
        $localRecordId = (string) Str::uuid();
        $localPaymentId = (string) Str::uuid();

        $response = $this->withToken($token)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceId,
                'operations' => [
                    [
                        'idempotency_key' => 'idem-chain-client-1',
                        'entity_type' => 'client',
                        'entity_id' => $localClientId,
                        'action' => 'create',
                        'payload' => [
                            'full_name' => 'Lola Nena Reyes',
                            'phone' => '09171112222',
                            'pinned_alert' => 'Allergic to penicillin',
                        ],
                    ],
                    [
                        'idempotency_key' => 'idem-chain-appt-1',
                        'entity_type' => 'appointment',
                        'entity_id' => $localAppointmentId,
                        'action' => 'create',
                        'payload' => [
                            'client_id' => $localClientId,
                            'provider_id' => (string) $owner->id,
                            'title' => 'Tooth Extraction',
                            'scheduled_at' => now()->toIso8601String(),
                            'appointment_type' => 'walk_in',
                        ],
                    ],
                    [
                        'idempotency_key' => 'idem-chain-appt-status-1',
                        'entity_type' => 'appointment',
                        'entity_id' => $localAppointmentId,
                        'action' => 'update_status',
                        'payload' => [
                            'status' => Appointment::STATUS_CHECKED_IN,
                        ],
                    ],
                    [
                        'idempotency_key' => 'idem-chain-record-1',
                        'entity_type' => 'service_record',
                        'entity_id' => $localRecordId,
                        'action' => 'create',
                        'payload' => [
                            'client_id' => $localClientId,
                            'appointment_id' => $localAppointmentId,
                            'service_name' => 'Tooth Extraction',
                            'gross_fee_centavos' => 112000,
                            'discount_type' => 'senior_citizen',
                            'osca_pwd_id' => 'OSCA-99887',
                            'summary' => 'Simple extraction completed.',
                        ],
                    ],
                    [
                        'idempotency_key' => 'idem-chain-payment-1',
                        'entity_type' => 'payment',
                        'entity_id' => $localPaymentId,
                        'action' => 'create',
                        'payload' => [
                            'client_id' => $localClientId,
                            'service_record_id' => $localRecordId,
                            'amount_centavos' => 80000,
                            'method' => 'cash',
                            'status' => 'confirmed',
                            'provisional_receipt_no' => 'PR-LOCAL-001',
                        ],
                    ],
                ],
            ])
            ->assertOk()
            ->assertJsonCount(5, 'results');

        $results = $response->json('results');

        $this->assertSame('applied', $results[0]['status']);
        $this->assertSame($localClientId, $results[0]['local_id']);
        $this->assertNotEmpty($results[0]['server_id']);

        $this->assertSame('applied', $results[1]['status']);
        $this->assertSame($results[0]['server_id'], $results[1]['record']['client_id']);

        $this->assertSame('applied', $results[2]['status']);
        $this->assertSame(Appointment::STATUS_CHECKED_IN, $results[2]['record']['status']);

        // VAT-registered SC 20%: gross 112000 -> VAT exempt base 100000 -> VAT exempt 12000 -> 20% discount 20000 -> net 80000
        $this->assertSame('applied', $results[3]['status']);
        $this->assertSame(112000, $results[3]['record']['gross_fee_centavos']);
        $this->assertSame(12000, $results[3]['record']['vat_exempt_centavos']);
        $this->assertSame(20000, $results[3]['record']['discount_amount_centavos']);
        $this->assertSame(80000, $results[3]['record']['net_payable_centavos']);
        $this->assertTrue($results[3]['record']['is_vat_exempt_applied']);
        $this->assertSame('OSCA-99887', $results[3]['record']['osca_pwd_id']);

        // Payment: authoritative AR receipt number + preserved provisional_receipt_no
        $this->assertSame('applied', $results[4]['status']);
        $this->assertSame('PR-LOCAL-001', $results[4]['record']['provisional_receipt_no']);
        $officialReceiptNo = $results[4]['record']['official_receipt_no'];
        $this->assertMatchesRegularExpression('/^AR-\d{8}-[A-Z0-9]{6}$/', (string) $officialReceiptNo);

        app(OrganizationContext::class)->run($organization->id, function () use ($results, $officialReceiptNo, $organization): void {
            $payment = Payment::query()->findOrFail($results[4]['server_id']);
            $this->assertSame($officialReceiptNo, PaymentReceiptService::receiptNumberFor($organization, $payment));
            $this->assertGreaterThanOrEqual(4, Activity::query()->count());
        });
    }

    public function test_idempotency_replay_returns_cached_result_without_duplicate_payment(): void
    {
        [$organization, $owner] = $this->createOrgWithMembers();
        $deviceId = (string) Str::uuid();
        $token = $this->loginDesktop($owner, $deviceId);

        $clientId = '';
        $recordId = '';
        app(OrganizationContext::class)->run($organization->id, function () use ($owner, &$clientId, &$recordId): void {
            $client = Client::query()->create(['display_name' => 'Replay Client']);
            $record = ServiceRecord::query()->create([
                'client_id' => $client->id,
                'recorded_by' => $owner->id,
                'title' => 'Consultation',
                'gross_amount_minor' => 100000,
                'billed_amount_minor' => 100000,
                'occurred_at' => now(),
            ]);
            $clientId = $client->id;
            $recordId = $record->id;
        });

        $operation = [
            'idempotency_key' => 'idem-payment-replay-001',
            'entity_type' => 'payment',
            'entity_id' => (string) Str::uuid(),
            'action' => 'create',
            'payload' => [
                'client_id' => $clientId,
                'service_record_id' => $recordId,
                'amount_centavos' => 50000,
                'method' => 'gcash',
                'status' => 'confirmed',
                'provisional_receipt_no' => 'PR-REPLAY-1',
            ],
        ];

        $first = $this->withToken($token)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceId,
                'operations' => [$operation],
            ])
            ->assertOk()
            ->assertJsonPath('results.0.status', 'applied')
            ->assertJsonPath('results.0.replayed', false);

        $second = $this->withToken($token)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceId,
                'operations' => [$operation],
            ])
            ->assertOk()
            ->assertJsonPath('results.0.status', 'applied')
            ->assertJsonPath('results.0.replayed', true)
            ->assertJsonPath('results.0.server_id', $first->json('results.0.server_id'))
            ->assertJsonPath('results.0.record.official_receipt_no', $first->json('results.0.record.official_receipt_no'));

        $this->assertSame($first->json('results.0.server_id'), $second->json('results.0.server_id'));

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $this->assertSame(1, Payment::query()->count());
        });
    }

    public function test_overpayment_conflict_is_isolated_without_rolling_back_siblings(): void
    {
        [$organization, $owner] = $this->createOrgWithMembers();
        $deviceId = (string) Str::uuid();
        $token = $this->loginDesktop($owner, $deviceId);

        $clientId = '';
        $recordId = '';
        app(OrganizationContext::class)->run($organization->id, function () use ($owner, &$clientId, &$recordId): void {
            $client = Client::query()->create(['display_name' => 'Existing Client']);
            $record = ServiceRecord::query()->create([
                'client_id' => $client->id,
                'recorded_by' => $owner->id,
                'title' => 'Filling',
                'gross_amount_minor' => 100000,
                'billed_amount_minor' => 100000,
                'occurred_at' => now(),
            ]);
            Payment::query()->create([
                'client_id' => $client->id,
                'service_record_id' => $record->id,
                'amount_minor' => 100000,
                'currency' => 'PHP',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => now(),
            ]);
            $clientId = $client->id;
            $recordId = $record->id;
        });

        $response = $this->withToken($token)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceId,
                'operations' => [
                    [
                        'idempotency_key' => 'idem-iso-client-before',
                        'entity_type' => 'client',
                        'entity_id' => (string) Str::uuid(),
                        'action' => 'create',
                        'payload' => ['full_name' => 'Valid Client Before'],
                    ],
                    [
                        'idempotency_key' => 'idem-iso-overpay',
                        'entity_type' => 'payment',
                        'entity_id' => (string) Str::uuid(),
                        'action' => 'create',
                        'payload' => [
                            'client_id' => $clientId,
                            'service_record_id' => $recordId,
                            'amount_centavos' => 25000,
                            'method' => 'cash',
                            'status' => 'confirmed',
                        ],
                    ],
                    [
                        'idempotency_key' => 'idem-iso-client-after',
                        'entity_type' => 'client',
                        'entity_id' => (string) Str::uuid(),
                        'action' => 'create',
                        'payload' => ['full_name' => 'Valid Client After'],
                    ],
                ],
            ])
            ->assertOk();

        $results = $response->json('results');
        $this->assertSame('applied', $results[0]['status']);
        $this->assertSame('conflict', $results[1]['status']);
        $this->assertSame('overpayment', $results[1]['error_code']);
        $this->assertSame(0, $results[1]['record']['remaining_balance_centavos']);
        $this->assertSame($recordId, $results[1]['record']['service_record']['id']);
        $this->assertSame('applied', $results[2]['status']);

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $this->assertSame(3, Client::query()->count());
            $this->assertSame(1, Payment::query()->count());
        });
    }

    public function test_cross_tenant_isolation_prevents_reading_or_mutating_other_org(): void
    {
        [$orgA] = $this->createOrgWithMembers(['name' => 'Clinic Alpha']);
        [$orgB, $ownerB] = $this->createOrgWithMembers(['name' => 'Clinic Beta']);

        $orgAClientId = '';
        $orgAAppointmentId = '';
        $orgARecordId = '';
        app(OrganizationContext::class)->run($orgA->id, function () use (&$orgAClientId, &$orgAAppointmentId, &$orgARecordId): void {
            $client = Client::query()->create(['display_name' => 'Secret Alpha Client']);
            $appointment = Appointment::query()->create([
                'client_id' => $client->id,
                'client_name' => $client->display_name,
                'title' => 'Alpha Visit',
                'scheduled_start_at' => now()->addDay(),
                'scheduled_end_at' => now()->addDay()->addMinutes(30),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'status' => Appointment::STATUS_SCHEDULED,
            ]);
            $record = ServiceRecord::query()->create([
                'client_id' => $client->id,
                'title' => 'Alpha Procedure',
                'gross_amount_minor' => 50000,
                'billed_amount_minor' => 50000,
                'occurred_at' => now(),
            ]);
            $orgAClientId = $client->id;
            $orgAAppointmentId = $appointment->id;
            $orgARecordId = $record->id;
        });

        $deviceB = (string) Str::uuid();
        $tokenB = $this->loginDesktop($ownerB, $deviceB);

        $this->withToken($tokenB)
            ->getJson('/api/v1/desktop/bootstrap')
            ->assertOk()
            ->assertJsonPath('organization.id', $orgB->id)
            ->assertJsonCount(0, 'clients')
            ->assertJsonCount(0, 'appointments')
            ->assertJsonCount(0, 'service_records');

        $this->app['auth']->forgetGuards();
        $response = $this->withToken($tokenB)
            ->postJson('/api/v1/desktop/sync', [
                'device_id' => $deviceB,
                'operations' => [
                    [
                        'idempotency_key' => 'idem-xtenant-client',
                        'entity_type' => 'client',
                        'entity_id' => $orgAClientId,
                        'action' => 'update',
                        'payload' => ['full_name' => 'Hijacked'],
                    ],
                    [
                        'idempotency_key' => 'idem-xtenant-appt',
                        'entity_type' => 'appointment',
                        'entity_id' => $orgAAppointmentId,
                        'action' => 'update_status',
                        'payload' => ['status' => Appointment::STATUS_CANCELLED],
                    ],
                    [
                        'idempotency_key' => 'idem-xtenant-record',
                        'entity_type' => 'service_record',
                        'entity_id' => (string) Str::uuid(),
                        'action' => 'create',
                        'payload' => [
                            'client_id' => $orgAClientId,
                            'service_name' => 'Injected',
                            'gross_fee_centavos' => 10000,
                        ],
                    ],
                    [
                        'idempotency_key' => 'idem-xtenant-payment',
                        'entity_type' => 'payment',
                        'entity_id' => (string) Str::uuid(),
                        'action' => 'create',
                        'payload' => [
                            'client_id' => $orgAClientId,
                            'service_record_id' => $orgARecordId,
                            'amount_centavos' => 10000,
                            'method' => 'cash',
                        ],
                    ],
                ],
            ])
            ->assertOk();

        foreach ($response->json('results') as $result) {
            $this->assertSame('rejected', $result['status']);
            $this->assertSame('not_found', $result['error_code']);
        }

        app(OrganizationContext::class)->run($orgA->id, function () use ($orgAClientId, $orgAAppointmentId): void {
            $this->assertSame('Secret Alpha Client', Client::query()->findOrFail($orgAClientId)->display_name);
            $this->assertSame(Appointment::STATUS_SCHEDULED, Appointment::query()->findOrFail($orgAAppointmentId)->status);
            $this->assertSame(1, ServiceRecord::query()->count());
            $this->assertSame(0, Payment::query()->count());
        });
    }
}
