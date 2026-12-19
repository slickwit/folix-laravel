<?php

namespace Tests\Feature\Models;

use App\Models\IntakeForm;
use App\Models\Organization;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use LogicException;
use Tests\TestCase;

class IntakeFormTest extends TestCase
{
    use RefreshDatabase;

    public function test_publishing_creates_sequential_versions_without_changing_public_token(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $form = IntakeForm::factory()->create(['name' => 'Initial Intake']);
            $originalToken = $form->public_token;

            $firstVersion = $form->publish();
            $form->update(['name' => 'Updated Intake']);
            $secondVersion = $form->publish();

            $this->assertSame($originalToken, $form->fresh()?->public_token);
            $this->assertSame(1, $firstVersion->version_number);
            $this->assertSame('Initial Intake', $firstVersion->name);
            $this->assertSame(2, $secondVersion->version_number);
            $this->assertSame('Updated Intake', $secondVersion->name);
        });
    }

    public function test_rejects_updating_published_form_version(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $version = IntakeForm::factory()->create()->publish();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Published form versions cannot be changed.');

            $version->update(['name' => 'Tampered']);
        });
    }

    public function test_rejects_deleting_published_form_version(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $version = IntakeForm::factory()->create()->publish();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Published form versions cannot be deleted.');

            $version->delete();
        });
    }

    public function test_rejects_direct_status_change_outside_publish_close_or_reopen(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $form = IntakeForm::factory()->published()->create();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Use publish() or close() to change form publication.');

            $form->forceFill(['status' => IntakeForm::STATUS_CLOSED])->save();
        });
    }

    public function test_rejects_deleting_forms_that_have_version_history(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $form = IntakeForm::factory()->published()->create();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Close forms with history instead of deleting them.');

            $form->delete();
        });
    }

    public function test_rejects_reopening_expired_published_form_until_expiry_is_extended(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $form = IntakeForm::factory()->published()->create([
                'expires_at' => now()->subMinute(),
            ]);
            $form->close();

            $this->expectException(LogicException::class);
            $this->expectExceptionMessage('Extend the expiry date before reopening the form.');

            $form->reopen();
        });
    }

    public function test_reopens_closed_form_after_expiry_date_is_extended(): void
    {
        $organization = Organization::factory()->create();

        app(OrganizationContext::class)->run($organization->id, function (): void {
            $form = IntakeForm::factory()->published()->create([
                'expires_at' => now()->subMinute(),
            ]);
            $form->close();
            $form->update(['expires_at' => now()->addDay()]);

            $form->reopen();

            $this->assertSame(IntakeForm::STATUS_PUBLISHED, $form->status);
            $this->assertTrue($form->isAcceptingSubmissions());
        });
    }
}
