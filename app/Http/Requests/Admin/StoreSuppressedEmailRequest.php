<?php

namespace App\Http\Requests\Admin;

use App\Models\SuppressedEmail;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreSuppressedEmailRequest extends FormRequest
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
            'email' => ['required', 'email', 'max:190'],
            'reason' => ['nullable', 'string', Rule::in(SuppressedEmail::REASONS)],
            'notes' => ['nullable', 'string', 'max:500'],
        ];
    }
}
