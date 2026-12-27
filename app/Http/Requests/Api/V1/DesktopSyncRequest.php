<?php

namespace App\Http\Requests\Api\V1;

use Illuminate\Foundation\Http\FormRequest;

class DesktopSyncRequest extends FormRequest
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
            'device_id' => ['required', 'uuid'],
            'operations' => ['required', 'array', 'min:1', 'max:200'],
            'operations.*.idempotency_key' => ['required', 'string', 'max:100'],
            'operations.*.entity_type' => ['required', 'string', 'in:client,appointment,service_record,payment,inventory_movement,counter_sale'],
            'operations.*.entity_id' => ['required', 'string', 'max:64'],
            'operations.*.action' => ['required', 'string', 'in:create,update,update_status,void'],
            'operations.*.payload' => ['required', 'array'],
            'operations.*.client_created_at' => ['nullable', 'date'],
        ];
    }

    /**
     * @return list<array{idempotency_key: string, entity_type: string, entity_id: string, action: string, payload: array<string, mixed>, client_created_at?: ?string}>
     */
    public function operations(): array
    {
        $raw = $this->validated('operations');
        $operations = [];

        if (! is_array($raw)) {
            return [];
        }

        foreach ($raw as $entry) {
            if (! is_array($entry)) {
                continue;
            }
            $payload = is_array($entry['payload'] ?? null) ? $entry['payload'] : [];
            $operations[] = [
                'idempotency_key' => (string) $entry['idempotency_key'],
                'entity_type' => (string) $entry['entity_type'],
                'entity_id' => (string) $entry['entity_id'],
                'action' => (string) $entry['action'],
                'payload' => $payload,
                'client_created_at' => isset($entry['client_created_at']) && is_string($entry['client_created_at'])
                    ? $entry['client_created_at']
                    : null,
            ];
        }

        return $operations;
    }
}
