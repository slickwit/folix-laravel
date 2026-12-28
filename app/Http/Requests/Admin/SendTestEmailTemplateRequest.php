<?php

namespace App\Http\Requests\Admin;

use App\Services\EmailTemplateService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SendTestEmailTemplateRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->isSuperAdmin() === true;
    }

    protected function prepareForValidation(): void
    {
        $recipient = $this->input('recipient_email');

        $this->merge([
            'recipient_email' => is_string($recipient) ? strtolower(trim($recipient)) : $recipient,
        ]);
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'recipient_email' => ['required', 'string', 'email:rfc', 'max:255'],
            'subject' => ['nullable', 'string', 'max:200'],
            'greeting' => ['nullable', 'string', 'max:160'],
            'body_markdown' => ['nullable', 'string', 'max:10000'],
            'cta_label' => ['nullable', 'string', 'max:80'],
            'footer_markdown' => ['nullable', 'string', 'max:4000'],
            'logo_mode' => ['nullable', 'string', Rule::in(EmailTemplateService::LOGO_MODES)],
        ];
    }
}
