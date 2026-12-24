<?php

namespace App\Http\Requests\Workspace;

use App\Models\Appointment;
use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class UpsertAppointmentRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();
        $organization = app(WorkspaceOrganization::class)->model();

        return $user !== null
            && $organization !== null
            && $user->can('viewAny', [Appointment::class, $organization]);
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $organization = app(WorkspaceOrganization::class)->model();

        return [
            'client_id' => [
                'nullable',
                'string',
                'ulid',
                $organization !== null
                    ? Rule::exists('clients', 'id')->where('organization_id', $organization->id)
                    : 'prohibited',
            ],
            'service_catalog_item_id' => [
                'nullable',
                'string',
                'ulid',
                $organization !== null
                    ? Rule::exists('service_catalog_items', 'id')->where('organization_id', $organization->id)
                    : 'prohibited',
            ],
            'assigned_user_id' => [
                'nullable',
                'integer',
                $organization !== null
                    ? Rule::exists('organization_user', 'user_id')->where('organization_id', $organization->id)
                    : 'prohibited',
            ],
            'client_name' => ['required_without:client_id', 'nullable', 'string', 'max:255'],
            'client_phone' => ['nullable', 'string', 'max:40'],
            'title' => ['required_without:service_catalog_item_id', 'nullable', 'string', 'max:255'],
            'scheduled_start_at' => ['required', 'date'],
            'scheduled_end_at' => ['nullable', 'date'],
            'booking_type' => ['required', Rule::in(Appointment::BOOKING_TYPES)],
            'notes' => ['nullable', 'string', 'max:2000'],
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

                $timezone = $organization->timezone ?: 'Asia/Manila';
                $rawStart = $this->input('scheduled_start_at');
                $rawEnd = $this->input('scheduled_end_at');

                if (is_string($rawStart) && $rawStart !== '' && is_string($rawEnd) && $rawEnd !== '') {
                    try {
                        $start = CarbonImmutable::parse($rawStart, $timezone);
                        $end = CarbonImmutable::parse($rawEnd, $timezone);
                        if ($end->lt($start)) {
                            $validator->errors()->add('scheduled_end_at', 'End time must be after the start time.');
                        }
                    } catch (\Throwable) {
                        // Date rule handles invalid formats.
                    }
                }
            },
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function appointmentAttributes(Organization $organization): array
    {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $clientId = $this->validated('client_id');
        $catalogItemId = $this->validated('service_catalog_item_id');

        $client = is_string($clientId) && $clientId !== ''
            ? Client::query()->find($clientId)
            : null;

        $catalogItem = is_string($catalogItemId) && $catalogItemId !== ''
            ? ServiceCatalogItem::query()->find($catalogItemId)
            : null;

        $rawName = $this->validated('client_name');
        $clientName = is_string($rawName) && trim($rawName) !== ''
            ? trim($rawName)
            : ($client !== null ? $client->display_name : 'Walk-In Guest');

        $rawPhone = $this->validated('client_phone');
        $clientPhone = is_string($rawPhone) && trim($rawPhone) !== ''
            ? trim($rawPhone)
            : $client?->phone;

        $rawTitle = $this->validated('title');
        $title = is_string($rawTitle) && trim($rawTitle) !== ''
            ? trim($rawTitle)
            : ($catalogItem !== null ? $catalogItem->name : 'Appointment');

        $startUtc = CarbonImmutable::parse((string) $this->validated('scheduled_start_at'), $timezone)->utc();
        $rawEnd = $this->validated('scheduled_end_at');

        if (is_string($rawEnd) && trim($rawEnd) !== '') {
            $endUtc = CarbonImmutable::parse($rawEnd, $timezone)->utc();
        } else {
            $durationMinutes = $catalogItem !== null
                ? ($catalogItem->default_duration_minutes ?? 30)
                : 30;
            $endUtc = $startUtc->addMinutes($durationMinutes);
        }

        $notes = $this->validated('notes');
        $assignedUserId = $this->validated('assigned_user_id');

        return [
            'client_id' => $client?->id,
            'service_catalog_item_id' => $catalogItem?->id,
            'assigned_user_id' => is_numeric($assignedUserId) ? (int) $assignedUserId : null,
            'client_name' => $clientName,
            'client_phone' => $clientPhone,
            'title' => $title,
            'scheduled_start_at' => $startUtc,
            'scheduled_end_at' => $endUtc,
            'booking_type' => (string) $this->validated('booking_type'),
            'notes' => is_string($notes) && trim($notes) !== '' ? trim($notes) : null,
        ];
    }
}
