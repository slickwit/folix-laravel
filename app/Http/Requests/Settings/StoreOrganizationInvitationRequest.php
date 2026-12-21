<?php

namespace App\Http\Requests\Settings;

use App\Enums\OrganizationRole;
use App\Models\OrganizationInvitation;
use App\Support\WorkspaceOrganization;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class StoreOrganizationInvitationRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $organization = app(WorkspaceOrganization::class)->model();

        return $user !== null
            && $organization !== null
            && $user->can('manageTeam', $organization);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'email' => ['required', 'string', 'email', 'max:255'],
            'role' => ['required', 'string', Rule::in(OrganizationRole::values())],
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $organization = app(WorkspaceOrganization::class)->model();

                if ($organization === null) {
                    return;
                }

                $email = $this->normalizedEmail();

                if ($email === '') {
                    return;
                }

                if ($organization->users()->whereRaw('lower(email) = ?', [$email])->exists()) {
                    $validator->errors()->add('email', 'This email already belongs to a member of this organization.');

                    return;
                }

                if (OrganizationInvitation::query()->pending()->whereRaw('lower(email) = ?', [$email])->exists()) {
                    $validator->errors()->add('email', 'A pending invitation already exists for this email.');
                }
            },
        ];
    }

    public function normalizedEmail(): string
    {
        return strtolower(trim((string) $this->input('email')));
    }

    public function role(): string
    {
        return (string) $this->validated('role');
    }
}
