<?php

namespace Database\Factories;

use App\Models\Client;
use App\Models\ServiceRecord;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * Tenant-owned: create inside an active OrganizationContext.
 *
 * @extends Factory<ServiceRecord>
 */
class ServiceRecordFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'client_id' => Client::factory(),
            'recorded_by' => null,
            'title' => fake()->randomElement(['Consultation', 'Follow-up visit', 'Assessment']),
            'summary' => fake()->sentence(),
            'notes' => null,
            'occurred_at' => now()->subDays(fake()->numberBetween(0, 30)),
            'next_follow_up_at' => null,
            'follow_up_note' => null,
            'follow_up_completed_at' => null,
            'metadata' => null,
        ];
    }
}
