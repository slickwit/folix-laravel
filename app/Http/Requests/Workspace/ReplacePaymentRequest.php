<?php

namespace App\Http\Requests\Workspace;

use App\Models\Organization;
use App\Models\Payment;
use App\Services\PaymentVoidGuardService;
use App\Support\PaymentPresenter;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;
use LogicException;

class ReplacePaymentRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $payment = $this->route('payment');

        return $user !== null
            && $payment instanceof Payment
            && $user->can('replace', $payment);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $organization = app(WorkspaceOrganization::class)->requireModel();
        $methods = array_keys(WorkspaceOrganization::paymentMethodsFor($organization));
        $payment = $this->route('payment');

        if (! $payment instanceof Payment) {
            throw new LogicException('The payment must be resolved before validation.');
        }

        return [
            'reason' => ['required', 'string', 'max:500'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:99999999'],
            'method' => ['required', 'string', Rule::in($methods)],
            'payer_type' => ['required', 'string', Rule::in([Payment::PAYER_CLIENT, Payment::PAYER_THIRD_PARTY])],
            'payer_name' => ['nullable', 'string', 'max:255', 'required_if:payer_type,'.Payment::PAYER_THIRD_PARTY],
            'provider_reference' => ['nullable', 'string', 'max:255'],
            'paid_at' => ['required', 'date'],
            'service_record_id' => [
                'nullable',
                'string',
                'ulid',
                Rule::exists('service_records', 'id')
                    ->where('organization_id', $organization->id)
                    ->where('client_id', $payment->client_id),
            ],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'reason.required' => 'Provide a reason for voiding and replacing this payment.',
            'amount.required' => 'Enter the corrected payment amount.',
            'amount.gt' => 'Enter an amount greater than zero.',
            'payer_name.required_if' => 'Enter the third-party payer name.',
            'paid_at.required' => 'Enter the date and time this payment was received.',
            'service_record_id.exists' => 'The selected service record does not belong to this client.',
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

                if ($payment instanceof Payment && $payment->status !== Payment::STATUS_CONFIRMED) {
                    $validator->errors()->add('payment', 'Only confirmed payments can be replaced.');
                }

                if ($payment instanceof Payment) {
                    $linkedMessage = app(PaymentVoidGuardService::class)->linkedCounterSaleMessage($payment);
                    if ($linkedMessage !== null) {
                        $validator->errors()->add('payment', $linkedMessage);
                    }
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

    public function reason(): string
    {
        return trim((string) $this->validated('reason'));
    }

    /**
     * @return array{service_record_id: ?string, amount_minor: int, method: string, payer_type: string, payer_name: ?string, provider_reference: ?string, paid_at: CarbonImmutable}
     */
    public function replacementChanges(Organization $organization): array
    {
        $serviceRecordId = $this->validated('service_record_id');
        $payerType = (string) $this->validated('payer_type');
        $payerName = $this->validated('payer_name');
        $providerReference = $this->validated('provider_reference');
        $amount = $this->validated('amount');

        return [
            'service_record_id' => is_string($serviceRecordId) && $serviceRecordId !== '' ? $serviceRecordId : null,
            'amount_minor' => PaymentPresenter::parseAmountMinor(is_numeric($amount) ? (string) $amount : 0),
            'method' => (string) $this->validated('method'),
            'payer_type' => $payerType,
            'payer_name' => $payerType === Payment::PAYER_THIRD_PARTY && is_string($payerName) && trim($payerName) !== ''
                ? trim($payerName)
                : null,
            'provider_reference' => is_string($providerReference) && trim($providerReference) !== ''
                ? trim($providerReference)
                : null,
            'paid_at' => CarbonImmutable::parse(trim((string) $this->validated('paid_at')), $organization->timezone)->utc(),
        ];
    }
}
