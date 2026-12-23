<?php

namespace App\Http\Requests\Workspace;

use App\Models\ServiceCatalogItem;
use App\Support\PaymentPresenter;
use App\Support\WorkspaceOrganization;
use Illuminate\Foundation\Http\FormRequest;

class UpsertServiceCatalogItemRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $organization = app(WorkspaceOrganization::class)->model();

        return $user !== null
            && $organization !== null
            && $user->can('manage', [ServiceCatalogItem::class, $organization]);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'category' => ['nullable', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:2000'],
            'default_price' => ['required', 'numeric', 'min:0', 'max:9999999.99'],
            'default_duration_minutes' => ['nullable', 'integer', 'min:1', 'max:1440'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function catalogItemAttributes(): array
    {
        $category = $this->filled('category') ? trim((string) $this->validated('category')) : null;
        $description = $this->filled('description') ? trim((string) $this->validated('description')) : null;
        $duration = $this->filled('default_duration_minutes') ? (int) $this->validated('default_duration_minutes') : null;

        return [
            'name' => trim((string) $this->validated('name')),
            'category' => $category !== '' ? $category : null,
            'description' => $description !== '' ? $description : null,
            'default_price_minor' => PaymentPresenter::parseAmountMinor((string) $this->validated('default_price')),
            'default_duration_minutes' => $duration,
        ];
    }
}
