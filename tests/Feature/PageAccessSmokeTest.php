<?php

namespace Tests\Feature;

use App\Enums\OrganizationRole;
use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Modules\Dental\DentalPreset;
use App\Support\OrganizationContext;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class PageAccessSmokeTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array<string, array{0: string}>
     */
    public static function sharedPageProvider(): array
    {
        return [
            'dashboard' => ['/dashboard'],
            'appointments' => ['/workspace/appointments'],
            'check-ins' => ['/workspace/check-ins'],
            'follow-ups' => ['/workspace/follow-ups'],
            'clients index' => ['/workspace/clients'],
            'clients show' => ['/workspace/clients/{client}'],
            'service-records' => ['/workspace/service-records'],
            'payments' => ['/workspace/payments'],
            'service-catalog' => ['/workspace/service-catalog'],
            'receivables' => ['/workspace/receivables'],
            'print intake submission' => ['/workspace/intake-submissions/{submission}/print'],
            'print service record' => ['/workspace/service-records/{serviceRecord}/print'],
            'settings profile' => ['/settings/profile'],
            'settings security' => ['/settings/security'],
            'settings appearance' => ['/settings/appearance'],
        ];
    }

    /**
     * @return array<string, array{0: string}>
     */
    public static function ownerOnlyPageProvider(): array
    {
        return [
            'reports' => ['/workspace/reports'],
            'reports print' => ['/workspace/reports/print'],
            'intake-forms' => ['/workspace/intake-forms'],
            'activity-log' => ['/workspace/activity-log'],
            'settings organization' => ['/settings/organization'],
            'settings team' => ['/settings/team'],
        ];
    }

    /**
     * @return array<string, array{0: string}>
     */
    public static function publicPageProvider(): array
    {
        return [
            'public intake' => ['/intake/{public_token}'],
        ];
    }

    public function test_root_route_redirects_to_dashboard(): void
    {
        [, $owner] = $this->seedFixture();

        $this->get('/')->assertRedirect('/dashboard');
        $this->followingRedirects()->get('/')->assertOk();

        $this->actingAs($owner)
            ->get('/')
            ->assertRedirect('/dashboard');
    }

    #[DataProvider('sharedPageProvider')]
    public function test_shared_workspace_and_settings_pages_enforce_auth_and_render_valid_kebab_case_components(string $uriTemplate): void
    {
        [$org, $owner, $staff, $replacements] = $this->seedFixture();
        $uri = strtr($uriTemplate, $replacements);

        // Guest redirects to login
        $this->get($uri)->assertRedirect(route('login'));

        // Owner & Staff both receive 200 and a valid lowercase kebab-case Inertia component
        foreach ([$owner, $staff] as $user) {
            $this->actingAs($user)
                ->withSession(['auth.password_confirmed_at' => time()])
                ->get($uri)
                ->assertOk()
                ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $this->assertValidKebabCasePage($page));
        }
    }

    #[DataProvider('ownerOnlyPageProvider')]
    public function test_owner_only_pages_enforce_role_boundaries_and_render_valid_kebab_case_components(string $uriTemplate): void
    {
        [$org, $owner, $staff, $replacements] = $this->seedFixture();
        $uri = strtr($uriTemplate, $replacements);

        // Guest redirects to login
        $this->get($uri)->assertRedirect(route('login'));

        // Staff gets 403 Forbidden
        $this->actingAs($staff)
            ->withSession(['auth.password_confirmed_at' => time()])
            ->get($uri)
            ->assertForbidden();

        // Owner gets 200 and a valid lowercase kebab-case Inertia component
        $this->actingAs($owner)
            ->withSession(['auth.password_confirmed_at' => time()])
            ->get($uri)
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $this->assertValidKebabCasePage($page));
    }

    #[DataProvider('publicPageProvider')]
    public function test_public_pages_render_for_guests_with_valid_kebab_case_components(string $uriTemplate): void
    {
        [, , , $replacements] = $this->seedFixture();
        $uri = strtr($uriTemplate, $replacements);

        $this->get($uri)
            ->assertOk()
            ->assertInertia(fn (AssertableInertia $page): AssertableInertia => $this->assertValidKebabCasePage($page));
    }

    private function assertValidKebabCasePage(AssertableInertia $page): AssertableInertia
    {
        $component = (string) ($page->toArray()['component'] ?? '');

        $this->assertNotSame('', $component);
        $this->assertMatchesRegularExpression('/^[a-z0-9\-\/]+$/', $component);
        $this->assertFileExists(resource_path("js/pages/{$component}.tsx"));

        return $page;
    }

    /**
     * @return array{0: Organization, 1: User, 2: User, 3: array<string, string>}
     */
    private function seedFixture(): array
    {
        $context = app(OrganizationContext::class);
        $org = Organization::factory()->create([
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
        ]);
        $owner = User::factory()->memberOf($org, OrganizationRole::Owner->value)->create();
        $staff = User::factory()->memberOf($org, OrganizationRole::Staff->value)->create();

        /** @var IntakeForm $form */
        $form = app(DentalPreset::class)->applyTo($org);

        [$client, $submission, $serviceRecord] = $context->run($org->id, function () use ($org, $owner, $form): array {
            $version = $form->publish();
            $c = Client::factory()->create(['display_name' => 'Smoke Test Patient']);

            $sub = $form->submit($version, [
                'answers' => [
                    'full_name' => 'Smoke Test Patient',
                    'mobile_number' => '+63 917 555 0100',
                ],
                'consented_at' => now(),
                'signature_path' => "signatures/{$org->id}/smoke.png",
                'signer_name' => 'Smoke Test Patient',
                'signer_relationship' => 'Self',
            ]);
            $sub->linkClient($c, $owner);

            $record = ServiceRecord::query()->create([
                'client_id' => $c->id,
                'recorded_by' => $owner->id,
                'billed_amount_minor' => 150000,
                'title' => 'Consultation',
                'occurred_at' => now(),
            ]);

            Payment::query()->create([
                'client_id' => $c->id,
                'service_record_id' => $record->id,
                'amount_minor' => 150000,
                'currency' => 'PHP',
                'method' => 'cash',
                'payer_type' => Payment::PAYER_CLIENT,
                'status' => Payment::STATUS_CONFIRMED,
                'paid_at' => now(),
            ]);

            return [$c, $sub, $record];
        });

        return [
            $org,
            $owner,
            $staff,
            [
                '{client}' => $client->id,
                '{submission}' => $submission->id,
                '{serviceRecord}' => $serviceRecord->id,
                '{public_token}' => $form->public_token,
            ],
        ];
    }
}
