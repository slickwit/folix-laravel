<?php

namespace App\Http\Requests\Workspace;

use App\Models\ServiceRecord;
use Illuminate\Foundation\Http\FormRequest;

class StoreServiceRecordAttachmentsRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $record = $this->route('serviceRecord');

        return $user !== null
            && $record instanceof ServiceRecord
            && $user->can('manageAttachments', $record);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'files' => ['required', 'array', 'min:1', 'max:'.ServiceRecord::MAX_ATTACHMENTS],
            'files.*' => [
                'required',
                'file',
                'mimes:jpg,jpeg,png,webp,pdf',
                'mimetypes:'.implode(',', ServiceRecord::ALLOWED_ATTACHMENT_MIMES),
                'max:'.ServiceRecord::MAX_ATTACHMENT_KB,
            ],
            'caption' => ['nullable', 'string', 'max:120'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'files.required' => 'Select at least one photo or PDF to upload.',
            'files.max' => 'You can upload up to '.ServiceRecord::MAX_ATTACHMENTS.' files at a time.',
            'files.*.mimes' => 'Only JPG, PNG, WebP, and PDF files are allowed.',
            'files.*.mimetypes' => 'Only JPG, PNG, WebP, and PDF files are allowed.',
            'files.*.max' => 'Each file must not exceed 10 MB.',
        ];
    }
}
