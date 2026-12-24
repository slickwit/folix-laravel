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
            'plan_tier' => Organization::PLAN_PILOT,
            'subscription_status' => Organization::SUBSCRIPTION_ACTIVE,
            'trial_duration_days' => 30,
            'metadata' => null,
        ];
    }

    public function unboarded(): static
    {
        return $this->state(fn (array $attributes): array => [
            'onboarding_completed_at' => null,
            'plan_tier' => Organization::PLAN_FREE_TRIAL,
            'subscription_status' => Organization::SUBSCRIPTION_PENDING_TRIAL,
            'trial_duration_days' => 30,
            'trial_started_at' => null,
            'trial_ends_at' => null,
        ]);
    }

    public function withoutDefaultCurrency(): static
    {
        return $this->state(fn (array $attributes): array => [
            'default_currency' => null,
        ]);
    }
}
