<?php

namespace Tests\Feature\Workspace;

use App\Enums\OrganizationRole;
use App\Models\Activity;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\Organization;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class ClientImportantAlertsTest extends TestCase
{
    use RefreshDatabase;

    public function test_can_create_update_and_clear_important_alerts_with_activity_log(): void
    {
        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        // 1. Create with alert (whitespace trimmed).
        $this->actingAs($staff)
            ->post(route('workspace.clients.store'), [
                'display_name' => 'Maria Santos',
                'important_alerts' => "  Allergic to Lidocaine\nMuzzle needed  ",
            ])
            ->assertRedirect();

        $client = app(OrganizationContext::class)->run($org->id, fn (): Client => Client::query()->firstOrFail());
        $this->assertSame("Allergic to Lidocaine\nMuzzle needed", $client->important_alerts);

        // 2. Quick-update alert via dedicated endpoint.
        $this->actingAs($staff)
            ->patch(route('workspace.clients.alerts.update', $client), [
                'important_alerts' => 'Sensitive scalp',
            ])
            ->assertRedirect();

        $this->assertSame('Sensitive scalp', $client->refresh()->important_alerts);

        // 3. Whitespace-only clears to null.
        $this->actingAs($staff)
            ->patch(route('workspace.clients.alerts.update', $client), [
                'important_alerts' => '   ',
            ])
            ->assertRedirect();

        $this->assertNull($client->refresh()->important_alerts);

        app(OrganizationContext::class)->run($org->id, function (): void {
            $this->assertSame(
                1,
                Activity::query()->where('log_name', 'clients')->where('event', 'alert_updated')->count(),
            );
            $this->assertSame(
                1,
                Activity::query()->where('log_name', 'clients')->where('event', 'alert_cleared')->count(),
            );
        });
    }

    public function test_validates_max_length_and_enforces_tenant_isolation(): void
    {
        $orgA = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $orgB = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $staffA = User::factory()->memberOf($orgA, OrganizationRole::Staff->value)->create();

        $clientA = app(OrganizationContext::class)->run($orgA->id, fn (): Client => Client::factory()->create());
        $clientB = app(OrganizationContext::class)->run($orgB->id, fn (): Client => Client::factory()->create());

        $this->actingAs($staffA)
            ->patchJson(route('workspace.clients.alerts.update', $clientA), [
                'important_alerts' => str_repeat('a', 1001),
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('important_alerts');

        $this->actingAs($staffA)
            ->patchJson(route('workspace.clients.alerts.update', $clientB), [
                'important_alerts' => 'Cross-org attempt',
            ])
            ->assertNotFound();
    }

    public function test_profile_print_and_appointments_expose_important_alerts_without_lazy_loading(): void
    {
        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
        ]);
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $client = app(OrganizationContext::class)->run($org->id, function (): Client {
            $client = Client::factory()->create([
                'display_name' => 'Elena Cruz',
                'important_alerts' => 'Allergic to Penicillin',
            ]);

            $start = now('Asia/Manila')->setTime(10, 0)->utc();
            Appointment::factory()->create([
                'client_id' => $client->id,
                'client_name' => $client->display_name,
                'scheduled_start_at' => $start,
                'scheduled_end_at' => $start->copy()->addMinutes(30),
            ]);

            return $client;
        });

        $this->actingAs($staff)
            ->get(route('workspace.clients.show', $client))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('client.importantAlerts', 'Allergic to Penicillin')
            );

        $this->actingAs($staff)
            ->get(route('workspace.clients.print-profile', $client))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('client.importantAlerts', 'Allergic to Penicillin')
            );

        $this->actingAs($staff)
            ->get(route('workspace.appointments.index'))
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->where('appointments.0.clientImportantAlerts', 'Allergic to Penicillin')
            );
    }
}
