<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeFormVersion;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class DataTableEnhancementsTest extends TestCase
{
    use RefreshDatabase;

    public function test_per_page_is_validated_and_clamped_across_paginated_workspace_endpoints(): void
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        $context->run($org->id, function () use ($owner): void {
            $clients = Client::factory()->count(15)->create();

            foreach ($clients as $index => $client) {
                $record = ServiceRecord::query()->create([
                    'client_id' => $client->id,
                    'recorded_by' => $owner->id,
                    'title' => "Visit {$index}",
                    'occurred_at' => now()->subHours($index),
                    'next_follow_up_at' => now()->addDays($index + 1)->format('Y-m-d'),
                ]);

                Payment::query()->create([
                    'client_id' => $client->id,
                    'service_record_id' => $record->id,
                    'recorded_by' => $owner->id,
                    'amount_minor' => 50000,
                    'currency' => 'PHP',
                    'method' => 'hmo',
                    'payer_type' => 'third_party',
                    'payer_name' => 'Maxicare',
                    'status' => Payment::STATUS_PENDING,
                ]);
            }

            $form = IntakeForm::factory()->published()->create();
            $version = IntakeFormVersion::factory()->for($form)->create();
            IntakeSubmission::factory()->count(12)->for($form)->for($version, 'formVersion')->create();

            for ($i = 0; $i < 12; $i++) {
                AuditLog::record('clients', 'client_checked', "Audit entry {$i}", causer: $owner);
            }
        });

        // Clamped high (99999 -> 100) and clamped low (2 -> 10)
        $this->actingAs($owner)
            ->get(route('workspace.clients.index', ['per_page' => 99999]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.perPage', 100)
                ->where('clients.perPage', 100)
                ->has('clients.data', 15),
            );

        $this->actingAs($owner)
            ->get(route('workspace.clients.index', ['per_page' => 2]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('filters.perPage', 10)
                ->where('clients.perPage', 10)
                ->has('clients.data', 10),
            );

        foreach ([
            ['route' => 'workspace.check-ins.index', 'prop' => 'submissions'],
            ['route' => 'workspace.follow-ups.index', 'prop' => 'followUps'],
            ['route' => 'workspace.service-records.index', 'prop' => 'records'],
            ['route' => 'workspace.payments.index', 'prop' => 'payments'],
            ['route' => 'workspace.receivables.index', 'prop' => 'receivables'],
            ['route' => 'workspace.activity-log.index', 'prop' => 'activities'],
        ] as $endpoint) {
            $this->actingAs($owner)
                ->get(route($endpoint['route'], ['per_page' => 10]))
                ->assertOk()
                ->assertInertia(fn (Assert $page) => $page
                    ->where('filters.perPage', 10)
                    ->has("{$endpoint['prop']}.data", 10),
                );
        }
    }

    public function test_table_print_endpoints_enforce_org_isolation_permissions_and_filters(): void
    {
        $context = app(OrganizationContext::class);
        $orgA = Organization::factory()->create(['name' => 'Org Alpha']);
        $orgB = Organization::factory()->create(['name' => 'Org Beta']);

        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create();
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();

        $clientA = null;
        $clientB = null;

        $context->run($orgA->id, function () use ($ownerA, &$clientA): void {
            $clientA = Client::factory()->create(['display_name' => 'Alpha Unique Patient']);
            $otherA = Client::factory()->create(['display_name' => 'Alpha Second Patient']);

            $catalog = ServiceCatalogItem::query()->create([
                'name' => 'Alpha Cleaning',
                'category' => 'Preventive',
                'default_price_minor' => 100000,
                'default_duration_minutes' => 30,
                'is_active' => true,
            ]);

            $record = ServiceRecord::query()->create([
                'client_id' => $clientA->id,
                'service_catalog_item_id' => $catalog->id,
                'recorded_by' => $ownerA->id,
                'title' => 'Alpha Cleaning',
                'occurred_at' => now(),
                'next_follow_up_at' => now()->addDays(2)->format('Y-m-d'),
            ]);

            Appointment::query()->create([
                'client_id' => $clientA->id,
                'client_name' => $clientA->display_name,
                'title' => 'Alpha Cleaning',
                'scheduled_start_at' => now(),
                'scheduled_end_at' => now()->addMinutes(30),
                'booking_type' => Appointment::BOOKING_SCHEDULED,
                'status' => Appointment::STATUS_SCHEDULED,
            ]);

            Payment::query()->create([
                'client_id' => $clientA->id,
                'service_record_id' => $record->id,
                'recorded_by' => $ownerA->id,
                'amount_minor' => 100000,
                'currency' => 'PHP',
                'method' => 'hmo',
                'payer_type' => 'third_party',
                'payer_name' => 'Maxicare',
                'status' => Payment::STATUS_PENDING,
            ]);

            $form = IntakeForm::factory()->published()->create();
            $version = IntakeFormVersion::factory()->for($form)->create();
            IntakeSubmission::factory()->for($form)->for($version, 'formVersion')->create();

            AuditLog::record('clients', 'client_created', 'Created Alpha client', causer: $ownerA);
        });

        $context->run($orgB->id, function () use (&$clientB): void {
            $clientB = Client::factory()->create(['display_name' => 'Beta Secret Patient']);
        });

        // Cross-org IDs passed to print are ignored; filter search is respected
        $this->actingAs($staffA)
            ->get(route('workspace.clients.print', ['search' => 'Alpha Unique']))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/print/table-report')
                ->where('organization.name', 'Org Alpha')
                ->where('totalCount', 1)
                ->where('rows.0.name', 'Alpha Unique Patient'),
            );

        $this->actingAs($staffA)
            ->get(route('workspace.clients.print', ['ids' => "{$clientA->id},{$clientB->id}"]))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/print/table-report')
                ->where('totalCount', 1)
                ->where('rows.0.name', 'Alpha Unique Patient'),
            );

        // Staff can print operational tables
        foreach ([
            'workspace.appointments.print',
            'workspace.check-ins.print',
            'workspace.follow-ups.print',
            'workspace.service-records.table-print',
            'workspace.payments.table-print',
            'workspace.receivables.print',
            'workspace.service-catalog.print',
        ] as $routeName) {
            $this->actingAs($staffA)
                ->get(route($routeName))
                ->assertOk()
                ->assertInertia(fn (Assert $page) => $page
                    ->component('workspace/print/table-report'),
                );
        }

        // Staff is blocked from activity-log/print; owner succeeds
        $this->actingAs($staffA)
            ->get(route('workspace.activity-log.print'))
            ->assertForbidden();

        $this->actingAs($ownerA)
            ->get(route('workspace.activity-log.print'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/print/table-report'),
            );
    }
}
