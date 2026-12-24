<?php

namespace Database\Factories;

use App\Models\Organization;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/**
 * @extends Factory<Organization>
 */
class OrganizationFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $name = fake()->company();

        return [
            'name' => $name,
            'slug' => Str::slug($name).'-'.Str::lower(Str::random(6)),
            'timezone' => 'Asia/Manila',
            'default_currency' => 'PHP',
            'onboarding_completed_at' => now(),
            'metadata' => null,
        ];
    }

    public function unboarded(): static
    {
        return $this->state(fn (array $attributes): array => [
            'onboarding_completed_at' => null,
        ]);
    }

    public function withoutDefaultCurrency(): static
    {
        return $this->state(fn (array $attributes): array => [
            'default_currency' => null,
        ]);
    }
}
