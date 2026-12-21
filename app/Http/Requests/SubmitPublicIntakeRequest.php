<?php

namespace App\Http\Requests;

use App\Models\IntakeForm;
use App\Models\IntakeFormVersion;
use App\Support\SignatureImage;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;
use LogicException;

class SubmitPublicIntakeRequest extends FormRequest
{
    private ?IntakeFormVersion $resolvedVersion = null;

    private ?string $sanitizedSignaturePng = null;

    public function authorize(): bool
    {
        return true;
    }

    public function intakeForm(): IntakeForm
    {
        $form = $this->route('intakeForm');

        if (! $form instanceof IntakeForm) {
            throw new LogicException('The public intake form must be resolved before validation.');
        }

        return $form;
    }

    public function formVersion(): IntakeFormVersion
    {
        if ($this->resolvedVersion instanceof IntakeFormVersion) {
            return $this->resolvedVersion;
        }

        $versionId = $this->input('form_version_id');

        if (! is_string($versionId) || $versionId === '') {
            throw new LogicException('The intake form version could not be resolved.');
        }

        $this->resolvedVersion = $this->intakeForm()
            ->versions()
            ->whereKey($versionId)
            ->firstOrFail();

        return $this->resolvedVersion;
    }

    public function sanitizedSignaturePng(): ?string
    {
        return $this->sanitizedSignaturePng;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $intakeForm = $this->intakeForm();
        $version = $this->findSubmittedVersion($intakeForm);
        $consent = $version !== null ? ($version->consent_config ?? []) : [];
        $consentRequired = (bool) ($consent['required'] ?? false);
        $signatureRequired = (bool) ($consent['signature_required'] ?? false);
        $hasSignatureInput = is_string($this->input('signature_data')) && trim($this->input('signature_data')) !== '';
        $requiresSignerDetails = $signatureRequired || $hasSignatureInput;

        $rules = [
            'form_version_id' => [
                'required',
                'string',
                'ulid',
                Rule::exists('intake_form_versions', 'id')->where('intake_form_id', $intakeForm->id),
            ],
            'consented' => $consentRequired || $requiresSignerDetails
                ? ['required', 'accepted']
                : ['nullable', 'boolean'],
            'signature_data' => $signatureRequired
                ? ['required', 'string', 'max:700000']
                : ['nullable', 'string', 'max:700000'],
            'signer_name' => $requiresSignerDetails
                ? ['required', 'string', 'max:255']
                : ['nullable', 'string', 'max:255'],
            'signer_relationship' => $requiresSignerDetails
                ? ['required', 'string', 'max:64']
                : ['nullable', 'string', 'max:64'],
        ];

        return [...$rules, ...$this->answerRules($version)];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        $attributes = [
            'consented' => 'consent agreement',
            'signature_data' => 'signature',
            'signer_name' => 'signer full name',
            'signer_relationship' => 'signer relationship',
        ];

        $version = $this->findSubmittedVersion($this->intakeForm());

        foreach ($this->extractFields($version) as $field) {
            $attributes['answers.'.$field['key']] = $field['label'];
        }

        return $attributes;
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'consented.required' => 'Please confirm that you agree to the consent terms before checking in.',
            'consented.accepted' => 'Please confirm that you agree to the consent terms before checking in.',
            'signature_data.required' => 'Please sign inside the signature box before checking in.',
            'signer_name.required' => 'Enter the full name of the person signing this form.',
            'signer_relationship.required' => 'Specify the signer’s relationship (for example, Parent or Guardian).',
            'answers.array' => 'Unexpected fields were included in the form response.',
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $intakeForm = $this->intakeForm();

                if (! $intakeForm->isAcceptingSubmissions()) {
                    $validator->errors()->add('form', 'This intake form is no longer accepting responses.');

                    return;
                }

                $signatureData = $this->input('signature_data');

                if (! is_string($signatureData) || trim($signatureData) === '') {
                    return;
                }

                $sanitized = SignatureImage::decodeAndSanitizePng($signatureData);

                if ($sanitized === null) {
                    $validator->errors()->add('signature_data', 'The signature image could not be read. Please clear and sign again.');

                    return;
                }

                $this->sanitizedSignaturePng = $sanitized;
            },
        ];
    }

    /**
     * Extract only the defined answer keys in normalized form.
     *
     * @return array<string, mixed>
     */
    public function validatedAnswers(): array
    {
        $rawAnswers = $this->validated('answers');
        $answers = is_array($rawAnswers) ? $rawAnswers : [];
        $normalized = [];

        foreach ($this->extractFields($this->formVersion()) as $field) {
            $key = $field['key'];
            $value = $answers[$key] ?? null;

            if ($field['type'] === 'checkbox_group') {
                $normalized[$key] = is_array($value) ? array_values($value) : [];

                continue;
            }

            if ($field['type'] === 'yes_no') {
                $normalized[$key] = is_bool($value) ? $value : ($value === null ? null : filter_var($value, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE));

                continue;
            }

            if ($field['type'] === 'checkbox') {
                $normalized[$key] = filter_var($value, FILTER_VALIDATE_BOOLEAN);

                continue;
            }

            if (is_string($value)) {
                $trimmed = trim($value);
                $normalized[$key] = $trimmed === '' ? null : $trimmed;

                continue;
            }

            $normalized[$key] = $value;
        }

        return $normalized;
    }

    private function findSubmittedVersion(IntakeForm $intakeForm): ?IntakeFormVersion
    {
        if ($this->resolvedVersion instanceof IntakeFormVersion) {
            return $this->resolvedVersion;
        }

        $versionId = $this->input('form_version_id');

        if (! is_string($versionId) || $versionId === '') {
            return null;
        }

        $this->resolvedVersion = $intakeForm->versions()->whereKey($versionId)->first();

        return $this->resolvedVersion;
    }

    /**
     * @return array<string, mixed>
     */
    private function answerRules(?IntakeFormVersion $version): array
    {
        $fields = $this->extractFields($version);

        if ($fields === []) {
            return ['answers' => ['present', 'array']];
        }

        $allowedKeys = array_map(fn (array $field): string => $field['key'], $fields);
        $rules = [
            'answers' => ['required', 'array:'.implode(',', $allowedKeys)],
        ];

        foreach ($fields as $field) {
            $key = 'answers.'.$field['key'];
            $presence = $field['required'] ? 'required' : 'nullable';

            switch ($field['type']) {
                case 'checkbox_group':
                    $rules[$key] = $field['required'] ? ['required', 'array', 'min:1'] : ['nullable', 'array'];
                    $rules[$key.'.*'] = ['string', Rule::in($field['option_values'])];
                    break;

                case 'yes_no':
                    $rules[$key] = [$presence, 'boolean'];
                    break;

                case 'checkbox':
                    $rules[$key] = $field['required'] ? ['required', 'accepted'] : ['nullable', 'boolean'];
                    break;

                case 'select':
                    $rules[$key] = [$presence, 'string', Rule::in($field['option_values'])];
                    break;

                case 'email':
                    $rules[$key] = [$presence, 'string', 'email', 'max:255'];
                    break;

                case 'tel':
                    $rules[$key] = [$presence, 'string', 'max:40'];
                    break;

                case 'date':
                    $rules[$key] = [$presence, 'date_format:Y-m-d'];
                    break;

                case 'textarea':
                    $rules[$key] = [$presence, 'string', 'max:4000'];
                    break;

                default:
                    $rules[$key] = [$presence, 'string', 'max:255'];
                    break;
            }
        }

        return $rules;
    }

    /**
     * @return list<array{key: string, label: string, type: string, required: bool, maps_to: ?string, option_values: list<string>}>
     */
    private function extractFields(?IntakeFormVersion $version): array
    {
        $definition = $version !== null ? $version->definition : [];
        $sections = is_array($definition['sections'] ?? null) ? $definition['sections'] : [];
        $fields = [];

        foreach ($sections as $section) {
            if (! is_array($section) || ! is_array($section['fields'] ?? null)) {
                continue;
            }

            foreach ($section['fields'] as $field) {
                if (! is_array($field) || ! is_string($field['key'] ?? null) || $field['key'] === '') {
                    continue;
                }

                $optionValues = [];

                if (is_array($field['options'] ?? null)) {
                    foreach ($field['options'] as $option) {
                        if (is_array($option) && is_string($option['value'] ?? null)) {
                            $optionValues[] = $option['value'];
                        }
                    }
                }

                $fields[] = [
                    'key' => $field['key'],
                    'label' => is_string($field['label'] ?? null) ? $field['label'] : $field['key'],
                    'type' => is_string($field['type'] ?? null) ? $field['type'] : 'text',
                    'required' => (bool) ($field['required'] ?? false),
                    'maps_to' => is_string($field['maps_to'] ?? null) ? $field['maps_to'] : null,
                    'option_values' => $optionValues,
                ];
            }
        }

        return $fields;
    }
}
