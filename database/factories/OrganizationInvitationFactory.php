<?php

namespace Database\Factories;

use App\Enums\OrganizationRole;
use App\Models\OrganizationInvitation;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * Tenant-owned: create inside an active OrganizationContext.
 *
 * @extends Factory<OrganizationInvitation>
 */
class OrganizationInvitationFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'email' => fake()->unique()->safeEmail(),
            'role' => OrganizationRole::Staff->value,
            'expires_at' => now()->addDays(OrganizationInvitation::DEFAULT_TTL_DAYS),
            'accepted_at' => null,
            'revoked_at' => null,
        ];
    }

    public function forRole(string $role): static
    {
        return $this->state(fn (): array => [
            'role' => $role,
        ]);
    }

    public function expired(): static
    {
        return $this->state(fn (): array => [
            'expires_at' => now()->subMinute(),
        ]);
    }

    public function accepted(): static
    {
        return $this->state(fn (): array => [
            'accepted_at' => now()->subMinute(),
        ]);
    }

    public function revoked(): static
    {
        return $this->state(fn (): array => [
            'revoked_at' => now()->subMinute(),
        ]);
    }
}
