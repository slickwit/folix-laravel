<?php

namespace App\Http\Requests\Workspace;

use App\Models\Client;
use Illuminate\Foundation\Http\FormRequest;

class StoreClientAttachmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $client = $this->route('client');

        return $user !== null
            && $client instanceof Client
            && $user->can('uploadAttachment', $client);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'file' => [
                'required',
                'file',
                'mimes:jpg,jpeg,png,webp,pdf',
                'mimetypes:'.implode(',', Client::ALLOWED_ATTACHMENT_MIMES),
                'max:'.Client::MAX_ATTACHMENT_KB,
            ],
            'label' => ['nullable', 'string', 'max:120'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'file.required' => 'Choose an image or PDF file to upload.',
            'file.mimes' => 'Only JPG, PNG, WebP images and PDF documents are allowed.',
            'file.mimetypes' => 'Only JPG, PNG, WebP images and PDF documents are allowed.',
            'file.max' => 'Attachments must be 10 MB or smaller.',
        ];
    }
}
