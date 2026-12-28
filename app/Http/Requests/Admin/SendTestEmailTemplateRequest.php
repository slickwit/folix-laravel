<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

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
     * @return array<string, list<string>>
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
        ];
    }
}
