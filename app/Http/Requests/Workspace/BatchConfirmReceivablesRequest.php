<?php

namespace App\Http\Requests\Workspace;

use App\Enums\WorkspacePermission;
use App\Models\Payment;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class BatchConfirmReceivablesRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $organization = app(WorkspaceOrganization::class)->model();

        return $user !== null
            && $organization !== null
            && $user->hasWorkspacePermission(WorkspacePermission::PaymentsConfirm, $organization);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $organization = app(WorkspaceOrganization::class)->requireModel();

        return [
            'payment_ids' => ['required', 'array', 'min:1'],
            'payment_ids.*' => [
                'required',
                'string',
                'ulid',
                Rule::exists('payments', 'id')
                    ->where('organization_id', $organization->id)
                    ->where('status', Payment::STATUS_PENDING),
            ],
            'payout_reference' => ['nullable', 'string', 'max:255'],
            'paid_at' => ['nullable', 'date'],
        ];
    }

    public function resolvedPaidAtUtc(string $timezone): CarbonImmutable
    {
        $raw = $this->validated('paid_at');

        if (is_string($raw) && trim($raw) !== '') {
            return CarbonImmutable::parse($raw, $timezone)->utc();
        }

        return CarbonImmutable::now($timezone)->utc();
    }
}
