<?php

namespace App\Http\Requests\Workspace;

use App\Support\WorkspaceOrganization;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\Validation\Validator;

class UpsertClientRequest extends FormRequest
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
        $organization = app(WorkspaceOrganization::class)->requireModel();

        return [
            'display_name' => ['required', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            'email' => ['nullable', 'string', 'email', 'max:255'],
            'important_alerts' => ['nullable', 'string', 'max:1000'],
            'metadata' => ['nullable', 'array'],
            'link_submission_id' => [
                'nullable',
                'string',
                'ulid',
                Rule::exists('intake_submissions', 'id')->where('organization_id', $organization->id),
            ],
            'add_to_queue' => ['nullable', 'boolean'],
            'appointment_id' => [
                'nullable',
                'string',
                'ulid',
                Rule::exists('appointments', 'id')
                    ->where('organization_id', $organization->id)
                    ->whereNull('client_id'),
            ],
            'stay_on_check_ins' => ['nullable', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'display_name.required' => 'Enter a full name before saving.',
            'email.email' => 'Enter a valid email address or leave it blank.',
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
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
                    $this->validatedMetadata = WorkspaceOrganization::validateClientMetadata($organization, $rawMetadata);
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

    /**
     * @return array{display_name: string, phone: ?string, email: ?string, important_alerts?: ?string, metadata?: ?array<string, mixed>}
     */
    public function clientAttributes(): array
    {
        $phone = $this->validated('phone');
        $email = $this->validated('email');

        $attributes = [
            'display_name' => trim((string) $this->validated('display_name')),
            'phone' => is_string($phone) && trim($phone) !== '' ? trim($phone) : null,
            'email' => is_string($email) && trim($email) !== '' ? trim($email) : null,
        ];

        if ($this->has('important_alerts')) {
            $alerts = $this->validated('important_alerts');
            $attributes['important_alerts'] = is_string($alerts) && trim($alerts) !== ''
                ? trim($alerts)
                : null;
        }

        if ($this->has('metadata')) {
            $attributes['metadata'] = $this->validatedMetadata;
        }

        return $attributes;
    }
}
