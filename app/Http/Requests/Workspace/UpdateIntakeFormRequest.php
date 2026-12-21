<?php

namespace App\Http\Requests\Workspace;

use App\Models\IntakeForm;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class UpdateIntakeFormRequest extends FormRequest
{
    /**
     * @var list<string>
     */
    public const FIELD_TYPES = [
        'text',
        'tel',
        'email',
        'date',
        'textarea',
        'select',
        'checkbox',
        'checkbox_group',
        'yes_no',
    ];

    public const DEFAULT_CONSENT_TITLE = 'Consent & Authorization';

    public function authorize(): bool
    {
        $user = $this->user();
        $intakeForm = $this->route('intakeForm');

        return $user !== null
            && $intakeForm instanceof IntakeForm
            && $user->can('update', $intakeForm);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:160'],
            'publish' => ['sometimes', 'boolean'],
            'definition' => ['required', 'array'],
            'definition.sections' => ['required', 'array', 'min:1', 'max:20'],
            'definition.sections.*.key' => ['required', 'string', 'max:64', 'regex:/^[a-z][a-z0-9_]*$/'],
            'definition.sections.*.title' => ['required', 'string', 'max:120'],
            'definition.sections.*.description' => ['nullable', 'string', 'max:500'],
            'definition.sections.*.fields' => ['required', 'array', 'min:1', 'max:50'],
            'definition.sections.*.fields.*.key' => ['required', 'string', 'max:64', 'regex:/^[a-z][a-z0-9_]*$/'],
            'definition.sections.*.fields.*.type' => ['required', 'string', Rule::in(self::FIELD_TYPES)],
            'definition.sections.*.fields.*.label' => ['required', 'string', 'max:160'],
            'definition.sections.*.fields.*.required' => ['required', 'boolean'],
            'definition.sections.*.fields.*.placeholder' => ['nullable', 'string', 'max:160'],
            'definition.sections.*.fields.*.help_text' => ['nullable', 'string', 'max:300'],
            'definition.sections.*.fields.*.maps_to' => [
                'nullable',
                'string',
                'max:120',
                'regex:/^client\.(display_name|phone|email|metadata\.[a-z0-9_]+(\.[a-z0-9_]+)*)$/',
            ],
            'definition.sections.*.fields.*.options' => ['nullable', 'array', 'max:60'],
            'definition.sections.*.fields.*.options.*.value' => [
                'required_with:definition.sections.*.fields.*.options',
                'string',
                'max:120',
            ],
            'definition.sections.*.fields.*.options.*.label' => [
                'required_with:definition.sections.*.fields.*.options',
                'string',
                'max:160',
            ],
            'consent_config' => ['nullable', 'array'],
            'consent_config.title' => ['nullable', 'string', 'max:160'],
            'consent_config.text' => ['required_with:consent_config', 'string', 'max:5000'],
            'consent_config.required' => ['required_with:consent_config', 'boolean'],
            'consent_config.signature_required' => ['required_with:consent_config', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'definition.sections.min' => 'Include at least one section in the intake form.',
            'definition.sections.*.fields.min' => 'Each section must contain at least one field.',
            'definition.sections.*.key.regex' => 'Section keys must start with a letter and use lowercase letters, numbers, or underscores.',
            'definition.sections.*.fields.*.key.regex' => 'Field keys must start with a letter and use lowercase letters, numbers, or underscores.',
            'consent_config.text.required_with' => 'Enter the consent body text or disable the consent section.',
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $rawSections = $this->input('definition.sections');

                if (! is_array($rawSections)) {
                    return;
                }

                $sectionKeys = [];
                $fieldKeys = [];
                $hasPrimaryNameField = false;

                foreach ($rawSections as $sectionIndex => $section) {
                    if (! is_array($section)) {
                        continue;
                    }

                    $sectionKey = $section['key'] ?? null;

                    if (is_string($sectionKey) && $sectionKey !== '') {
                        if (isset($sectionKeys[$sectionKey])) {
                            $validator->errors()->add(
                                "definition.sections.{$sectionIndex}.key",
                                'Each section must have a unique key.',
                            );
                        }

                        $sectionKeys[$sectionKey] = true;
                    }

                    $fields = $section['fields'] ?? null;

                    if (! is_array($fields)) {
                        continue;
                    }

                    foreach ($fields as $fieldIndex => $field) {
                        if (! is_array($field)) {
                            continue;
                        }

                        $fieldKey = $field['key'] ?? null;

                        if (is_string($fieldKey) && $fieldKey !== '') {
                            if (isset($fieldKeys[$fieldKey])) {
                                $validator->errors()->add(
                                    "definition.sections.{$sectionIndex}.fields.{$fieldIndex}.key",
                                    'Each field must have a unique key across the form.',
                                );
                            }

                            $fieldKeys[$fieldKey] = true;
                        }

                        $type = is_string($field['type'] ?? null) ? $field['type'] : '';
                        $required = filter_var($field['required'] ?? false, FILTER_VALIDATE_BOOLEAN);
                        $mapsTo = is_string($field['maps_to'] ?? null) ? trim($field['maps_to']) : '';

                        if ($mapsTo === 'client.display_name' && $type === 'text' && $required) {
                            $hasPrimaryNameField = true;
                        }

                        if (in_array($type, ['select', 'checkbox_group'], true)) {
                            $this->validateFieldOptions($validator, $sectionIndex, $fieldIndex, $field['options'] ?? null);
                        }
                    }
                }

                if (! $hasPrimaryNameField) {
                    $validator->errors()->add(
                        'definition.sections',
                        'Keep at least one required text field linked to the primary name so submissions can be matched.',
                    );
                }

                $intakeForm = $this->route('intakeForm');

                if ($this->shouldPublish() && $intakeForm instanceof IntakeForm && $intakeForm->status === IntakeForm::STATUS_CLOSED) {
                    $validator->errors()->add(
                        'status',
                        'Reopen the form before publishing a new version.',
                    );
                }
            },
        ];
    }

    public function shouldPublish(): bool
    {
        return $this->boolean('publish', true);
    }

    /**
     * @return array{sections: list<array<string, mixed>>}
     */
    public function normalizedDefinition(): array
    {
        $rawSections = $this->validated('definition.sections');
        $sections = [];

        if (! is_array($rawSections)) {
            return ['sections' => []];
        }

        foreach ($rawSections as $rawSection) {
            if (! is_array($rawSection)) {
                continue;
            }

            $fields = [];
            $rawFields = is_array($rawSection['fields'] ?? null) ? $rawSection['fields'] : [];

            foreach ($rawFields as $rawField) {
                if (! is_array($rawField)) {
                    continue;
                }

                $type = (string) $rawField['type'];
                $field = [
                    'key' => trim((string) $rawField['key']),
                    'type' => $type,
                    'label' => trim((string) $rawField['label']),
                    'required' => (bool) $rawField['required'],
                ];

                $placeholder = $this->trimmedOrNull($rawField['placeholder'] ?? null);
                $helpText = $this->trimmedOrNull($rawField['help_text'] ?? null);
                $mapsTo = $this->trimmedOrNull($rawField['maps_to'] ?? null);

                if ($placeholder !== null) {
                    $field['placeholder'] = $placeholder;
                }

                if ($helpText !== null) {
                    $field['help_text'] = $helpText;
                }

                if ($mapsTo !== null) {
                    $field['maps_to'] = $mapsTo;
                }

                if (in_array($type, ['select', 'checkbox_group'], true) && is_array($rawField['options'] ?? null)) {
                    $options = [];

                    foreach ($rawField['options'] as $rawOption) {
                        if (! is_array($rawOption)) {
                            continue;
                        }

                        $value = trim((string) ($rawOption['value'] ?? ''));
                        $label = trim((string) ($rawOption['label'] ?? ''));

                        if ($value !== '' && $label !== '') {
                            $options[] = [
                                'value' => $value,
                                'label' => $label,
                            ];
                        }
                    }

                    $field['options'] = $options;
                }

                $fields[] = $field;
            }

            $section = [
                'key' => trim((string) $rawSection['key']),
                'title' => trim((string) $rawSection['title']),
                'fields' => $fields,
            ];

            $description = $this->trimmedOrNull($rawSection['description'] ?? null);

            if ($description !== null) {
                $section['description'] = $description;
            }

            $sections[] = $section;
        }

        return ['sections' => $sections];
    }

    /**
     * @return ?array{title: string, text: string, required: bool, signature_required: bool}
     */
    public function normalizedConsentConfig(): ?array
    {
        $rawConsent = $this->validated('consent_config');

        if (! is_array($rawConsent)) {
            return null;
        }

        $title = $this->trimmedOrNull($rawConsent['title'] ?? null) ?? self::DEFAULT_CONSENT_TITLE;
        $text = trim((string) ($rawConsent['text'] ?? ''));
        $signatureRequired = (bool) ($rawConsent['signature_required'] ?? false);
        $required = $signatureRequired || (bool) ($rawConsent['required'] ?? false);

        return [
            'title' => $title,
            'text' => $text,
            'required' => $required,
            'signature_required' => $signatureRequired,
        ];
    }

    private function validateFieldOptions(
        Validator $validator,
        int|string $sectionIndex,
        int|string $fieldIndex,
        mixed $rawOptions,
    ): void {
        if (! is_array($rawOptions) || count($rawOptions) === 0) {
            $validator->errors()->add(
                "definition.sections.{$sectionIndex}.fields.{$fieldIndex}.options",
                'Add at least one option for dropdown and checkbox list fields.',
            );

            return;
        }

        $seenValues = [];

        foreach ($rawOptions as $optionIndex => $option) {
            if (! is_array($option)) {
                continue;
            }

            $value = trim((string) ($option['value'] ?? ''));

            if ($value === '') {
                $validator->errors()->add(
                    "definition.sections.{$sectionIndex}.fields.{$fieldIndex}.options.{$optionIndex}.value",
                    'Each option needs a non-empty value.',
                );

                continue;
            }

            if (isset($seenValues[$value])) {
                $validator->errors()->add(
                    "definition.sections.{$sectionIndex}.fields.{$fieldIndex}.options.{$optionIndex}.value",
                    'Option values within a field must be unique.',
                );
            }

            $seenValues[$value] = true;
        }
    }

    private function trimmedOrNull(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }
}
