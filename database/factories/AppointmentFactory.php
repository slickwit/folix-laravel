<?php

namespace Database\Factories;

use App\Models\Appointment;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Appointment>
 */
class AppointmentFactory extends Factory
{
    public function definition(): array
    {
        $start = now()->addHour()->startOfHour();

        return [
            'client_name' => fake()->name(),
            'client_phone' => '+63 917 '.fake()->numerify('### ####'),
            'title' => fake()->randomElement(['Consultation', 'Follow-up Check', 'Standard Service']),
            'scheduled_start_at' => $start,
            'scheduled_end_at' => $start->copy()->addMinutes(30),
            'booking_type' => Appointment::BOOKING_SCHEDULED,
            'status' => Appointment::STATUS_SCHEDULED,
            'notes' => null,
        ];
    }

    public function walkIn(): static
    {
        return $this->state(fn (): array => [
            'booking_type' => Appointment::BOOKING_WALK_IN,
            'status' => Appointment::STATUS_CHECKED_IN,
        ]);
    }
}
