<?php

namespace App\Http\Requests\Workspace;

use App\Models\Appointment;
use App\Services\AppointmentReminderService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SendAppointmentReminderRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $appointment = $this->route('appointment');

        return $user !== null
            && $appointment instanceof Appointment
            && $user->can('manage', $appointment);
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
                    AppointmentReminderService::CHANNEL_EMAIL,
                    AppointmentReminderService::CHANNEL_SMS,
                    AppointmentReminderService::CHANNEL_COPY,
                ]),
            ],
            'kind' => [
                'nullable',
                'string',
                Rule::in([
                    AppointmentReminderService::KIND_REMINDER,
                    AppointmentReminderService::KIND_NO_SHOW,
                    AppointmentReminderService::KIND_CANCELLED,
                ]),
            ],
            'recipient_email' => [
                'nullable',
                'string',
                'email',
                'max:255',
                'required_if:channel,'.AppointmentReminderService::CHANNEL_EMAIL,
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
