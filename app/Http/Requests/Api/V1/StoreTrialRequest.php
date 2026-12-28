<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Foundation\Http\FormRequest;

class StoreTrialRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $source = $this->input('source');
        $plan = $this->input('plan');

        $this->merge([
            'name' => is_string($this->input('name')) ? trim($this->input('name')) : $this->input('name'),
            'email' => is_string($this->input('email')) ? strtolower(trim($this->input('email'))) : $this->input('email'),
            'business_name' => is_string($this->input('business_name')) ? trim($this->input('business_name')) : $this->input('business_name'),
            'turnstile_token' => is_string($this->input('turnstile_token')) ? trim($this->input('turnstile_token')) : $this->input('turnstile_token'),
            'source' => is_string($source) && trim($source) !== '' ? trim($source) : null,
            'plan' => is_string($plan) && trim($plan) !== '' ? trim($plan) : null,
        ]);
    }

    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        $emailRule = app()->environment('testing') ? 'email:rfc' : 'email:rfc,dns';

        return [
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'email' => ['required', 'string', 'max:255', $emailRule],
            'business_name' => ['required', 'string', 'min:2', 'max:150'],
            'turnstile_token' => ['required', 'string', 'max:2048'],
            'source' => ['nullable', 'string', 'max:100'],
            'plan' => ['nullable', 'string', 'max:60'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'turnstile_token.required' => 'Please complete the human verification check before submitting.',
        ];
    }
}
