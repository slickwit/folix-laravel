<?php

namespace App\Http\Requests\Workspace;

use App\Models\Payment;
use App\Services\PaymentVoidGuardService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class VoidPaymentRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $payment = $this->route('payment');

        return $user !== null
            && $payment instanceof Payment
            && $user->can('void', $payment);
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
            'reason.required' => 'Provide a reason for voiding this payment.',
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

                if ($payment instanceof Payment && $payment->status === Payment::STATUS_VOIDED) {
                    $validator->errors()->add('payment', 'This payment is already voided.');
                }

                if ($payment instanceof Payment) {
                    $linkedMessage = app(PaymentVoidGuardService::class)->linkedCounterSaleMessage($payment);
                    if ($linkedMessage !== null) {
                        $validator->errors()->add('payment', $linkedMessage);
                    }
                }
            },
        ];
    }

    public function reason(): string
    {
        return trim((string) $this->validated('reason'));
    }
}
