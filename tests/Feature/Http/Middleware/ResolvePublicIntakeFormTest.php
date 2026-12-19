<?php

namespace Tests\Feature\Http\Middleware;

use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\Organization;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Tests\TestCase;

class ResolvePublicIntakeFormTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Route::middleware(['web', 'intake.form'])->get(
            '/_test/intake/{intakeForm}',
            fn (IntakeForm $intakeForm, OrganizationContext $context) => response()->json([
                'form_id' => $intakeForm->id,
                'status' => $intakeForm->status,
                'organization_id' => $context->id(),
                'visible_clients' => Client::query()->count(),
            ]),
        );
    }

    public function test_resolves_published_intake_form_for_guest_and_clears_context_after_request(): void
    {
        $formOrg = Organization::factory()->create();
        $otherOrg = Organization::factory()->create();
        $context = app(OrganizationContext::class);

        $form = $context->run($formOrg->id, function (): IntakeForm {
            Client::factory()->create();

            return IntakeForm::factory()->published()->create();
        });
        $context->run($otherOrg->id, fn () => Client::factory()->count(3)->create());

        $response = $this->getJson('/_test/intake/'.strtolower($form->public_token));

        $response->assertOk()->assertExactJson([
            'form_id' => $form->id,
            'status' => IntakeForm::STATUS_PUBLISHED,
            'organization_id' => $formOrg->id,
            'visible_clients' => 1,
        ]);
        $this->assertNull($context->id());
    }

    public function test_resolves_closed_previously_published_form_so_caller_can_render_closed_notice(): void
    {
        $organization = Organization::factory()->create();
        $form = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): IntakeForm => IntakeForm::factory()->closed()->create(),
        );

        $response = $this->getJson("/_test/intake/{$form->public_token}");

        $response->assertOk()->assertJsonPath('status', IntakeForm::STATUS_CLOSED);
    }

    public function test_returns_404_when_intake_form_has_never_been_published(): void
    {
        $organization = Organization::factory()->create();
        $draft = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): IntakeForm => IntakeForm::factory()->create(),
        );

        $response = $this->getJson("/_test/intake/{$draft->public_token}");

        $response->assertNotFound();
    }

    public function test_returns_404_for_unknown_or_malformed_public_tokens(): void
    {
        $malformedResponse = $this->getJson('/_test/intake/not-a-ulid');
        $unknownResponse = $this->getJson('/_test/intake/'.Str::ulid());

        $malformedResponse->assertNotFound();
        $unknownResponse->assertNotFound();
    }
}
