<?php

namespace App\Http\Requests\Workspace;

use App\Models\Appointment;
use App\Support\WorkspaceOrganization;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class LinkAppointmentClientRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $organization = app(WorkspaceOrganization::class)->model();

        return [
            'mode' => ['required', Rule::in(['existing', 'create', 'check_in'])],
            'client_id' => [
                'required_if:mode,existing',
                'nullable',
                'string',
                'ulid',
                $organization !== null
                    ? Rule::exists('clients', 'id')
                        ->where('organization_id', $organization->id)
                        ->whereNull('archived_at')
                    : 'prohibited',
            ],
            'intake_submission_id' => [
                'required_if:mode,check_in',
                'nullable',
                'string',
                'ulid',
                $organization !== null
                    ? Rule::exists('intake_submissions', 'id')
                        ->where('organization_id', $organization->id)
                        ->whereNull('client_id')
                    : 'prohibited',
            ],
            'display_name' => ['required_if:mode,create', 'nullable', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'email' => ['nullable', 'email', 'max:255'],
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $appointment = $this->route('appointment');

                if ($appointment instanceof Appointment && $appointment->client_id !== null) {
                    $validator->errors()->add('appointment', 'This appointment is already linked.');
                }
            },
        ];
    }
}
