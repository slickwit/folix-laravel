<?php

namespace App\Http\Requests\Admin;

use App\Models\OutreachSender;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreOutreachSenderRequest extends FormRequest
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
            'label' => ['required', 'string', 'max:120'],
            'from_name' => ['required', 'string', 'max:120'],
            'from_email' => ['required', 'email', 'max:190'],
            'reply_to_email' => ['nullable', 'email', 'max:190'],
            'mailer_mode' => ['required', 'string', Rule::in(OutreachSender::MAILER_MODES)],
            'smtp_host' => ['required_if:mailer_mode,'.OutreachSender::MAILER_CUSTOM_SMTP, 'nullable', 'string', 'max:190'],
            'smtp_port' => ['required_if:mailer_mode,'.OutreachSender::MAILER_CUSTOM_SMTP, 'nullable', 'integer', 'min:1', 'max:65535'],
            'smtp_encryption' => ['nullable', 'string', Rule::in(OutreachSender::ENCRYPTIONS)],
            'smtp_username' => ['required_if:mailer_mode,'.OutreachSender::MAILER_CUSTOM_SMTP, 'nullable', 'string', 'max:190'],
            'smtp_password' => ['required_if:mailer_mode,'.OutreachSender::MAILER_CUSTOM_SMTP, 'nullable', 'string', 'max:500'],
            'daily_limit' => ['required', 'integer', 'min:1', 'max:1000'],
            'is_default' => ['nullable', 'boolean'],
            'is_active' => ['nullable', 'boolean'],
        ];
    }
}
