<?php

namespace App\Http\Requests\Admin;

use App\Services\EmailTemplateService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class UpdateEmailTemplateRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->isSuperAdmin() === true;
    }

    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return [
            'subject' => ['required', 'string', 'max:200'],
            'greeting' => ['nullable', 'string', 'max:160'],
            'body_markdown' => ['required', 'string', 'max:10000'],
            'cta_label' => ['nullable', 'string', 'max:80'],
            'footer_markdown' => ['nullable', 'string', 'max:4000'],
            'is_enabled' => ['required', 'boolean'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            $key = (string) $this->route('key');
            $definition = app(EmailTemplateService::class)->definition($key);

            if ($definition === null) {
                return;
            }

            if ($definition->isRequired && $this->has('is_enabled') && ! $this->boolean('is_enabled')) {
                $validator->errors()->add('is_enabled', 'Required system email triggers cannot be paused.');
            }

            if ($definition->hasCta && trim((string) $this->input('cta_label', '')) === '') {
                $validator->errors()->add('cta_label', 'Button label is required for this email trigger.');
            }
        });
    }
}
