<?php

namespace Tests\Feature\Models;

use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeSubmission;
use App\Models\Organization;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use LogicException;
use Tests\TestCase;

class IntakeSubmissionTest extends TestCase
{
    use RefreshDatabase;

    public function test_snapshots_the_submitted_versions_consent_even_after_newer_version_is_published(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $form = IntakeForm::factory()->create([
                'consent_config' => [
                    'text' => 'Version 1 consent wording.',
                    'required' => true,
                    'signature_required' => false,
                ],
            ]);
            $versionOne = $form->publish();

            $form->update([
                'consent_config' => [
                    'text' => 'Version 2 consent wording.',
                    'required' => true,
                    'signature_required' => false,
                ],
            ]);
            $form->publish();

            $submission = $form->submit($versionOne, [
                'answers' => ['full_name' => 'Ana Lim'],
                'consented_at' => now(),
            ]);

            $this->assertSame($versionOne->id, $submission->form_version_id);
            $this->assertSame('Version 1 consent wording.', $submission->consent_snapshot['text'] ?? null);
        });
    }

    public function test_rejects_submission_missing_required_signature_or_signer_details(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $form = IntakeForm::factory()->requiringSignature()->create();
            $version = $form->publish();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('A signature is required for this form.');

            $form->submit($version, [
                'answers' => ['full_name' => 'Ana Lim'],
                'consented_at' => now(),
            ]);
        });
    }

    public function test_rejects_submission_when_form_is_closed(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $form = IntakeForm::factory()->create();
            $version = $form->publish();
            $form->close();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('This intake form is closed or expired.');

            $form->submit($version, [
                'answers' => ['full_name' => 'Ana Lim'],
                'consented_at' => now(),
            ]);
        });
    }

    public function test_rejects_editing_submitted_answers(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $submission = IntakeSubmission::factory()->create();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Submitted responses cannot be edited. Use linkClient() to change a client link.');

            $submission->update(['answers' => ['full_name' => 'Changed Name']]);
        });
    }

    public function test_rejects_deleting_submitted_responses(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $submission = IntakeSubmission::factory()->create();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Submitted responses cannot be deleted.');

            $submission->delete();
        });
    }

    public function test_links_and_relinks_client_with_immutable_audit_trail(): void
    {
        $organization = Organization::factory()->create();
        $staff = User::factory()->memberOf($organization)->create(['name' => 'Joy Frontdesk']);

        app(OrganizationContext::class)->run($organization->id, function () use ($staff): void {
            $firstClient = Client::factory()->create();
            $secondClient = Client::factory()->create();
            $submission = IntakeSubmission::factory()->create();

            $submission->linkClient($firstClient, $staff);
            $submission->linkClient($secondClient, $staff);

            $changes = $submission->linkChanges()->get();

            $this->assertSame($secondClient->id, $submission->client_id);
            $this->assertCount(2, $changes);
            $this->assertNull($changes[0]->previous_client_id);
            $this->assertSame($firstClient->id, $changes[0]->client_id);
            $this->assertSame($firstClient->id, $changes[1]->previous_client_id);
            $this->assertSame($secondClient->id, $changes[1]->client_id);
            $this->assertSame('Joy Frontdesk', $changes[1]->changed_by_name);
        });
    }

    public function test_rejects_linking_submission_to_an_archived_client(): void
    {
        $organization = Organization::factory()->create();
        $staff = User::factory()->memberOf($organization)->create();

        app(OrganizationContext::class)->run($organization->id, function () use ($staff): void {
            $archivedClient = Client::factory()->archived()->create();
            $submission = IntakeSubmission::factory()->create();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Restore the client and use a client from the same organization.');

            $submission->linkClient($archivedClient, $staff);
        });
    }
}
