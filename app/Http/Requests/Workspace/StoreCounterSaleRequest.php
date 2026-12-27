<?php

namespace App\Http\Requests\Workspace;

use App\Models\CounterSale;
use App\Models\CounterSaleItem;
use App\Models\CounterSalePayment;
use App\Services\DiscountCalculatorService;
use App\Support\WorkspaceOrganization;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreCounterSaleRequest extends FormRequest
{
    public function authorize(WorkspaceOrganization $workspace): bool
    {
        return $this->user()?->can('operate', [CounterSale::class, $workspace->requireModel()]) ?? false;
    }

    protected function prepareForValidation(): void
    {
        $normalized = [];

        foreach (['client_id', 'idempotency_key', 'osca_pwd_id', 'notes'] as $field) {
            if ($this->has($field) && is_string($this->input($field))) {
                $trimmed = trim($this->input($field));
                $normalized[$field] = $trimmed === '' ? null : $trimmed;
            }
        }

        if ($normalized !== []) {
            $this->merge($normalized);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'client_id' => ['nullable', 'string', 'ulid'],
            'idempotency_key' => ['nullable', 'string', 'max:100'],
            'discount_type' => ['nullable', Rule::in(DiscountCalculatorService::TYPES)],
            'discount_value' => ['nullable', 'numeric', 'min:0', 'max:9999999.99'],
            'osca_pwd_id' => ['nullable', 'string', 'max:64'],
            'notes' => ['nullable', 'string', 'max:500'],

            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.item_type' => ['required', Rule::in(CounterSaleItem::TYPES)],
            'items.*.product_id' => ['nullable', 'string', 'ulid'],
            'items.*.service_record_id' => ['nullable', 'string', 'ulid'],
            'items.*.description' => ['nullable', 'string', 'max:255'],
            'items.*.quantity' => ['nullable', 'integer', 'min:1', 'max:100000'],
            'items.*.unit_price_centavos' => ['nullable', 'integer', 'min:0', 'max:999999900'],
            'items.*.settlement_centavos' => ['nullable', 'integer', 'min:1', 'max:999999900'],

            'payments' => ['required', 'array', 'min:1', 'max:10'],
            'payments.*.method' => ['required', Rule::in(CounterSalePayment::METHODS)],
            'payments.*.amount_centavos' => ['required', 'integer', 'min:0', 'max:999999900'],
            'payments.*.tendered_centavos' => ['nullable', 'integer', 'min:0', 'max:999999900'],
            'payments.*.reference_no' => ['nullable', 'string', 'max:120'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'items.required' => 'Add at least one item to complete checkout.',
            'items.min' => 'Add at least one item to complete checkout.',
            'payments.required' => 'Add at least one payment method.',
            'payments.min' => 'Add at least one payment method.',
        ];
    }
}
