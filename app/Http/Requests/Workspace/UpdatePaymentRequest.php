<?php

namespace App\Http\Requests\Workspace;

use App\Models\Organization;
use App\Models\Payment;
use App\Support\PaymentPresenter;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class UpdatePaymentRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $payment = $this->route('payment');

        return $user !== null
            && $payment instanceof Payment
            && $user->can('update', $payment);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $organization = app(WorkspaceOrganization::class)->requireModel();
        $methods = array_keys(WorkspaceOrganization::paymentMethodsFor($organization));

        return [
            'amount' => ['required', 'numeric', 'gt:0', 'max:99999999'],
            'method' => ['required', 'string', Rule::in($methods)],
            'payer_type' => ['required', 'string', Rule::in([Payment::PAYER_CLIENT, Payment::PAYER_THIRD_PARTY])],
            'payer_name' => ['nullable', 'string', 'max:255', 'required_if:payer_type,'.Payment::PAYER_THIRD_PARTY],
            'provider_reference' => ['nullable', 'string', 'max:255'],
            'reference' => ['nullable', 'string', 'max:255'],
            'paid_at' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $payment = $this->route('payment');

                if ($payment instanceof Payment && $payment->status !== Payment::STATUS_PENDING) {
                    $validator->errors()->add('status', 'Only pending payments can be edited. Use Void or Replace for confirmed payments.');
                }

                $organization = app(WorkspaceOrganization::class)->requireModel();

                if (
                    $this->input('payer_type') === Payment::PAYER_THIRD_PARTY
                    && ! $organization->accepts_third_party_payers
                ) {
                    $validator->errors()->add(
                        'payer_type',
                        'Third-party / HMO payers are currently disabled in Organization Settings.',
                    );
                }
            },
        ];
    }

    /**
     * @return array{amount_minor: int, method: string, payer_type: string, payer_name: ?string, provider_reference: ?string, paid_at: ?CarbonImmutable, metadata: ?array<string, mixed>}
     */
    public function updatedAttributes(Organization $organization, Payment $payment): array
    {
        $payerType = (string) $this->validated('payer_type');
        $payerName = $this->validated('payer_name');
        $rawRef = $this->validated('provider_reference') ?? $this->validated('reference');
        $paidAt = $this->validated('paid_at');
        $amount = $this->validated('amount');
        $notes = $this->validated('notes');

        $metadata = $payment->metadata ?? [];
        if (is_string($notes) && trim($notes) !== '') {
            $metadata['notes'] = trim($notes);
        } elseif ($this->has('notes')) {
            unset($metadata['notes']);
        }

        return [
            'amount_minor' => PaymentPresenter::parseAmountMinor(is_numeric($amount) ? (string) $amount : 0),
            'method' => (string) $this->validated('method'),
            'payer_type' => $payerType,
            'payer_name' => $payerType === Payment::PAYER_THIRD_PARTY && is_string($payerName) && trim($payerName) !== ''
                ? trim($payerName)
                : null,
            'provider_reference' => is_string($rawRef) && trim($rawRef) !== ''
                ? trim($rawRef)
                : null,
            'paid_at' => is_string($paidAt) && $paidAt !== ''
                ? CarbonImmutable::parse($paidAt, $organization->timezone)->utc()
                : null,
            'metadata' => $metadata !== [] ? $metadata : null,
        ];
    }
}
