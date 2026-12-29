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
        $this->assertContains('Online Booking', $dentalPageNames);
        $this->assertContains('QR Studio', $dentalPageNames);
        $this->assertContains('Guided Workflows', $dentalPageNames);

        // Verify Online Booking is positioned immediately after Appointments (#2 core hook).
        $appointmentsIndex = array_search('Appointments', $dentalPageNames, true);
        $onlineBookingIndex = array_search('Online Booking', $dentalPageNames, true);
        $this->assertNotFalse($appointmentsIndex);
        $this->assertSame($appointmentsIndex + 1, $onlineBookingIndex);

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
        $encoded = (string) json_encode($dentalDocs, JSON_UNESCAPED_UNICODE);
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

        // Verify v4.15 synced topics on standard (non-retail) org
        $this->assertContains('Modules & Add-Ons', $dentalPageNames);
        $this->assertNotContains('Retail Inventory & Stock Ledger', $dentalPageNames);
        $this->assertNotContains('Counter Checkout & Order Slips', $dentalPageNames);
        $this->assertStringContainsString('Quick-View Drawer', $encoded);
        $this->assertStringContainsString('THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.', $encoded);
        $this->assertStringContainsString('12 hours', $encoded);
        $this->assertStringContainsString('Remember Me', $encoded);
        $this->assertStringContainsString('Resources → Workflows', $encoded);
        $this->assertStringContainsString('8 role-filtered', $encoded);
        $this->assertStringContainsString('Set Up & Run Online Booking', $encoded);
        $this->assertStringContainsString('Past due', $encoded);
        $this->assertStringContainsString('Mark Completed', $encoded);
        $this->assertStringContainsString('never auto-marks missed appointments as No-Show', $encoded);
        $this->assertStringContainsString('waiting queue is never polluted', $encoded);
        $this->assertArrayHasKey('online_booking_workflow', $dentalDocs);
        $this->assertCount(3, $dentalDocs['online_booking_workflow']);
        $this->assertStringContainsString('One-Time Settings Setup (Steps 1–6)', $encoded);
        $this->assertStringContainsString('Daily Booking Handling', $encoded);
        $this->assertStringContainsString('Expired & Past-Due Recovery', $encoded);
        $this->assertStringContainsString('Overlap', $encoded);
        $this->assertStringContainsString('Buffer gap', $encoded);
        $this->assertStringContainsString('Needs rescheduling', $encoded);
        $this->assertStringContainsString('Go-Live Checklist', $encoded);
    }

    public function test_documentation_and_pdfs_include_retail_inventory_and_counter_checkout_when_active(): void
    {
        [$retailOrg, $owner, $staff] = $this->createOrgWithOwnerAndStaff([
            'name' => 'Glow Retail Salon',
            'accepts_third_party_payers' => false,
            'entitled_modules' => ['retail_inventory', 'counter_checkout'],
            'enabled_modules' => ['retail_inventory', 'counter_checkout'],
        ]);

        $docs = app(WorkspaceDocumentationService::class)->buildForOrganization($retailOrg, forOwner: true);
        $pageNames = array_column($docs['pages'], 'name');
        $groupNames = array_column($docs['status_groups'], 'module');
        $permissionsCapabilities = array_column($docs['permissions_matrix'], 'capability');
        $faqQuestions = array_column($docs['faqs'], 'question');
        $encoded = (string) json_encode($docs, JSON_UNESCAPED_UNICODE);

        $this->assertTrue($docs['retail_inventory_active']);
        $this->assertTrue($docs['counter_checkout_active']);
        $this->assertContains('Retail Inventory & Stock Ledger', $pageNames);
        $this->assertContains('Counter Checkout & Order Slips', $pageNames);
        $this->assertContains('Inventory & Stock Ledger', $groupNames);
        $this->assertContains('Counter Checkout & Order Slips', $groupNames);
        $this->assertContains('Inventory (view catalog, record Stock In / Adjustment / Damage)', $permissionsCapabilities);
        $this->assertContains('Counter Checkout (void completed Order Slips & restock)', $permissionsCapabilities);
        $this->assertContains('Why is Void or Replace disabled on some payments in the Payment Ledger?', $faqQuestions);
        $this->assertStringContainsString('THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX.', $encoded);
        $this->assertStringContainsString('Retail → Inventory', $encoded);
        $this->assertStringContainsString('Retail → Counter Checkout', $encoded);
        $this->assertStringContainsString('10 role-filtered', $encoded);
        $this->assertStringContainsString('Manage Retail Inventory & Stock', $encoded);
        $this->assertStringContainsString('Run Counter Checkout & Order Slips', $encoded);
        $this->assertStringNotContainsString('403', $encoded);
        $this->assertStringNotContainsString('/workspace/', $encoded);

        foreach ([$owner, $staff] as $user) {
            $staffPdf = $this->actingAs($user)->get('/workspace/help/guidelines/staff.pdf');
            $staffPdf->assertOk();
            $this->assertStringContainsString('application/pdf', (string) $staffPdf->headers->get('Content-Type'));
            $this->assertStringStartsWith('%PDF', (string) $staffPdf->getContent());
        }

        $ownerPdf = $this->actingAs($owner)->get('/workspace/help/guidelines/owner.pdf');
        $ownerPdf->assertOk();
        $this->assertStringContainsString('application/pdf', (string) $ownerPdf->headers->get('Content-Type'));
        $this->assertStringStartsWith('%PDF', (string) $ownerPdf->getContent());

        $this->actingAs($staff)
            ->get('/workspace/help/guidelines/owner.pdf')
            ->assertForbidden();
    }

    public function test_documentation_includes_sent_mail_when_communication_log_module_is_active(): void
    {
        [$orgOff] = $this->createOrgWithOwnerAndStaff([
            'name' => 'Standard Workspace',
            'enabled_modules' => [],
        ]);
        [$orgOn, $owner, $staff] = $this->createOrgWithOwnerAndStaff([
            'name' => 'Outbox Enabled Workspace',
            'enabled_modules' => ['communication_log'],
        ]);

        $service = app(WorkspaceDocumentationService::class);
        $docsOff = $service->buildForOrganization($orgOff, forOwner: true);
        $docsOn = $service->buildForOrganization($orgOn, forOwner: true);

        $this->assertFalse($docsOff['communication_log_active']);
        $this->assertNotContains('Sent Mail & Messages', array_column($docsOff['pages'], 'name'));

        $this->assertTrue($docsOn['communication_log_active']);
        $this->assertContains('Sent Mail & Messages', array_column($docsOn['pages'], 'name'));
        $this->assertContains('Sent Mail & Messages', array_column($docsOn['status_groups'], 'module'));
        $this->assertContains('Why is Resend disabled on some emails in Sent Mail?', array_column($docsOn['faqs'], 'question'));

        $encoded = (string) json_encode($docsOn, JSON_UNESCAPED_UNICODE);
        $this->assertStringContainsString('Administration → Sent Mail', $encoded);
        $this->assertStringContainsString('90 days', $encoded);
        $this->assertStringContainsString('slide-over drawers', $encoded);
        $this->assertStringNotContainsString('403', $encoded);
        $this->assertStringNotContainsString('/workspace/', $encoded);

        $this->actingAs($owner)->get('/workspace/help/guidelines/owner.pdf')->assertOk();
        $this->actingAs($staff)->get('/workspace/help/guidelines/staff.pdf')->assertOk();
    }
}
