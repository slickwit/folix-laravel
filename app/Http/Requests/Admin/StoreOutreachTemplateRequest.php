<?php

namespace App\Http\Requests\Admin;

use App\Models\OutreachTemplate;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreOutreachTemplateRequest extends FormRequest
{
    public function authorize(): bool
    {
        return (bool) $this->user()?->is_super_admin;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:120'],
            'category' => ['required', 'string', Rule::in(OutreachTemplate::CATEGORIES)],
            'subject' => ['required', 'string', 'max:200'],
            'body_text' => ['required', 'string', 'max:10000'],
            'cta_label' => ['nullable', 'string', 'max:80'],
            'is_default' => ['nullable', 'boolean'],
        ];
    }
}
