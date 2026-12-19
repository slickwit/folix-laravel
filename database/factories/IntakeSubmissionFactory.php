<?php

namespace Database\Factories;

use App\Models\Client;
use App\Models\IntakeForm;
use App\Models\IntakeFormVersion;
use App\Models\IntakeSubmission;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * Tenant-owned: create inside an active OrganizationContext.
 * Submissions are created unlinked; use linkedTo() to attach a client through IntakeSubmission::linkClient().
 *
 * @extends Factory<IntakeSubmission>
 */
class IntakeSubmissionFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $name = fake()->name();

        return [
            'intake_form_id' => IntakeForm::factory()->published(),
            'form_version_id' => fn (array $attributes): ?string => IntakeFormVersion::query()
                ->where('intake_form_id', $attributes['intake_form_id'])
                ->orderByDesc('version_number')
                ->value('id'),
            'answers' => [
                'full_name' => $name,
                'mobile_number' => fake()->numerify('+63 9## ### ####'),
                'reason_for_visit' => 'Routine check-up',
            ],
            'signer_name' => $name,
            'signer_relationship' => 'self',
            'consented_at' => now(),
            'signature_path' => null,
            'metadata' => null,
        ];
    }

    public function signed(): static
    {
        return $this->state(fn (array $attributes): array => [
            'signature_path' => 'signatures/'.fake()->uuid().'.png',
        ]);
    }

    public function linkedTo(Client $client, ?User $actor = null): static
    {
        return $this->afterCreating(function (IntakeSubmission $submission) use ($client, $actor): void {
            $submission->linkClient($client, $actor ?? User::factory()->create());
        });
    }
}
