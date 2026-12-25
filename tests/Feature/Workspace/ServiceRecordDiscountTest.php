<?php

namespace Tests\Feature\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ServiceRecordDiscountTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_toggle_is_vat_registered_in_organization_settings(): void
    {
        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'is_vat_registered' => false,
        ]);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        $this->actingAs($owner)
            ->post(route('organization.update'), [
                '_method' => 'PATCH',
                'name' => $org->name,
                'timezone' => 'Asia/Manila',
                'accepts_third_party_payers' => false,
                'is_vat_registered' => true,
            ])
            ->assertRedirect(route('organization.edit'));

        $this->assertTrue($org->refresh()->is_vat_registered);
    }

    public function test_server_computes_vat_sc_discount_and_preserves_snapshot_when_vat_toggles_later(): void
    {
        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'is_vat_registered' => true,
        ]);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();

        $client = app(OrganizationContext::class)->run($org->id, fn (): Client => Client::factory()->create());

        // Attempt to tamper billed_amount on client side — server must compute ₱800.00 net.
        $this->actingAs($owner)
            ->post(route('workspace.clients.service-records.store', $client), [
                'title' => 'Oral Prophylaxis',
                'occurred_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
                'billed_amount' => '1120.00',
                'discount_type' => 'senior_citizen',
                'discount_id_number' => 'OSCA-12345',
                'discount_amount_minor' => 99999,
                'vat_exempt_amount_minor' => 99999,
            ])
            ->assertRedirect(route('workspace.clients.show', $client));

        $record = app(OrganizationContext::class)->run($org->id, fn (): ServiceRecord => ServiceRecord::query()->firstOrFail());

        $this->assertSame(112000, $record->gross_amount_minor);
        $this->assertSame('senior_citizen', $record->discount_type);
        $this->assertSame(12000, $record->vat_exempt_amount_minor);
        $this->assertSame(20000, $record->discount_amount_minor);
        $this->assertSame(80000, $record->billed_amount_minor);
        $this->assertTrue($record->is_vat_exempt_applied);
        $this->assertSame('OSCA-12345', $record->discount_id_number);

        // Toggle org to Non-VAT later — existing record MUST remain unchanged.
        $org->forceFill(['is_vat_registered' => false])->save();
        $record->refresh();
        $this->assertSame(80000, $record->billed_amount_minor);
        $this->assertTrue($record->is_vat_exempt_applied);

        // Editing the record's title without changing discount type or gross preserves its snapshot!
        $this->actingAs($owner)
            ->patch(route('workspace.clients.service-records.update', [$client, $record]), [
                'title' => 'Oral Prophylaxis (Updated)',
                'occurred_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
                'billed_amount' => '1120.00',
                'discount_type' => 'senior_citizen',
                'discount_id_number' => 'OSCA-12345',
            ])
            ->assertRedirect(route('workspace.clients.show', $client));

        $record->refresh();
        $this->assertSame('Oral Prophylaxis (Updated)', $record->title);
        $this->assertSame(80000, $record->billed_amount_minor);
        $this->assertSame(12000, $record->vat_exempt_amount_minor);
        $this->assertTrue($record->is_vat_exempt_applied);
    }

    public function test_validates_fixed_exceeding_gross_and_percentage_over_100(): void
    {
        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();
        $client = app(OrganizationContext::class)->run($org->id, fn (): Client => Client::factory()->create());

        $this->actingAs($staff)
            ->postJson(route('workspace.clients.service-records.store', $client), [
                'title' => 'Consultation',
                'occurred_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
                'billed_amount' => '500.00',
                'discount_type' => 'fixed',
                'discount_value' => '600.00',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('discount_value');

        $this->actingAs($staff)
            ->postJson(route('workspace.clients.service-records.store', $client), [
                'title' => 'Consultation',
                'occurred_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
                'billed_amount' => '500.00',
                'discount_type' => 'percentage',
                'discount_value' => '150',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('discount_value');
    }

    public function test_non_vat_pwd_applies_straight_20_percent_and_profile_loads_without_lazy_loading(): void
    {
        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'is_vat_registered' => false,
        ]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();
        $client = app(OrganizationContext::class)->run($org->id, fn (): Client => Client::factory()->create());

        $this->actingAs($staff)
            ->post(route('workspace.clients.service-records.store', $client), [
                'title' => 'Checkup',
                'occurred_at' => now('Asia/Manila')->format('Y-m-d\TH:i'),
                'billed_amount' => '1000.00',
                'discount_type' => 'pwd',
                'discount_id_number' => 'PWD-7788',
            ])
            ->assertRedirect(route('workspace.clients.show', $client));

        $record = app(OrganizationContext::class)->run($org->id, fn (): ServiceRecord => ServiceRecord::query()->firstOrFail());

        $this->assertSame(100000, $record->gross_amount_minor);
        $this->assertSame(0, $record->vat_exempt_amount_minor);
        $this->assertSame(20000, $record->discount_amount_minor);
        $this->assertSame(80000, $record->billed_amount_minor);
        $this->assertFalse($record->is_vat_exempt_applied);

        $this->actingAs($staff)
            ->get(route('workspace.clients.show', $client))
            ->assertOk();
    }
}
