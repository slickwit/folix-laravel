<?php

namespace App\Http\Requests\Workspace;

use App\Models\ServiceRecord;
use Illuminate\Foundation\Http\FormRequest;

class RescheduleFollowUpRequest extends FormRequest
{
    public function authorize(): bool
    {
        $serviceRecord = $this->route('serviceRecord');

        return $this->user() !== null
            && $serviceRecord instanceof ServiceRecord
            && $this->user()->can('manageFollowUp', $serviceRecord);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'next_follow_up_at' => ['required', 'date_format:Y-m-d'],
            'follow_up_note' => ['nullable', 'string', 'max:500'],
        ];
    }
}
