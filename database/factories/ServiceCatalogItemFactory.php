<?php

namespace Database\Factories;

use App\Models\ServiceCatalogItem;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<ServiceCatalogItem>
 */
class ServiceCatalogItemFactory extends Factory
{
    public function definition(): array
    {
        return [
            'name' => fake()->unique()->words(2, true),
            'category' => fake()->randomElement(['General', 'Preventive', 'Restorative', 'Consultation']),
            'description' => fake()->optional()->sentence(),
            'default_price_minor' => fake()->randomElement([50000, 120000, 150000, 250000]),
            'default_duration_minutes' => fake()->randomElement([30, 45, 60]),
            'is_active' => true,
        ];
    }

    public function archived(): static
    {
        return $this->state(fn (): array => [
            'is_active' => false,
        ]);
    }
}
