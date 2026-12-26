<?php

namespace App\Http\Requests\Api\V1;

use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;

class DesktopBootstrapRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'since' => ['nullable', 'date'],
        ];
    }

    public function parsedSince(): ?CarbonImmutable
    {
        $raw = $this->validated('since');

        if (! is_string($raw) || trim($raw) === '') {
            return null;
        }

        return CarbonImmutable::parse(trim($raw))->utc();
    }
}
