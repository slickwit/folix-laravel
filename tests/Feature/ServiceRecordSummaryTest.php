<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Mail\ClientServiceRecordSummaryMail;
use App\Models\Activity;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Inertia\Testing\AssertableInertia;
use Tests\TestCase;

class ServiceRecordSummaryTest extends TestCase
{
    use RefreshDatabase;

    public function test_send_summary_email_privacy_default_unpaid_resend_and_save_client_email(): void
    {
        Mail::fake();

        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create([
            'name' => 'Pearl Dental',
            'slogan' => 'Gentle smiles',
            'contact_email' => 'care@pearldental.ph',
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
        ]);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        $otherOrg = Organization::factory()->create(['name' => 'Other Clinic']);
        $otherRecord = $context->run($otherOrg->id, function (): ServiceRecord {
            $c = Client::factory()->create();

            return ServiceRecord::factory()->for($c)->create([
                'recorded_by' => User::factory()->create()->id,
            ]);
        });

        [$client, $record] = $context->run($org->id, function () use ($owner): array {
            $client = Client::factory()->create([
                'display_name' => 'Maria Santos',
                'email' => null,
            ]);
            $record = ServiceRecord::factory()->for($client)->create([
                'recorded_by' => $owner->id,
                'title' => 'Composite Restoration',
                'summary' => 'Filling placed on upper molar',
                'notes' => 'CONFIDENTIAL INTERNAL NOTE XYZ',
                'billed_amount_minor' => 200000,
            ]);
            Payment::factory()->confirmed()->for($client)->create([
                'service_record_id' => $record->id,
                'amount_minor' => 50000,
                'currency' => 'PHP',
            ]);

            return [$client, $record];
        });

        // Cross-org returns 404
        $this->actingAs($owner)
            ->post(route('workspace.service-records.send-summary', $otherRecord), [
                'recipient_email' => 'maria@example.com',
            ])
            ->assertNotFound();

        // Invalid email rejected
        $this->actingAs($staff)
            ->post(route('workspace.service-records.send-summary', $record), [
                'recipient_email' => 'not-an-email',
            ])
            ->assertSessionHasErrors('recipient_email');

        // 1st send by staff: unpaid allowed, detailed notes excluded by default, saves blank client email
        $this->actingAs($staff)
            ->post(route('workspace.service-records.send-summary', $record), [
                'recipient_email' => 'maria@example.com',
                'include_detailed_notes' => false,
                'save_email_to_client' => true,
                'custom_message' => 'Thank you for visiting!',
            ])
            ->assertRedirect();

        Mail::assertQueued(ClientServiceRecordSummaryMail::class, function (ClientServiceRecordSummaryMail $mail): bool {
            $this->assertNull($mail->summary['service']['detailed_notes']);
            $this->assertStringNotContainsString('CONFIDENTIAL INTERNAL NOTE XYZ', $mail->summary['plain_text']);

            return $mail->hasTo('maria@example.com');
        });

        $this->assertSame('maria@example.com', $client->fresh()?->email);

        $freshRecord = $record->fresh();
        $this->assertNotNull($freshRecord);
        $this->assertSame(1, (int) $freshRecord->summary_sent_count);
        $this->assertSame('email', $freshRecord->summary_last_channel);
        $this->assertSame('maria@example.com', $freshRecord->summary_last_recipient);
        $this->assertNotNull($freshRecord->summary_sent_at);

        $firstLog = Activity::withoutGlobalScopes()
            ->where('organization_id', $org->id)
            ->where('event', 'summary_sent')
            ->latest('id')
            ->first();
        $this->assertNotNull($firstLog);
        $firstProps = $firstLog->properties?->toArray() ?? [];
        $this->assertTrue((bool) ($firstProps['was_unpaid'] ?? false));
        $this->assertFalse((bool) ($firstProps['was_resend'] ?? true));
        $this->assertStringNotContainsString('CONFIDENTIAL INTERNAL NOTE XYZ', json_encode($firstProps) ?: '');

        // 2nd send (resend) by owner with include_detailed_notes = true, does not overwrite existing client email
        $this->actingAs($owner)
            ->post(route('workspace.service-records.send-summary', $record), [
                'recipient_email' => 'second@example.com',
                'include_detailed_notes' => true,
                'save_email_to_client' => true,
            ])
            ->assertRedirect();

        Mail::assertQueued(ClientServiceRecordSummaryMail::class, function (ClientServiceRecordSummaryMail $mail): bool {
            return $mail->hasTo('second@example.com')
                && $mail->summary['service']['detailed_notes'] === 'CONFIDENTIAL INTERNAL NOTE XYZ';
        });

        $this->assertSame('maria@example.com', $client->fresh()?->email);
        $this->assertSame(2, (int) $record->fresh()?->summary_sent_count);

        $resendLog = Activity::withoutGlobalScopes()
            ->where('organization_id', $org->id)
            ->where('event', 'summary_sent')
            ->latest('id')
            ->first();
        $this->assertTrue((bool) ($resendLog?->properties?->toArray()['was_resend'] ?? false));

        // Mark shared via clipboard
        $this->actingAs($staff)
            ->post(route('workspace.service-records.mark-shared', $record), [
                'include_detailed_notes' => false,
            ])
            ->assertRedirect();

        $afterShare = $record->fresh();
        $this->assertSame(3, (int) $afterShare?->summary_sent_count);
        $this->assertSame('clipboard', $afterShare?->summary_last_channel);
        $this->assertNull($afterShare?->summary_last_recipient);

        // Both Client Profile and Service Records index load cleanly with preventLazyLoading enabled
        $this->actingAs($owner)
            ->get(route('workspace.clients.show', $client))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/clients/show')
                    ->where('serviceRecords.0.summarySentCount', 3)
                    ->where('serviceRecords.0.summaryLastChannel', 'clipboard')
                    ->where('serviceRecords.0.isFullyPaid', false),
            );

        $this->actingAs($staff)
            ->get(route('workspace.service-records.index'))
            ->assertOk()
            ->assertInertia(
                fn (AssertableInertia $page) => $page
                    ->component('workspace/service-records/index')
                    ->where('records.data.0.summarySentCount', 3)
                    ->where('records.data.0.isFullyPaid', false),
            );
    }
}
