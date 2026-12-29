<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

class SendOutreachTestRequest extends FormRequest
{
    public function authorize(): bool
    {
        return (bool) $this->user()?->is_super_admin;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'sender_id' => ['required', 'string', 'exists:outreach_senders,id'],
            'recipient_email' => ['nullable', 'email', 'max:190'],
            'subject' => ['required', 'string', 'max:200'],
            'body_text' => ['required', 'string', 'max:10000'],
            'cta_label' => ['nullable', 'string', 'max:80'],
            'sample_business_name' => ['nullable', 'string', 'max:160'],
            'sample_city' => ['nullable', 'string', 'max:120'],
        ];
    }
}
