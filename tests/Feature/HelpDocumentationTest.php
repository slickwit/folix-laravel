<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Organization;
use App\Models\User;
use App\Services\WorkspaceDocumentationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class HelpDocumentationTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $orgOverrides
     * @return array{0: Organization, 1: User, 2: User}
     */
    private function createOrgWithOwnerAndStaff(array $orgOverrides = []): array
    {
        $name = is_string($orgOverrides['name'] ?? null) ? $orgOverrides['name'] : 'Smile Craft';

        $org = Organization::query()->create(array_merge([
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(5)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'onboarding_completed_at' => now(),
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'accepts_third_party_payers' => true,
        ], $orgOverrides));

        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        return [$org, $owner, $staff];
    }

    public function test_owner_and_staff_can_access_help_page_without_lazy_loading(): void
    {
        [, $owner, $staff] = $this->createOrgWithOwnerAndStaff();

        $this->actingAs($owner)
            ->get('/workspace/help')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/help/index')
                ->where('docs_version', WorkspaceDocumentationService::DOCS_VERSION)
                ->where('can_download_owner_guide', true)
                ->has('docs.workflow', 6)
                ->has('docs.status_groups')
                ->has('docs.permissions_matrix')
                ->has('docs.faqs')
            );

        $this->actingAs($staff)
            ->get('/workspace/help')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('workspace/help/index')
                ->where('can_download_owner_guide', false)
            );
    }

    public function test_staff_and_owner_pdf_downloads_return_valid_pdfs_with_proper_role_guard(): void
    {
        [, $owner, $staff] = $this->createOrgWithOwnerAndStaff();

        // Both owner and staff can download Staff Guidelines PDF
        foreach ([$owner, $staff] as $user) {
            $response = $this->actingAs($user)->get('/workspace/help/guidelines/staff.pdf');
            $response->assertOk();
            $this->assertStringContainsString('application/pdf', (string) $response->headers->get('Content-Type'));
            $this->assertStringContainsString('folix-staff-guidelines-v5.0.0.pdf', (string) $response->headers->get('Content-Disposition'));
            $this->assertStringStartsWith('%PDF', (string) $response->getContent());
        }

        // Owner can download Owner Guidelines PDF
        $ownerResponse = $this->actingAs($owner)->get('/workspace/help/guidelines/owner.pdf');
        $ownerResponse->assertOk();
        $this->assertStringContainsString('application/pdf', (string) $ownerResponse->headers->get('Content-Type'));
        $this->assertStringContainsString('folix-owner-guidelines-v5.0.0.pdf', (string) $ownerResponse->headers->get('Content-Disposition'));
        $this->assertStringStartsWith('%PDF', (string) $ownerResponse->getContent());

        // Staff gets 403 on Owner Guidelines PDF
        $this->actingAs($staff)
            ->get('/workspace/help/guidelines/owner.pdf')
            ->assertForbidden();
    }

    public function test_documentation_adapts_to_vertical_preset_and_third_party_payers_setting(): void
    {
        $service = app(WorkspaceDocumentationService::class);

        [$dentalOrg] = $this->createOrgWithOwnerAndStaff([
            'name' => 'Pearl Dental',
            'accepts_third_party_payers' => true,
            'metadata' => [
                'preset' => ['key' => 'dental', 'version' => 1],
                'labels' => [
                    'client' => 'Patient',
                    'clients' => 'Patients',
                    'service_record' => 'Treatment',
                    'service_records' => 'Treatments',
                    'receivables' => 'HMO & Receivables',
                    'provider' => 'Dentist / Provider',
                ],
            ],
        ]);

        [$salonOrg] = $this->createOrgWithOwnerAndStaff([
            'name' => 'Studio Salon',
            'accepts_third_party_payers' => false,
            'metadata' => [
                'preset' => ['key' => 'salon', 'version' => 1],
                'labels' => [
                    'client' => 'Client',
                    'clients' => 'Clients',
                    'service_record' => 'Service',
                    'service_records' => 'Services',
                    'receivables' => 'Payer Receivables',
                    'provider' => 'Stylist / Barber',
                ],
            ],
        ]);

        $dentalDocs = $service->buildForOrganization($dentalOrg, forOwner: true);
        $salonDocs = $service->buildForOrganization($salonOrg, forOwner: true);

        $dentalPageNames = array_column($dentalDocs['pages'], 'name');
        $salonPageNames = array_column($salonDocs['pages'], 'name');

        $this->assertContains('Patients', $dentalPageNames);
        $this->assertContains('HMO & Receivables', $dentalPageNames);
        $this->assertContains('QR Studio', $dentalPageNames);
        $this->assertContains('Guided Workflows', $dentalPageNames);

        $this->assertContains('Clients', $salonPageNames);
        $this->assertNotContains('Payer Receivables', $salonPageNames);
        $this->assertContains('QR Studio', $salonPageNames);
        $this->assertContains('Guided Workflows', $salonPageNames);

        // Verify v5.0.0 content and polished user-facing copy (no HTTP codes, raw paths, or dev jargon).
        $this->assertSame('v5.0.0', $dentalDocs['docs_version']);
        $pageNames = array_column($dentalDocs['pages'], 'name');
        $this->assertContains('Client Messaging (Email, SMS & Messenger)', $pageNames);
        $this->assertContains('Reminders, Rebooking & Retention', $pageNames);
        $this->assertContains('Discounts & SC / PWD Calculator', $pageNames);
        $this->assertContains('Payment Acknowledgment Receipts', $pageNames);
        $this->assertContains('Pinned Client Alerts', $pageNames);
        $this->assertContains('Private Visit Photos & PDF Attachments', $pageNames);
        $encoded = (string) json_encode($dentalDocs);
        $this->assertStringContainsString('Tour Sample', $encoded);
        $this->assertStringContainsString('Upload-to-Regenerate QR', $encoded);
        $this->assertStringContainsString('Owner Only', $encoded);

        $paymentGroup = collect($dentalDocs['status_groups'])
            ->first(static fn (array $group): bool => str_starts_with($group['module'], 'Payments'));
        $this->assertNotNull($paymentGroup);
        $this->assertContains('Failed', array_column($paymentGroup['items'], 'label'));
        $this->assertStringNotContainsString('Blocked (403)', $encoded);
        $this->assertStringNotContainsString('403', $encoded);
        $this->assertStringNotContainsString('/workspace/', $encoded);
        $this->assertStringNotContainsString('auto-capitalize', strtolower($encoded));
        $this->assertStringNotContainsString('zxing-wasm', strtolower($encoded));
        $this->assertStringNotContainsString('zustand', strtolower($encoded));
        $this->assertStringNotContainsString('inertia', strtolower($encoded));
        $this->assertStringNotContainsString('spatie', strtolower($encoded));
    }
}
