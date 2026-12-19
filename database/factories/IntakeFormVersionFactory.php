<?php

namespace Database\Factories;

use App\Models\IntakeForm;
use App\Models\IntakeFormVersion;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * Tenant-owned: create inside an active OrganizationContext.
 * Prefer IntakeForm::factory()->published(), which creates versions through IntakeForm::publish().
 *
 * @extends Factory<IntakeFormVersion>
 */
class IntakeFormVersionFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'intake_form_id' => IntakeForm::factory(),
            'version_number' => fn (array $attributes): int => ((int) IntakeFormVersion::query()
                ->where('intake_form_id', $attributes['intake_form_id'])
                ->max('version_number')) + 1,
            'name' => 'Client intake',
            'definition' => [
                'sections' => [
                    [
                        'key' => 'contact',
                        'title' => 'Contact details',
                        'fields' => [
                            ['key' => 'full_name', 'type' => 'text', 'label' => 'Full name', 'required' => true, 'maps_to' => 'client.display_name'],
                        ],
                    ],
                ],
            ],
            'consent_config' => [
                'text' => 'I consent to the collection and processing of my personal information for this service.',
                'required' => true,
                'signature_required' => false,
            ],
            'published_at' => now(),
        ];
    }
}
