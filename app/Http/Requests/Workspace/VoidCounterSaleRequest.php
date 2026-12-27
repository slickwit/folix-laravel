<?php

namespace App\Http\Requests\Workspace;

use App\Models\CounterSale;
use App\Support\WorkspaceOrganization;
use Illuminate\Foundation\Http\FormRequest;

class VoidCounterSaleRequest extends FormRequest
{
    public function authorize(WorkspaceOrganization $workspace): bool
    {
        return $this->user()?->can('void', [CounterSale::class, $workspace->requireModel()]) ?? false;
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('reason') && is_string($this->input('reason'))) {
            $this->merge(['reason' => trim($this->input('reason'))]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'reason' => ['required', 'string', 'max:500'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'reason.required' => 'Please enter a reason for voiding this slip.',
        ];
    }
}
