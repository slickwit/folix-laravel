<?php

namespace Tests\Feature\Models\Concerns;

use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Support\OrganizationContext;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class BelongsToOrganizationTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array<string, array{0: class-string}>
     */
    public static function tenantModelClasses(): array
    {
        return [
            'client' => [Client::class],
            'intake form' => [IntakeForm::class],
            'intake submission' => [IntakeSubmission::class],
            'service record' => [ServiceRecord::class],
            'payment' => [Payment::class],
        ];
    }

    /**
     * @param  class-string  $modelClass
     */
    #[DataProvider('tenantModelClasses')]
    public function test_returns_no_records_when_organization_context_is_unset(string $modelClass): void
    {
        $organization = Organization::factory()->create();
        app(OrganizationContext::class)->run($organization->id, function () use ($modelClass): void {
            $modelClass::factory()->create();
        });

        $count = $modelClass::query()->count();

        $this->assertSame(0, $count);
    }

    public function test_rejects_creating_tenant_record_when_organization_context_is_unset(): void
    {
        $this->expectException(LogicException::class);
        $this->expectExceptionMessage('An organization context is required to create this record.');

        Client::factory()->create();
    }

    public function test_scopes_queries_to_the_active_organization_only(): void
    {
        $context = app(OrganizationContext::class);
        $firstOrg = Organization::factory()->create();
        $secondOrg = Organization::factory()->create();

        $firstClient = $context->run($firstOrg->id, fn (): Client => Client::factory()->create(['display_name' => 'First Org Client']));
        $secondClient = $context->run($secondOrg->id, fn (): Client => Client::factory()->create(['display_name' => 'Second Org Client']));

        $visibleIds = $context->run($firstOrg->id, fn (): array => Client::query()->pluck('id')->all());
        $crossTenantLookup = $context->run($firstOrg->id, fn (): ?Client => Client::query()->find($secondClient->id));

        $this->assertSame([$firstClient->id], $visibleIds);
        $this->assertNull($crossTenantLookup);
    }

    public function test_rejects_creating_record_for_a_different_organization_than_active_context(): void
    {
        $context = app(OrganizationContext::class);
        $activeOrg = Organization::factory()->create();
        $otherOrg = Organization::factory()->create();

        $this->expectException(LogicException::class);
        $this->expectExceptionMessage('The record organization must match the active organization context.');

        $context->run($activeOrg->id, fn (): Client => Client::factory()->create([
            'organization_id' => $otherOrg->id,
        ]));
    }

    public function test_database_rejects_cross_organization_foreign_key_links(): void
    {
        $context = app(OrganizationContext::class);
        $firstOrg = Organization::factory()->create();
        $secondOrg = Organization::factory()->create();

        $secondOrgClient = $context->run($secondOrg->id, fn (): Client => Client::factory()->create());

        $this->expectException(QueryException::class);

        DB::table('payments')->insert([
            'id' => '01J00000000000000000000001',
            'organization_id' => $firstOrg->id,
            'client_id' => $secondOrgClient->id,
            'amount_minor' => 100000,
            'currency' => 'PHP',
            'method' => 'cash',
            'status' => Payment::STATUS_PENDING,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_database_rejects_payment_linked_to_service_record_of_another_client(): void
    {
        $context = app(OrganizationContext::class);
        $organization = Organization::factory()->create();

        [$otherClient, $serviceRecord] = $context->run($organization->id, function (): array {
            $ownerClient = Client::factory()->create();
            $other = Client::factory()->create();
            $record = ServiceRecord::factory()->for($ownerClient)->create();

            return [$other, $record];
        });

        $this->expectException(QueryException::class);

        $context->run($organization->id, fn (): Payment => Payment::factory()->create([
            'client_id' => $otherClient->id,
            'service_record_id' => $serviceRecord->id,
        ]));
    }
}
