<?php

namespace App\Http\Requests\Workspace;

use App\Models\Client;
use App\Models\Organization;
use App\Support\PaymentPresenter;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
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
        $organization = app(WorkspaceOrganization::class)->model();

        return [
            'appointment_id' => [
                'nullable',
                'string',
                'ulid',
                $organization !== null
                    ? Rule::exists('appointments', 'id')->where('organization_id', $organization->id)
                    : 'prohibited',
            ],
            'service_catalog_item_id' => [
                'nullable',
                'string',
                'ulid',
                $organization !== null
                    ? Rule::exists('service_catalog_items', 'id')->where('organization_id', $organization->id)
                    : 'prohibited',
            ],
            'assigned_user_id' => [
                'nullable',
                'integer',
                $organization !== null
                    ? Rule::exists('organization_user', 'user_id')->where('organization_id', $organization->id)
                    : 'prohibited',
            ],
            'billed_amount' => ['nullable', 'numeric', 'min:0', 'max:9999999.99'],
            'title' => ['required', 'string', 'max:255'],
            'occurred_at' => ['required', 'date'],
            'summary' => ['nullable', 'string', 'max:4000'],
            'notes' => ['nullable', 'string', 'max:20000'],
            'next_follow_up_at' => ['nullable', 'date_format:Y-m-d'],
            'follow_up_note' => ['nullable', 'string', 'max:500'],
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
     * @return array{service_catalog_item_id: ?string, billed_amount_minor: ?int, title: string, summary: ?string, notes: ?string, occurred_at: CarbonImmutable, next_follow_up_at: ?string, follow_up_note: ?string, metadata?: ?array<string, mixed>}
     */
    public function serviceRecordAttributes(Organization $organization): array
    {
        $catalogItemId = $this->validated('service_catalog_item_id');
        $assignedUserId = $this->validated('assigned_user_id');
        $rawBilled = $this->validated('billed_amount');
        $summary = $this->validated('summary');
        $notes = $this->validated('notes');
        $nextFollowUpAt = $this->validated('next_follow_up_at');
        $followUpNote = $this->validated('follow_up_note');

        $attributes = [
            'service_catalog_item_id' => is_string($catalogItemId) && trim($catalogItemId) !== '' ? trim($catalogItemId) : null,
            'assigned_user_id' => is_numeric($assignedUserId) ? (int) $assignedUserId : null,
            'billed_amount_minor' => ($rawBilled !== null && $rawBilled !== '')
                ? PaymentPresenter::parseAmountMinor((string) $rawBilled)
                : null,
            'title' => trim((string) $this->validated('title')),
            'summary' => is_string($summary) && trim($summary) !== '' ? trim($summary) : null,
            'notes' => is_string($notes) && trim($notes) !== '' ? trim($notes) : null,
            'occurred_at' => $this->parsedOccurredAt($organization),
            'next_follow_up_at' => is_string($nextFollowUpAt) && trim($nextFollowUpAt) !== '' ? trim($nextFollowUpAt) : null,
            'follow_up_note' => is_string($followUpNote) && trim($followUpNote) !== '' ? trim($followUpNote) : null,
        ];

        if ($this->has('metadata')) {
            $attributes['metadata'] = $this->validatedMetadata;
        }

        return $attributes;
    }
}
