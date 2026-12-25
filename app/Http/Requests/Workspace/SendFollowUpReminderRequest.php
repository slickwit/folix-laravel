<?php

namespace App\Http\Requests\Workspace;

use App\Models\ServiceRecord;
use App\Services\FollowUpReminderService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SendFollowUpReminderRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $record = $this->route('serviceRecord');

        return $user !== null
            && $record instanceof ServiceRecord
            && $user->can('manageFollowUp', $record);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'channel' => [
                'required',
                'string',
                Rule::in([
                    FollowUpReminderService::CHANNEL_EMAIL,
                    FollowUpReminderService::CHANNEL_SMS,
                    FollowUpReminderService::CHANNEL_COPY,
                ]),
            ],
            'recipient_email' => [
                'nullable',
                'string',
                'email',
                'max:255',
                'required_if:channel,'.FollowUpReminderService::CHANNEL_EMAIL,
            ],
            'subject' => ['required', 'string', 'max:255'],
            'message' => ['required', 'string', 'max:4000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'recipient_email.required_if' => 'Enter a valid recipient email address to send via email.',
            'recipient_email.email' => 'Enter a valid email address.',
        ];
    }
}
