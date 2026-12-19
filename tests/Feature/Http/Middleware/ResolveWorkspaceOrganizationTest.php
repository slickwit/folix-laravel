<?php

namespace Tests\Feature\Http\Middleware;

use App\Http\Middleware\ResolveWorkspaceOrganization;
use App\Models\Client;
use App\Models\Organization;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class ResolveWorkspaceOrganizationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Route::middleware(['web', 'auth', 'organization'])->group(function (): void {
            Route::get('/_test/workspace/context', fn (OrganizationContext $context) => response()->json([
                'organization_id' => $context->id(),
                'visible_clients' => Client::query()->count(),
            ]));

            Route::get('/_test/workspace/clients/{client}', fn (Client $client) => response()->json([
                'id' => $client->id,
            ]));
        });
    }

    public function test_resolves_session_organization_when_user_is_a_member_and_clears_context_after_request(): void
    {
        $firstOrg = Organization::factory()->create();
        $secondOrg = Organization::factory()->create();
        $user = User::factory()->memberOf($firstOrg)->memberOf($secondOrg)->create();
        app(OrganizationContext::class)->run($secondOrg->id, fn () => Client::factory()->count(2)->create());

        $response = $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $secondOrg->id])
            ->getJson('/_test/workspace/context');

        $response->assertOk()->assertExactJson([
            'organization_id' => $secondOrg->id,
            'visible_clients' => 2,
        ]);
        $this->assertNull(app(OrganizationContext::class)->id());
    }

    public function test_falls_back_to_first_membership_when_session_organization_is_missing_or_unauthorized(): void
    {
        $memberOrg = Organization::factory()->create();
        $outsiderOrg = Organization::factory()->create();
        $user = User::factory()->memberOf($memberOrg)->create();

        $response = $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $outsiderOrg->id])
            ->getJson('/_test/workspace/context');

        $response->assertOk()->assertJsonPath('organization_id', $memberOrg->id);
        $response->assertSessionHas(ResolveWorkspaceOrganization::SESSION_KEY, $memberOrg->id);
    }

    public function test_forgets_stale_session_organization_when_user_has_no_memberships(): void
    {
        $outsiderOrg = Organization::factory()->create();
        $user = User::factory()->create();
        app(OrganizationContext::class)->run($outsiderOrg->id, fn () => Client::factory()->create());

        $response = $this->actingAs($user)
            ->withSession([ResolveWorkspaceOrganization::SESSION_KEY => $outsiderOrg->id])
            ->getJson('/_test/workspace/context');

        $response->assertOk()->assertExactJson([
            'organization_id' => null,
            'visible_clients' => 0,
        ]);
        $response->assertSessionMissing(ResolveWorkspaceOrganization::SESSION_KEY);
    }

    public function test_returns_404_when_route_model_binding_targets_another_organizations_client(): void
    {
        $memberOrg = Organization::factory()->create();
        $otherOrg = Organization::factory()->create();
        $user = User::factory()->memberOf($memberOrg)->create();
        $otherClient = app(OrganizationContext::class)->run($otherOrg->id, fn (): Client => Client::factory()->create());

        $response = $this->actingAs($user)->getJson("/_test/workspace/clients/{$otherClient->id}");

        $response->assertNotFound();
    }
}
