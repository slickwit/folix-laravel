<?php

namespace App\Http\Requests\Workspace;

use App\Models\Payment;
use App\Services\PaymentReceiptService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SendPaymentReceiptRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $payment = $this->route('payment');

        return $user !== null
            && $payment instanceof Payment
            && $user->can('printSummary', $payment);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'channel' => [
                'required',
                'string',
                Rule::in([
                    PaymentReceiptService::CHANNEL_EMAIL,
                    PaymentReceiptService::CHANNEL_SMS,
                    PaymentReceiptService::CHANNEL_COPY,
                ]),
            ],
            'recipient_email' => [
                'nullable',
                'string',
                'email',
                'max:255',
                'required_if:channel,'.PaymentReceiptService::CHANNEL_EMAIL,
            ],
            'subject' => ['required', 'string', 'max:255'],
            'message' => ['required', 'string', 'max:4000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'recipient_email.required_if' => 'Enter a valid recipient email address to send via email.',
            'recipient_email.email' => 'Enter a valid email address.',
        ];
    }
}
