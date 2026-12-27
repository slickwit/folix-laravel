<?php

namespace App\Http\Requests\Workspace;

use App\Models\Product;
use App\Support\PaymentPresenter;
use App\Support\WorkspaceOrganization;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;

class UpsertProductRequest extends FormRequest
{
    public function authorize(WorkspaceOrganization $workspace): bool
    {
        return $this->user()?->can('manage', [Product::class, $workspace->requireModel()]) ?? false;
    }

    protected function prepareForValidation(): void
    {
        $normalized = [];

        foreach (['sku', 'barcode', 'category', 'notes'] as $field) {
            if ($this->has($field)) {
                $value = $this->input($field);
                if (is_string($value)) {
                    $trimmed = trim($value);
                    $normalized[$field] = $trimmed === '' ? null : $trimmed;
                } elseif ($value === null) {
                    $normalized[$field] = null;
                }
            }
        }

        if ($this->has('unit')) {
            $unit = $this->input('unit');
            if (is_string($unit)) {
                $trimmed = trim($unit);
                $normalized['unit'] = $trimmed === '' ? 'pcs' : $trimmed;
            } elseif ($unit === null) {
                $normalized['unit'] = 'pcs';
            }
        } elseif (! $this->isMethod('PATCH') && ! $this->isMethod('PUT')) {
            $normalized['unit'] = 'pcs';
        }

        foreach (['track_inventory', 'is_active', 'remove_image'] as $boolField) {
            if ($this->has($boolField) && is_string($this->input($boolField))) {
                $parsed = filter_var($this->input($boolField), FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
                if ($parsed !== null) {
                    $normalized[$boolField] = $parsed;
                }
            }
        }

        if ($normalized !== []) {
            $this->merge($normalized);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(WorkspaceOrganization $workspace): array
    {
        $organization = $workspace->requireModel();
        $product = $this->route('product');
        $ignoreId = $product instanceof Product ? $product->id : null;
        $isUpdate = $this->isMethod('PATCH') || $this->isMethod('PUT');

        return [
            'name' => [$isUpdate ? 'sometimes' : 'required', 'string', 'max:255'],
            'sku' => [
                'nullable',
                'string',
                'max:64',
                Rule::unique('products', 'sku')
                    ->where('organization_id', $organization->id)
                    ->whereNull('deleted_at')
                    ->ignore($ignoreId),
            ],
            'barcode' => [
                'nullable',
                'string',
                'max:64',
                Rule::unique('products', 'barcode')
                    ->where('organization_id', $organization->id)
                    ->whereNull('deleted_at')
                    ->ignore($ignoreId),
            ],
            'category' => ['nullable', 'string', 'max:80'],
            'unit' => ['nullable', 'string', 'max:16'],
            'cost_price' => ['nullable', 'numeric', 'min:0', 'max:9999999.99'],
            'selling_price' => [$isUpdate ? 'sometimes' : 'required', 'numeric', 'min:0', 'max:9999999.99'],
            'track_inventory' => ['sometimes', 'boolean'],
            'low_stock_threshold' => ['nullable', 'integer', 'min:0', 'max:1000000'],
            'opening_stock' => ['nullable', 'integer', 'min:0', 'max:1000000'],
            'is_active' => ['sometimes', 'boolean'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'image' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp', 'mimetypes:image/jpeg,image/png,image/webp', 'max:'.Product::MAX_IMAGE_KB],
            'remove_image' => ['sometimes', 'boolean'],
        ];
    }

    public function imageFile(): ?UploadedFile
    {
        $file = $this->file('image');

        return $file instanceof UploadedFile ? $file : null;
    }

    public function shouldRemoveImage(): bool
    {
        return (bool) $this->boolean('remove_image');
    }

    /**
     * @return array<string, mixed>
     */
    public function productAttributes(): array
    {
        $validated = $this->validated();
        $isUpdate = $this->isMethod('PATCH') || $this->isMethod('PUT');
        $attributes = [];

        foreach (['name', 'sku', 'barcode', 'category', 'notes'] as $field) {
            if (array_key_exists($field, $validated)) {
                $attributes[$field] = $validated[$field];
            }
        }

        if (array_key_exists('unit', $validated)) {
            $attributes['unit'] = is_string($validated['unit']) && $validated['unit'] !== '' ? $validated['unit'] : 'pcs';
        } elseif (! $isUpdate) {
            $attributes['unit'] = 'pcs';
        }

        if (array_key_exists('cost_price', $validated)) {
            $attributes['cost_price_centavos'] = $validated['cost_price'] !== null && $validated['cost_price'] !== ''
                ? PaymentPresenter::parseAmountMinor((string) $validated['cost_price'])
                : 0;
        } elseif (! $isUpdate) {
            $attributes['cost_price_centavos'] = 0;
        }

        if (array_key_exists('selling_price', $validated)) {
            $attributes['selling_price_centavos'] = PaymentPresenter::parseAmountMinor((string) $validated['selling_price']);
        }

        if (array_key_exists('track_inventory', $validated)) {
            $attributes['track_inventory'] = (bool) $validated['track_inventory'];
        } elseif (! $isUpdate) {
            $attributes['track_inventory'] = true;
        }

        if (array_key_exists('low_stock_threshold', $validated)) {
            $attributes['low_stock_threshold'] = $validated['low_stock_threshold'] !== null
                ? (int) $validated['low_stock_threshold']
                : 5;
        } elseif (! $isUpdate) {
            $attributes['low_stock_threshold'] = 5;
        }

        if (array_key_exists('is_active', $validated)) {
            $attributes['is_active'] = (bool) $validated['is_active'];
        } elseif (! $isUpdate) {
            $attributes['is_active'] = true;
        }

        if (! $isUpdate) {
            $attributes['opening_stock'] = (int) ($validated['opening_stock'] ?? 0);
        }

        return $attributes;
    }
}
