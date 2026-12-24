<?php

namespace App\Http\Requests\Settings;

use App\Models\Organization;
use App\Support\WorkspaceOrganization;
use DateTimeZone;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateOrganizationRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $organization = app(WorkspaceOrganization::class)->model();

        return $user !== null
            && $organization !== null
            && $user->can('manageSettings', $organization);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:160'],
            'slogan' => ['nullable', 'string', 'max:160'],
            'timezone' => ['required', 'string', 'max:64', Rule::in(DateTimeZone::listIdentifiers())],
            'logo' => ['nullable', 'image', 'mimes:png,jpg,jpeg,webp', 'max:'.Organization::MAX_LOGO_KB],
            'remove_logo' => ['nullable', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'name.required' => 'Enter an organization name.',
            'timezone.in' => 'Select a valid IANA timezone.',
            'logo.mimes' => 'Logo must be a PNG, JPG, or WebP image (SVG is not allowed).',
            'logo.max' => 'Logo must not be larger than 2 MB.',
        ];
    }
}
