<?php

namespace Database\Factories;

use App\Models\IntakeForm;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * Tenant-owned: create inside an active OrganizationContext.
 *
 * @extends Factory<IntakeForm>
 */
class IntakeFormFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'name' => 'Client intake',
            'definition' => [
                'sections' => [
                    [
                        'key' => 'contact',
                        'title' => 'Contact details',
                        'fields' => [
                            ['key' => 'full_name', 'type' => 'text', 'label' => 'Full name', 'required' => true, 'maps_to' => 'client.display_name'],
                            ['key' => 'mobile_number', 'type' => 'tel', 'label' => 'Mobile number', 'required' => true, 'maps_to' => 'client.phone'],
                            ['key' => 'email', 'type' => 'email', 'label' => 'Email', 'required' => false, 'maps_to' => 'client.email'],
                            ['key' => 'reason_for_visit', 'type' => 'textarea', 'label' => 'Reason for visit', 'required' => true],
                        ],
                    ],
                ],
            ],
            'consent_config' => [
                'text' => 'I consent to the collection and processing of my personal information for this service.',
                'required' => true,
                'signature_required' => false,
            ],
            'metadata' => null,
            'expires_at' => null,
        ];
    }

    /**
     * Publish the form after creation, producing version 1.
     */
    public function published(): static
    {
        return $this->afterCreating(function (IntakeForm $form): void {
            $form->publish();
        });
    }

    /**
     * Publish and then close the form so it stops accepting submissions.
     */
    public function closed(): static
    {
        return $this->published()->afterCreating(function (IntakeForm $form): void {
            $form->close();
        });
    }

    public function requiringSignature(): static
    {
        return $this->state(fn (array $attributes): array => [
            'consent_config' => [
                'text' => 'I consent to the collection and processing of my personal information for this service.',
                'required' => true,
                'signature_required' => true,
            ],
        ]);
    }

    public function withoutConsent(): static
    {
        return $this->state(fn (array $attributes): array => [
            'consent_config' => null,
        ]);
    }
}
