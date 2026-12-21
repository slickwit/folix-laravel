<?php

namespace App\Http\Requests\Workspace;

use App\Models\Organization;
use App\Models\Payment;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class ConfirmPaymentRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $payment = $this->route('payment');

        return $user !== null
            && $payment instanceof Payment
            && $user->can('confirm', $payment);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'paid_at' => ['nullable', 'date'],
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
                    $validator->errors()->add('payment', 'Only pending payments can be confirmed.');
                }
            },
        ];
    }

    public function receivedAt(Organization $organization): CarbonImmutable
    {
        $paidAt = $this->validated('paid_at');

        if (is_string($paidAt) && trim($paidAt) !== '') {
            return CarbonImmutable::parse(trim($paidAt), $organization->timezone)->utc();
        }

        return CarbonImmutable::now();
    }
}
