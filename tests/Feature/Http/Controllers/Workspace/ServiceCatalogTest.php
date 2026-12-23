<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceCatalogItem;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ServiceCatalogTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_manage_service_catalog_with_audit_logs_and_historical_price_immutability(): void
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create(['timezone' => 'Asia/Manila', 'default_currency' => 'PHP']);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $client = $context->run($org->id, fn (): Client => Client::factory()->create());

        // 1. Create catalog item
        $this->actingAs($owner)
            ->post(route('workspace.service-catalog.store'), [
                'name' => 'Oral Prophylaxis',
                'category' => 'Preventive',
                'description' => 'Scaling and polishing.',
                'default_price' => '1200.00',
                'default_duration_minutes' => 45,
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $item = $context->run(
            $org->id,
            fn (): ServiceCatalogItem => ServiceCatalogItem::query()->where('name', 'Oral Prophylaxis')->sole(),
        );
        $this->assertSame(120000, $item->default_price_minor);
        $this->assertSame(45, $item->default_duration_minutes);
        $this->assertTrue($item->is_active);

        // 2. Log a ServiceRecord linked to this catalog item + record Payment at ₱1,200
        $this->actingAs($owner)
            ->post(route('workspace.clients.service-records.store', $client), [
                'service_catalog_item_id' => $item->id,
                'title' => $item->name,
                'occurred_at' => '2026-12-20T10:00',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $record = $context->run(
            $org->id,
            fn (): ServiceRecord => ServiceRecord::query()->where('client_id', $client->id)->sole(),
        );
        $this->assertSame($item->id, $record->service_catalog_item_id);

        $this->actingAs($owner)
            ->post(route('workspace.payments.store'), [
                'client_id' => $client->id,
                'service_record_id' => $record->id,
                'amount' => '1200.00',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => '2026-12-20T10:30',
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $payment = $context->run(
            $org->id,
            fn (): Payment => Payment::query()->where('service_record_id', $record->id)->sole(),
        );

        // 3. Update catalog item's default_price -> historical Payment & ServiceRecord must stay unchanged
        $this->actingAs($owner)
            ->patch(route('workspace.service-catalog.update', $item), [
                'name' => 'Oral Prophylaxis (Deep)',
                'category' => 'Preventive',
                'default_price' => '1800.00',
                'default_duration_minutes' => 60,
            ])
            ->assertRedirect()
            ->assertSessionHasNoErrors();

        $item->refresh();
        $payment->refresh();
        $record->refresh();

        $this->assertSame(180000, $item->default_price_minor);
        $this->assertSame(120000, $payment->amount_minor);
        $this->assertSame('Oral Prophylaxis', $record->title);

        // 4. Archive and reactivate
        $this->actingAs($owner)
            ->post(route('workspace.service-catalog.toggle', $item))
            ->assertRedirect();
        $this->assertFalse($item->fresh()?->is_active);

        $this->actingAs($owner)
            ->post(route('workspace.service-catalog.toggle', $item))
            ->assertRedirect();
        $this->assertTrue($item->fresh()?->is_active);

        // 5. Verify activity_log entries
        $events = $context->run($org->id, fn () => Activity::query()->whereIn('event', [
            'catalog_created',
            'catalog_updated',
            'catalog_archived',
            'catalog_activated',
        ])->pluck('event')->all());

        $this->assertContains('catalog_created', $events);
        $this->assertContains('catalog_updated', $events);
        $this->assertContains('catalog_archived', $events);
        $this->assertContains('catalog_activated', $events);
    }

    public function test_staff_can_view_active_catalog_but_gets_403_on_mutations_and_cross_org_is_isolated(): void
    {
        $context = app(OrganizationContext::class);
        $orgA = Organization::factory()->create(['timezone' => 'Asia/Manila']);
        $orgB = Organization::factory()->create(['timezone' => 'Asia/Manila']);

        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();
        $ownerA = User::factory()->memberOf($orgA, OrganizationRole::Owner->value)->create();

        [$itemA, $clientA] = $context->run($orgA->id, function (): array {
            $item = ServiceCatalogItem::factory()->create(['name' => 'Consultation', 'default_price_minor' => 50000]);
            ServiceCatalogItem::factory()->archived()->create(['name' => 'Retired Service']);
            $client = Client::factory()->create();

            return [$item, $client];
        });

        $itemB = $context->run($orgB->id, fn (): ServiceCatalogItem => ServiceCatalogItem::factory()->create(['name' => 'Org B Secret Service']));

        // Staff A can view catalog index (active items) and Client Show (gets active catalog items for auto-fill)
        $this->actingAs($staffA)
            ->get(route('workspace.service-catalog.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/service-catalog/index')
                    ->where('counts.active', 1)
                    ->where('counts.archived', 1)
                    ->has('items', 1)
                    ->where('items.0.name', 'Consultation'),
            );

        $this->actingAs($staffA)
            ->get(route('workspace.clients.show', $clientA))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->has('serviceCatalogItems', 1)
                    ->where('serviceCatalogItems.0.id', $itemA->id),
            );

        // Staff A gets 403 on create / update / toggle
        $this->actingAs($staffA)
            ->post(route('workspace.service-catalog.store'), [
                'name' => 'Unauthorized',
                'default_price' => '100.00',
            ])
            ->assertForbidden();

        $this->actingAs($staffA)
            ->patch(route('workspace.service-catalog.update', $itemA), [
                'name' => 'Hacked',
                'default_price' => '100.00',
            ])
            ->assertForbidden();

        $this->actingAs($staffA)
            ->post(route('workspace.service-catalog.toggle', $itemA))
            ->assertForbidden();

        // Cross-org catalog item injection into ServiceRecord is rejected
        $this->actingAs($staffA)
            ->post(route('workspace.clients.service-records.store', $clientA), [
                'service_catalog_item_id' => $itemB->id,
                'title' => 'Attempted Cross-Org Link',
                'occurred_at' => '2026-12-20T10:00',
            ])
            ->assertSessionHasErrors('service_catalog_item_id');

        // Owner A gets 404 when trying to mutate Org B's catalog item
        $this->actingAs($ownerA)
            ->patch(route('workspace.service-catalog.update', $itemB), [
                'name' => 'Cross Org Update',
                'default_price' => '100.00',
            ])
            ->assertNotFound();

        $this->actingAs($ownerA)
            ->post(route('workspace.service-catalog.toggle', $itemB))
            ->assertNotFound();
    }
}
