<?php

namespace App\Http\Requests\Workspace;

use App\Models\InventoryMovement;
use App\Models\Product;
use App\Support\PaymentPresenter;
use App\Support\WorkspaceOrganization;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class RecordStockMovementRequest extends FormRequest
{
    public function authorize(WorkspaceOrganization $workspace): bool
    {
        return $this->user()?->can('operate', [Product::class, $workspace->requireModel()]) ?? false;
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('notes') && is_string($this->input('notes'))) {
            $trimmed = trim($this->input('notes'));
            $this->merge(['notes' => $trimmed === '' ? null : $trimmed]);
        }

        if ($this->has('idempotency_key') && is_string($this->input('idempotency_key'))) {
            $trimmed = trim($this->input('idempotency_key'));
            $this->merge(['idempotency_key' => $trimmed === '' ? null : $trimmed]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'type' => [
                'required',
                Rule::in([
                    InventoryMovement::TYPE_STOCK_IN,
                    InventoryMovement::TYPE_ADJUSTMENT,
                    InventoryMovement::TYPE_DAMAGE_SHRINKAGE,
                    InventoryMovement::TYPE_RETURN_IN,
                ]),
            ],
            'quantity' => ['required', 'integer', 'min:1', 'max:1000000'],
            'direction' => ['nullable', Rule::in(['add', 'deduct'])],
            'unit_cost' => ['nullable', 'numeric', 'min:0', 'max:9999999.99'],
            'notes' => ['required_if:type,adjustment,damage_shrinkage', 'nullable', 'string', 'max:500'],
            'idempotency_key' => ['nullable', 'string', 'max:100'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'notes.required_if' => 'Please enter a short reason for adjustments or damage/shrinkage.',
        ];
    }

    public function movementType(): string
    {
        return (string) $this->validated('type');
    }

    public function quantityDelta(): int
    {
        $type = $this->movementType();
        $qty = (int) $this->validated('quantity');

        return match ($type) {
            InventoryMovement::TYPE_DAMAGE_SHRINKAGE => -$qty,
            InventoryMovement::TYPE_ADJUSTMENT => ($this->validated('direction') ?? 'add') === 'deduct' ? -$qty : $qty,
            default => $qty,
        };
    }

    /**
     * @return array{idempotency_key?: ?string, unit_cost_centavos?: ?int, notes?: ?string}
     */
    public function movementMeta(): array
    {
        $validated = $this->validated();
        $unitCost = $validated['unit_cost'] ?? null;

        return [
            'idempotency_key' => isset($validated['idempotency_key']) ? (string) $validated['idempotency_key'] : null,
            'unit_cost_centavos' => $unitCost !== null && $unitCost !== ''
                ? PaymentPresenter::parseAmountMinor((string) $unitCost)
                : null,
            'notes' => isset($validated['notes']) ? (string) $validated['notes'] : null,
        ];
    }
}
