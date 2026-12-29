<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

class ParseOutreachRecipientsRequest extends FormRequest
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
            'raw_text' => ['nullable', 'string', 'max:200000'],
            'csv_file' => ['nullable', 'file', 'mimes:csv,txt', 'max:2048'],
            'email_column' => ['nullable', 'integer', 'min:0', 'max:50'],
            'business_name_column' => ['nullable', 'integer', 'min:0', 'max:50'],
            'city_column' => ['nullable', 'integer', 'min:0', 'max:50'],
            'has_header' => ['nullable', 'boolean'],
            'skip_previously_contacted' => ['nullable', 'boolean'],
        ];
    }
}
