<?php

namespace App\Http\Requests\Workspace;

use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceRecord;
use App\Services\DiscountCalculatorService;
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
            'gross_amount' => ['nullable', 'numeric', 'min:0', 'max:9999999.99'],
            'discount_type' => ['nullable', 'string', Rule::in(DiscountCalculatorService::TYPES)],
            'discount_value' => ['nullable', 'numeric', 'min:0', 'max:9999999.99'],
            'discount_id_number' => ['nullable', 'string', 'max:64'],
            'discount_reason' => ['nullable', 'string', 'max:120'],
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

                $discountType = (string) ($this->input('discount_type') ?: DiscountCalculatorService::TYPE_NONE);
                $rawGross = $this->input('gross_amount');
                if ($rawGross === null || $rawGross === '') {
                    $rawGross = $this->input('billed_amount');
                }
                $grossMinor = ($rawGross !== null && $rawGross !== '' && is_numeric($rawGross))
                    ? PaymentPresenter::parseAmountMinor((string) $rawGross)
                    : 0;
                $rawDiscountValue = $this->input('discount_value');

                if ($discountType === DiscountCalculatorService::TYPE_FIXED) {
                    $fixedMinor = ($rawDiscountValue !== null && $rawDiscountValue !== '' && is_numeric($rawDiscountValue))
                        ? PaymentPresenter::parseAmountMinor((string) $rawDiscountValue)
                        : 0;

                    if ($fixedMinor > $grossMinor) {
                        $validator->errors()->add('discount_value', 'Fixed discount cannot exceed the gross fee.');
                    }
                } elseif ($discountType === DiscountCalculatorService::TYPE_PERCENTAGE) {
                    $rate = ($rawDiscountValue !== null && $rawDiscountValue !== '' && is_numeric($rawDiscountValue))
                        ? (float) $rawDiscountValue
                        : 0.0;

                    if ($rate < 0 || $rate > 100) {
                        $validator->errors()->add('discount_value', 'Percentage discount must be between 0% and 100%.');
                    }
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
     * @return array<string, mixed>
     */
    public function serviceRecordAttributes(Organization $organization, ?ServiceRecord $existing = null): array
    {
        $catalogItemId = $this->validated('service_catalog_item_id');
        $assignedUserId = $this->validated('assigned_user_id');
        $rawGross = $this->validated('gross_amount');
        if ($rawGross === null || $rawGross === '') {
            $rawGross = $this->validated('billed_amount');
        }
        $summary = $this->validated('summary');
        $notes = $this->validated('notes');
        $nextFollowUpAt = $this->validated('next_follow_up_at');
        $followUpNote = $this->validated('follow_up_note');

        $grossMinor = ($rawGross !== null && $rawGross !== '')
            ? PaymentPresenter::parseAmountMinor((string) $rawGross)
            : null;

        $discountType = (string) ($this->validated('discount_type') ?: DiscountCalculatorService::TYPE_NONE);
        $rawDiscountValue = $this->validated('discount_value');
        $discountValue = ($rawDiscountValue !== null && $rawDiscountValue !== '' && is_numeric($rawDiscountValue))
            ? (float) $rawDiscountValue
            : null;
        $rawIdNumber = $this->validated('discount_id_number');
        $discountIdNumber = is_string($rawIdNumber) && trim($rawIdNumber) !== '' ? trim($rawIdNumber) : null;
        $rawReason = $this->validated('discount_reason');
        $discountReason = is_string($rawReason) && trim($rawReason) !== '' ? trim($rawReason) : null;

        // Preserve historical VAT-exemption snapshot when editing an existing statutory discount record
        // without changing its discount type.
        $isVatRegistered = (bool) $organization->is_vat_registered;
        if (
            $existing !== null
            && in_array($discountType, DiscountCalculatorService::STATUTORY_TYPES, true)
            && $existing->discount_type === $discountType
            && $existing->gross_amount_minor === $grossMinor
        ) {
            $isVatRegistered = (bool) $existing->is_vat_exempt_applied;
        }

        if ($grossMinor !== null) {
            $computed = app(DiscountCalculatorService::class)->calculate(
                grossAmountMinor: $grossMinor,
                discountType: $discountType,
                discountValue: $discountValue,
                isVatRegistered: $isVatRegistered,
                discountIdNumber: $discountIdNumber,
                discountReason: $discountReason,
            );

            $billedAmountMinor = $computed['net_amount_minor'];
            $discountColumns = [
                'gross_amount_minor' => $computed['gross_amount_minor'],
                'discount_type' => $computed['discount_type'],
                'discount_value' => $computed['discount_value'],
                'vat_exempt_amount_minor' => $computed['vat_exempt_amount_minor'],
                'discount_amount_minor' => $computed['discount_amount_minor'],
                'is_vat_exempt_applied' => $computed['is_vat_exempt_applied'],
                'discount_id_number' => $computed['discount_id_number'],
                'discount_reason' => $computed['discount_reason'],
            ];
        } else {
            $billedAmountMinor = null;
            $discountColumns = [
                'gross_amount_minor' => null,
                'discount_type' => DiscountCalculatorService::TYPE_NONE,
                'discount_value' => null,
                'vat_exempt_amount_minor' => 0,
                'discount_amount_minor' => 0,
                'is_vat_exempt_applied' => false,
                'discount_id_number' => null,
                'discount_reason' => null,
            ];
        }

        $attributes = [
            'service_catalog_item_id' => is_string($catalogItemId) && trim($catalogItemId) !== '' ? trim($catalogItemId) : null,
            'assigned_user_id' => is_numeric($assignedUserId) ? (int) $assignedUserId : null,
            'billed_amount_minor' => $billedAmountMinor,
            ...$discountColumns,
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
