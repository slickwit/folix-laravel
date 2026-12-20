<?php

namespace App\Http\Requests\Workspace;

use App\Models\Client;
use App\Models\Organization;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\ValidationException;
use Illuminate\Validation\Validator;

class UpsertServiceRecordRequest extends FormRequest
{
    /** @var ?array<string, mixed> */
    private ?array $validatedMetadata = null;

    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'max:255'],
            'occurred_at' => ['required', 'date'],
            'summary' => ['nullable', 'string', 'max:4000'],
            'notes' => ['nullable', 'string', 'max:20000'],
            'metadata' => ['nullable', 'array'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'title.required' => 'Enter a title or select a procedure before saving.',
            'occurred_at.required' => 'Enter the date and time this service occurred.',
            'occurred_at.date' => 'Enter a valid date and time.',
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $client = $this->route('client');

                if ($client instanceof Client && $client->isArchived()) {
                    $validator->errors()->add('client', 'Restore this archived record before adding or revising service history.');

                    return;
                }

                if ($validator->errors()->has('metadata')) {
                    return;
                }

                $rawMetadata = $this->input('metadata');

                if ($rawMetadata === null) {
                    $this->validatedMetadata = null;

                    return;
                }

                if (! is_array($rawMetadata)) {
                    return;
                }

                $organization = app(WorkspaceOrganization::class)->requireModel();

                try {
                    $this->validatedMetadata = WorkspaceOrganization::validateServiceRecordMetadata($organization, $rawMetadata);
                } catch (ValidationException $exception) {
                    foreach ($exception->errors() as $field => $messages) {
                        foreach ($messages as $message) {
                            $validator->errors()->add('metadata.'.$field, $message);
                        }
                    }
                }
            },
        ];
    }

    public function parsedOccurredAt(Organization $organization): CarbonImmutable
    {
        $raw = trim((string) $this->validated('occurred_at'));

        return CarbonImmutable::parse($raw, $organization->timezone)->utc();
    }

    /**
     * @return array{title: string, summary: ?string, notes: ?string, occurred_at: CarbonImmutable, metadata?: ?array<string, mixed>}
     */
    public function serviceRecordAttributes(Organization $organization): array
    {
        $summary = $this->validated('summary');
        $notes = $this->validated('notes');

        $attributes = [
            'title' => trim((string) $this->validated('title')),
            'summary' => is_string($summary) && trim($summary) !== '' ? trim($summary) : null,
            'notes' => is_string($notes) && trim($notes) !== '' ? trim($notes) : null,
            'occurred_at' => $this->parsedOccurredAt($organization),
        ];

        if ($this->has('metadata')) {
            $attributes['metadata'] = $this->validatedMetadata;
        }

        return $attributes;
    }
}
