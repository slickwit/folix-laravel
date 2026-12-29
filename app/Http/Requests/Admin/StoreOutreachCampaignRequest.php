<?php

namespace App\Http\Requests\Admin;

use App\Services\OutreachCampaignService;
use Illuminate\Foundation\Http\FormRequest;

class StoreOutreachCampaignRequest extends FormRequest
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
            'name' => ['required', 'string', 'max:160'],
            'sender_id' => ['required', 'string', 'exists:outreach_senders,id'],
            'template_id' => ['nullable', 'string', 'exists:outreach_templates,id'],
            'subject' => ['required', 'string', 'max:200'],
            'body_text' => ['required', 'string', 'max:10000'],
            'cta_label' => ['nullable', 'string', 'max:80'],
            'delay_seconds' => [
                'required',
                'integer',
                'min:'.OutreachCampaignService::MIN_DELAY_SECONDS,
                'max:'.OutreachCampaignService::MAX_DELAY_SECONDS,
            ],
            'skip_previously_contacted' => ['nullable', 'boolean'],
            'recipients' => ['required', 'array', 'min:1', 'max:500'],
            'recipients.*.email' => ['required', 'email', 'max:190'],
            'recipients.*.business_name' => ['nullable', 'string', 'max:160'],
            'recipients.*.city' => ['nullable', 'string', 'max:120'],
        ];
    }
}
