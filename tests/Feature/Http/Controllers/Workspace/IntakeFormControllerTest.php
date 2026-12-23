<?php

namespace Tests\Feature\Http\Controllers\Workspace;

use App\Enums\OrganizationRole;
use App\Models\IntakeForm;
use App\Models\IntakeFormVersion;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class IntakeFormControllerTest extends TestCase
{
    use RefreshDatabase;

    public function test_guests_are_redirected_and_users_without_organization_receive_forbidden(): void
    {
        $this->get(route('workspace.intake-forms.index'))
            ->assertRedirect(route('login'));

        $userWithoutOrg = User::factory()->create();

        $this->actingAs($userWithoutOrg)
            ->get(route('workspace.intake-forms.index'))
            ->assertForbidden();
    }

    public function test_renders_empty_state_and_allows_creating_a_starter_draft_form(): void
    {
        $organization = Organization::factory()->create(['name' => 'Harbor Studio']);
        $staff = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();

        $this->actingAs($staff)
            ->get(route('workspace.intake-forms.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/intake-forms/index')
                    ->where('forms', [])
                    ->where('activeForm', null),
            );

        $response = $this->actingAs($staff)
            ->post(route('workspace.intake-forms.store'));

        $form = app(OrganizationContext::class)->run(
            $organization->id,
            fn (): IntakeForm => IntakeForm::query()->firstOrFail(),
        );

        $response->assertRedirect(route('workspace.intake-forms.index', ['form' => $form->id]));

        $this->assertSame(IntakeForm::STATUS_DRAFT, $form->status);
        $this->assertNotEmpty($form->public_token);
        $this->assertSame('Consent & Authorization', $form->consent_config['title']);
    }

    public function test_index_lists_active_form_with_version_history_submission_counts_and_qr_code(): void
    {
        $organization = Organization::factory()->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $form = app(DentalPreset::class)->applyTo($organization);

        $version = app(OrganizationContext::class)->run($organization->id, function () use ($form): IntakeFormVersion {
            $v1 = $form->publish();

            $form->submit($v1, [
                'answers' => [
                    'full_name' => 'Ana Reyes',
                    'birthdate' => '1992-05-01',
                    'mobile_number' => '+63 917 000 0001',
                    'home_address' => 'Bajada, Davao City',
                    'emergency_contact_name' => 'Ben Reyes',
                    'emergency_contact_phone' => '+63 917 000 0002',
                    'reason_for_visit' => 'Check-up or cleaning',
                    'in_good_health' => true,
                    'under_medical_treatment' => false,
                ],
                'consented_at' => now(),
                'signer_name' => 'Ana Reyes',
                'signer_relationship' => 'self',
                'signature_path' => "signatures/{$form->organization_id}/v1.png",
            ]);

            return $v1;
        });

        $this->actingAs($staff)
            ->get(route('workspace.intake-forms.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/intake-forms/index')
                    ->where('activeForm.id', $form->id)
                    ->where('activeForm.status', IntakeForm::STATUS_PUBLISHED)
                    ->where('activeForm.publicToken', $form->public_token)
                    ->where('activeForm.publicIntakeUrl', route('intake.show', $form))
                    ->where('activeForm.currentVersionNumber', 1)
                    ->where('activeForm.totalSubmissionsCount', 1)
                    ->has('activeForm.versions', 1)
                    ->where('activeForm.versions.0.id', $version->id)
                    ->where('activeForm.versions.0.submissionsCount', 1)
                    ->where('activeForm.publicIntakeQrSvg', fn (string $svg): bool => str_contains($svg, '<svg')),
            );
    }

    public function test_editing_and_publishing_creates_new_version_preserves_public_token_and_keeps_old_submissions_intact(): void
    {
        $organization = Organization::factory()->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $context = app(OrganizationContext::class);

        [$form, $v1, $v1Submission] = $context->run($organization->id, function (): array {
            $form = IntakeForm::factory()->create([
                'name' => 'Initial Intake',
                'consent_config' => [
                    'title' => 'Original Privacy Notice',
                    'text' => 'Original RA 10173 consent wording.',
                    'required' => true,
                    'signature_required' => false,
                ],
            ]);
            $v1 = $form->publish();
            $submission = $form->submit($v1, [
                'answers' => [
                    'full_name' => 'Juan Dela Cruz',
                    'mobile_number' => '+63 917 111 2222',
                    'email' => 'juan@example.com',
                    'reason_for_visit' => 'Initial consultation',
                ],
                'consented_at' => now(),
            ]);

            return [$form, $v1, $submission];
        });

        $originalToken = $form->public_token;

        $updatedDefinition = [
            'sections' => [
                [
                    'key' => 'contact',
                    'title' => 'Contact details',
                    'fields' => [
                        ['key' => 'full_name', 'type' => 'text', 'label' => 'Full name', 'required' => true, 'maps_to' => 'client.display_name'],
                        ['key' => 'mobile_number', 'type' => 'tel', 'label' => 'Mobile number', 'required' => true, 'maps_to' => 'client.phone'],
                        ['key' => 'sms_opt_in', 'type' => 'checkbox', 'label' => 'Send me appointment reminders via SMS', 'required' => true],
                    ],
                ],
            ],
        ];

        $this->actingAs($staff)
            ->patch(route('workspace.intake-forms.update', $form), [
                'name' => 'Updated Intake v2',
                'publish' => true,
                'definition' => $updatedDefinition,
                'consent_config' => [
                    'title' => 'Updated RA 10173 Notice',
                    'text' => 'Updated RA 10173 privacy wording for version 2.',
                    'required' => true,
                    'signature_required' => false,
                ],
            ])
            ->assertRedirect(route('workspace.intake-forms.index', ['form' => $form->id]));

        $context->run($organization->id, function () use ($form, $v1, $v1Submission, $originalToken): void {
            $freshForm = $form->fresh();
            $this->assertNotNull($freshForm);
            $this->assertSame($originalToken, $freshForm->public_token);
            $this->assertSame(IntakeForm::STATUS_PUBLISHED, $freshForm->status);

            $versions = $freshForm->versions()->orderBy('version_number')->get();
            $this->assertCount(2, $versions);

            $freshV1 = $versions[0];
            $v2 = $versions[1];

            $this->assertSame($v1->id, $freshV1->id);
            $this->assertSame('Initial Intake', $freshV1->name);
            $this->assertSame('Original Privacy Notice', $freshV1->consent_config['title']);
            $this->assertSame('Original RA 10173 consent wording.', $freshV1->consent_config['text']);

            $this->assertSame(2, $v2->version_number);
            $this->assertSame('Updated Intake v2', $v2->name);
            $this->assertSame('Updated RA 10173 Notice', $v2->consent_config['title']);
            $this->assertSame('Updated RA 10173 privacy wording for version 2.', $v2->consent_config['text']);

            $freshSubmission = IntakeSubmission::query()->findOrFail($v1Submission->id);
            $this->assertSame($v1->id, $freshSubmission->form_version_id);
            $this->assertSame('Original Privacy Notice', $freshSubmission->consent_snapshot['title']);
            $this->assertSame('Original RA 10173 consent wording.', $freshSubmission->consent_snapshot['text']);
        });

        $v2Id = $context->run(
            $organization->id,
            fn (): string => (string) $form->versions()->where('version_number', 2)->value('id'),
        );

        $this->get(route('intake.show', $originalToken))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('intake/show')
                    ->where('version.id', $v2Id)
                    ->where('version.versionNumber', 2)
                    ->where('version.consent.title', 'Updated RA 10173 Notice')
                    ->where('version.consent.text', 'Updated RA 10173 privacy wording for version 2.'),
            );

        $this->post(route('intake.store', $originalToken), [
            'form_version_id' => $v2Id,
            'answers' => [
                'full_name' => 'Maria Santos',
                'mobile_number' => '+63 917 333 4444',
                'sms_opt_in' => true,
            ],
            'consented' => true,
        ])->assertRedirect(route('intake.show', $originalToken));

        $context->run($organization->id, function () use ($v2Id): void {
            $newSubmission = IntakeSubmission::query()->where('form_version_id', $v2Id)->firstOrFail();
            $this->assertTrue($newSubmission->answers['sms_opt_in']);
            $this->assertSame('Updated RA 10173 Notice', $newSubmission->consent_snapshot['title']);
        });
    }

    public function test_lifecycle_transitions_publish_close_and_reopen_preserve_public_token(): void
    {
        $organization = Organization::factory()->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $context = app(OrganizationContext::class);

        $form = $context->run($organization->id, fn (): IntakeForm => IntakeForm::factory()->create());
        $originalToken = $form->public_token;

        $this->actingAs($staff)
            ->post(route('workspace.intake-forms.publish', $form))
            ->assertRedirect(route('workspace.intake-forms.index', ['form' => $form->id]));

        $this->assertSame(IntakeForm::STATUS_PUBLISHED, $context->run($organization->id, fn () => $form->fresh()?->status));

        $this->actingAs($staff)
            ->post(route('workspace.intake-forms.close', $form))
            ->assertRedirect(route('workspace.intake-forms.index', ['form' => $form->id]));

        $this->assertSame(IntakeForm::STATUS_CLOSED, $context->run($organization->id, fn () => $form->fresh()?->status));

        $this->actingAs($staff)
            ->from(route('workspace.intake-forms.index'))
            ->post(route('workspace.intake-forms.publish', $form))
            ->assertRedirect(route('workspace.intake-forms.index'))
            ->assertSessionHasErrors('status');

        $this->actingAs($staff)
            ->post(route('workspace.intake-forms.reopen', $form))
            ->assertRedirect(route('workspace.intake-forms.index', ['form' => $form->id]));

        $freshForm = $context->run($organization->id, fn () => $form->fresh());
        $this->assertNotNull($freshForm);
        $this->assertSame(IntakeForm::STATUS_PUBLISHED, $freshForm->status);
        $this->assertSame($originalToken, $freshForm->public_token);
        $this->assertSame(1, $context->run($organization->id, fn () => $form->versions()->count()));
    }

    public function test_validation_protects_primary_name_field_and_requires_options_for_select_fields(): void
    {
        $organization = Organization::factory()->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Owner->value)->create();
        $form = app(OrganizationContext::class)->run($organization->id, fn (): IntakeForm => IntakeForm::factory()->published()->create());

        $this->actingAs($staff)
            ->from(route('workspace.intake-forms.index'))
            ->patch(route('workspace.intake-forms.update', $form), [
                'name' => 'Broken Form',
                'publish' => true,
                'definition' => [
                    'sections' => [
                        [
                            'key' => 'contact',
                            'title' => 'Contact',
                            'fields' => [
                                ['key' => 'preferred_time', 'type' => 'select', 'label' => 'Preferred time', 'required' => false, 'options' => []],
                            ],
                        ],
                    ],
                ],
                'consent_config' => null,
            ])
            ->assertRedirect(route('workspace.intake-forms.index'))
            ->assertSessionHasErrors([
                'definition.sections',
                'definition.sections.0.fields.0.options',
            ]);
    }

    public function test_blocks_cross_organization_access_and_mutations(): void
    {
        $orgA = Organization::factory()->create();
        $orgB = Organization::factory()->create();
        $staffB = User::factory()->memberOf($orgB, OrganizationRole::Owner->value)->create();

        $formA = app(OrganizationContext::class)->run($orgA->id, fn (): IntakeForm => IntakeForm::factory()->published()->create());

        $this->actingAs($staffB)
            ->get(route('workspace.intake-forms.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/intake-forms/index')
                    ->where('forms', [])
                    ->where('activeForm', null),
            );

        $this->actingAs($staffB)
            ->patch(route('workspace.intake-forms.update', $formA), [
                'name' => 'Hijacked',
                'publish' => true,
                'definition' => $formA->definition,
                'consent_config' => $formA->consent_config,
            ])
            ->assertNotFound();

        $this->actingAs($staffB)
            ->post(route('workspace.intake-forms.publish', $formA))
            ->assertNotFound();

        $this->actingAs($staffB)
            ->post(route('workspace.intake-forms.close', $formA))
            ->assertNotFound();

        $this->actingAs($staffB)
            ->post(route('workspace.intake-forms.reopen', $formA))
            ->assertNotFound();
    }

    public function test_staff_members_are_forbidden_from_managing_intake_forms(): void
    {
        $organization = Organization::factory()->create();
        $staff = User::factory()->memberOf($organization, OrganizationRole::Staff->value)->create();
        $form = app(OrganizationContext::class)->run($organization->id, fn (): IntakeForm => IntakeForm::factory()->published()->create());

        $this->actingAs($staff)
            ->get(route('workspace.intake-forms.index'))
            ->assertForbidden();

        $this->actingAs($staff)
            ->post(route('workspace.intake-forms.store'))
            ->assertForbidden();

        $this->actingAs($staff)
            ->patch(route('workspace.intake-forms.update', $form), [
                'name' => 'Staff Edit',
                'publish' => true,
                'definition' => $form->definition,
                'consent_config' => $form->consent_config,
            ])
            ->assertForbidden();

        $this->actingAs($staff)
            ->post(route('workspace.intake-forms.publish', $form))
            ->assertForbidden();

        $this->actingAs($staff)
            ->post(route('workspace.intake-forms.close', $form))
            ->assertForbidden();

        $this->actingAs($staff)
            ->post(route('workspace.intake-forms.reopen', $form))
            ->assertForbidden();
    }
}
