<?php

namespace App\Http\Requests\Admin;

use App\Services\EmailTemplateService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class PreviewEmailTemplateRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->isSuperAdmin() === true;
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'subject' => ['nullable', 'string', 'max:200'],
            'greeting' => ['nullable', 'string', 'max:160'],
            'body_markdown' => ['nullable', 'string', 'max:10000'],
            'cta_label' => ['nullable', 'string', 'max:80'],
            'footer_markdown' => ['nullable', 'string', 'max:4000'],
            'logo_mode' => ['nullable', 'string', Rule::in(EmailTemplateService::LOGO_MODES)],
            'simulate_business_logo' => ['nullable', 'boolean'],
        ];
    }
}
