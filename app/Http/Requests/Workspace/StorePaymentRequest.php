<?php

namespace App\Http\Requests\Workspace;

use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Support\PaymentPresenter;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class StorePaymentRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $organization = app(WorkspaceOrganization::class)->model();

        return $user !== null
            && $organization !== null
            && $user->can('create', [Payment::class, $organization]);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $organization = app(WorkspaceOrganization::class)->requireModel();
        $methods = array_keys(WorkspaceOrganization::paymentMethodsFor($organization));
        $clientId = $this->input('client_id');

        return [
            'client_id' => [
                'required',
                'string',
                'ulid',
                Rule::exists('clients', 'id')->where('organization_id', $organization->id),
            ],
            'service_record_id' => [
                'nullable',
                'string',
                'ulid',
                Rule::exists('service_records', 'id')
                    ->where('organization_id', $organization->id)
                    ->where('client_id', is_string($clientId) ? $clientId : ''),
            ],
            'amount' => ['required', 'numeric', 'gt:0', 'max:99999999'],
            'method' => ['required', 'string', Rule::in($methods)],
            'status' => ['required', 'string', Rule::in([Payment::STATUS_PENDING, Payment::STATUS_CONFIRMED])],
            'payer_type' => ['required', 'string', Rule::in([Payment::PAYER_CLIENT, Payment::PAYER_THIRD_PARTY])],
            'payer_name' => ['nullable', 'string', 'max:255', 'required_if:payer_type,'.Payment::PAYER_THIRD_PARTY],
            'provider_reference' => ['nullable', 'string', 'max:255'],
            'paid_at' => ['nullable', 'date', 'required_if:status,'.Payment::STATUS_CONFIRMED],
            'notes' => ['nullable', 'string', 'max:500'],
            'enforce_overpayment_guard' => ['nullable', 'boolean'],
            'allow_overpayment' => ['nullable', 'boolean'],
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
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

                if (
                    $this->boolean('enforce_overpayment_guard')
                    && ! $this->boolean('allow_overpayment')
                    && ! $validator->errors()->has('amount')
                    && ! $validator->errors()->has('service_record_id')
                ) {
                    $serviceRecordId = $this->input('service_record_id');
                    $amount = $this->input('amount');

                    if (is_string($serviceRecordId) && $serviceRecordId !== '' && is_numeric($amount)) {
                        $record = ServiceRecord::query()
                            ->select(['id', 'billed_amount_minor'])
                            ->withSum(
                                ['payments as confirmed_paid_minor' => static fn ($q) => $q->where('status', Payment::STATUS_CONFIRMED)],
                                'amount_minor',
                            )
                            ->find($serviceRecordId);

                        if ($record instanceof ServiceRecord) {
                            $billedMinor = max(0, (int) ($record->billed_amount_minor ?? 0));
                            $confirmedMinor = max(0, (int) ($record->getAttribute('confirmed_paid_minor') ?? 0));
                            $enteredMinor = PaymentPresenter::parseAmountMinor((string) $amount);

                            if ($billedMinor > 0 && ($confirmedMinor + $enteredMinor) > $billedMinor) {
                                $validator->errors()->add(
                                    'amount',
                                    'Payment amount exceeds the remaining balance. Confirm overpayment to proceed.',
                                );
                            }
                        }
                    }
                }
            },
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'client_id.required' => 'Select a record to attach this payment to.',
            'client_id.exists' => 'Select a valid record from this organization.',
            'service_record_id.exists' => 'The selected service record does not belong to this client.',
            'amount.required' => 'Enter a payment amount.',
            'amount.gt' => 'Enter an amount greater than zero.',
            'payer_name.required_if' => 'Enter the third-party payer name.',
            'paid_at.required_if' => 'Enter the date and time this payment was received.',
        ];
    }

    /**
     * @return array{client_id: string, service_record_id: ?string, amount_minor: int, currency: string, method: string, status: string, payer_type: string, payer_name: ?string, provider_reference: ?string, paid_at: ?CarbonImmutable, metadata: ?array{notes: string}}
     */
    public function paymentAttributes(Organization $organization): array
    {
        $serviceRecordId = $this->validated('service_record_id');
        $payerType = (string) $this->validated('payer_type');
        $payerName = $this->validated('payer_name');
        $providerReference = $this->validated('provider_reference');
        $status = (string) $this->validated('status');
        $paidAt = $this->validated('paid_at');
        $amount = $this->validated('amount');
        $notes = $this->validated('notes');
        $cleanNotes = is_string($notes) && trim($notes) !== '' ? trim($notes) : null;

        return [
            'client_id' => (string) $this->validated('client_id'),
            'service_record_id' => is_string($serviceRecordId) && $serviceRecordId !== '' ? $serviceRecordId : null,
            'amount_minor' => PaymentPresenter::parseAmountMinor(is_numeric($amount) ? (string) $amount : 0),
            'currency' => $organization->default_currency ?? 'PHP',
            'method' => (string) $this->validated('method'),
            'status' => $status,
            'payer_type' => $payerType,
            'payer_name' => $payerType === Payment::PAYER_THIRD_PARTY && is_string($payerName) && trim($payerName) !== ''
                ? trim($payerName)
                : null,
            'provider_reference' => is_string($providerReference) && trim($providerReference) !== ''
                ? trim($providerReference)
                : null,
            'paid_at' => $status === Payment::STATUS_CONFIRMED && is_string($paidAt) && trim($paidAt) !== ''
                ? CarbonImmutable::parse(trim($paidAt), $organization->timezone)->utc()
                : null,
            'metadata' => $cleanNotes !== null ? ['notes' => $cleanNotes] : null,
        ];
    }
}
