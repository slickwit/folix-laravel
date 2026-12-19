<?php

namespace Database\Factories;

use App\Models\Client;
use App\Models\Payment;
use App\Models\ServiceRecord;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * Tenant-owned: create inside an active OrganizationContext.
 *
 * @extends Factory<Payment>
 */
class PaymentFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'client_id' => Client::factory(),
            'service_record_id' => null,
            'amount_minor' => fake()->numberBetween(500, 5000) * 100,
            'currency' => 'PHP',
            'method' => 'cash',
            'payer_type' => Payment::PAYER_CLIENT,
            'payer_name' => null,
            'status' => Payment::STATUS_PENDING,
            'provider_reference' => null,
            'paid_at' => null,
            'metadata' => null,
        ];
    }

    public function confirmed(): static
    {
        return $this->state(fn (array $attributes): array => [
            'status' => Payment::STATUS_CONFIRMED,
            'paid_at' => now(),
        ]);
    }

    public function forServiceRecord(ServiceRecord $serviceRecord): static
    {
        return $this->state(fn (array $attributes): array => [
            'client_id' => $serviceRecord->client_id,
            'service_record_id' => $serviceRecord->id,
        ]);
    }

    public function fromThirdParty(string $payerName): static
    {
        return $this->state(fn (array $attributes): array => [
            'payer_type' => Payment::PAYER_THIRD_PARTY,
            'payer_name' => $payerName,
        ]);
    }
}
