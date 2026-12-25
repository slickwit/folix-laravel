<?php

namespace App\Http\Requests\Workspace;

use App\Models\Appointment;
use App\Support\WorkspaceOrganization;
use Illuminate\Foundation\Http\FormRequest;

class SendBulkAppointmentRemindersRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $organization = app(WorkspaceOrganization::class)->model();

        return $user !== null
            && $organization !== null
            && $user->can('viewAny', [Appointment::class, $organization]);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'appointment_ids' => ['required', 'array', 'min:1', 'max:100'],
            'appointment_ids.*' => ['required', 'string', 'distinct'],
        ];
    }
}
