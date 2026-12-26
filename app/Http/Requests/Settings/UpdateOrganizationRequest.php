<?php

namespace App\Http\Requests\Settings;

use App\Models\Organization;
use App\Services\LogoUploadService;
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
            'contact_email' => ['nullable', 'email', 'max:160'],
            'address' => ['nullable', 'string', 'max:255'],
            'timezone' => ['required', 'string', 'max:64', Rule::in(DateTimeZone::listIdentifiers())],
            'accepts_third_party_payers' => ['nullable', 'boolean'],
            'is_vat_registered' => ['nullable', 'boolean'],
            'display_settings' => ['nullable', 'array'],
            'display_settings.show_slogan_on_intake' => ['nullable', 'boolean'],
            'display_settings.show_slogan_on_qr' => ['nullable', 'boolean'],
            'display_settings.show_slogan_on_prints' => ['nullable', 'boolean'],
            'display_settings.show_slogan_in_sidebar' => ['nullable', 'boolean'],
            'logo' => app(LogoUploadService::class)->validationRules(
                Organization::MAX_LOGO_KB,
                Organization::MAX_SVG_LOGO_KB,
            ),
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
            'logo.max' => 'Logo must not be larger than 2 MB.',
        ];
    }
}
