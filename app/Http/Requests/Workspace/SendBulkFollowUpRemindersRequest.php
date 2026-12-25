<?php

namespace App\Http\Requests\Workspace;

use App\Models\ServiceRecord;
use App\Support\WorkspaceOrganization;
use Illuminate\Foundation\Http\FormRequest;

class SendBulkFollowUpRemindersRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $organization = app(WorkspaceOrganization::class)->model();

        return $user !== null
            && $organization !== null
            && $user->can('viewAny', [ServiceRecord::class, $organization]);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'service_record_ids' => ['required', 'array', 'min:1', 'max:100'],
            'service_record_ids.*' => ['required', 'string', 'distinct'],
        ];
    }
}
