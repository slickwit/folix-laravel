<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\UpsertServiceRecordRequest;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;

class ClientServiceRecordController extends Controller
{
    public function store(
        UpsertServiceRecordRequest $request,
        WorkspaceOrganization $workspace,
        Client $client,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $labels = WorkspaceOrganization::labelsFor($organization);
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $appointmentId = $request->validated('appointment_id');

        $record = DB::transaction(function () use ($client, $request, $organization, $actor, $appointmentId): ServiceRecord {
            $record = $client->serviceRecords()->create([
                ...$request->serviceRecordAttributes($organization),
                'recorded_by' => $actor->id,
            ]);

            if (is_string($appointmentId) && $appointmentId !== '') {
                $appointment = Appointment::query()->find($appointmentId);

                if ($appointment !== null && $appointment->service_record_id === null) {
                    $previousStatus = $appointment->status;
                    $appointment->forceFill([
                        'service_record_id' => $record->id,
                        'status' => Appointment::STATUS_COMPLETED,
                    ])->save();

                    AuditLog::record(
                        'services',
                        'appointment_status_changed',
                        "Marked appointment {$appointment->title} as completed.",
                        $appointment,
                        [
                            'from_status' => $previousStatus,
                            'to_status' => Appointment::STATUS_COMPLETED,
                            'service_record_id' => $record->id,
                        ],
                        causer: $actor,
                    );
                }
            }

            return $record;
        });

        AuditLog::record(
            'services',
            'created',
            "Logged service record: {$record->title}.",
            $record,
            array_filter([
                'client_id' => $client->id,
                'billed_amount_minor' => $record->billed_amount_minor,
                'assigned_user_id' => $record->assigned_user_id,
            ], static fn (mixed $value): bool => $value !== null),
            causer: $actor,
        );

        if ($record->next_follow_up_at !== null) {
            $suggestedDate = $record->next_follow_up_at->format('Y-m-d');
            $formattedDate = $record->next_follow_up_at->format('M j, Y');
            $bookingQuery = array_filter([
                'book' => 1,
                'client_id' => $client->id,
                'service_id' => $record->service_catalog_item_id,
                'assigned_user_id' => $record->assigned_user_id,
                'date' => $suggestedDate,
                'notes' => $record->title,
            ], static fn (mixed $value): bool => $value !== null && $value !== '');

            Inertia::flash('next_appointment_prompt', [
                'client_id' => $client->id,
                'client_name' => $client->display_name,
                'service_catalog_item_id' => $record->service_catalog_item_id,
                'service_name' => $record->title,
                'assigned_user_id' => $record->assigned_user_id !== null ? (string) $record->assigned_user_id : null,
                'suggested_date' => $suggestedDate,
            ]);

            Inertia::flash('toast', [
                'type' => 'success',
                'message' => "{$labels['serviceRecord']} saved. Follow-up set for {$formattedDate}.",
                'action' => [
                    'label' => 'Book Appointment',
                    'url' => route('workspace.appointments.index', $bookingQuery),
                    'method' => 'get',
                ],
            ]);
        } else {
            Inertia::flash('toast', [
                'type' => 'success',
                'message' => "{$labels['serviceRecord']} logged.",
            ]);
        }

        return to_route('workspace.clients.show', $client);
    }

    public function update(
        UpsertServiceRecordRequest $request,
        WorkspaceOrganization $workspace,
        Client $client,
        ServiceRecord $serviceRecord,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $labels = WorkspaceOrganization::labelsFor($organization);
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $previousBilledMinor = $serviceRecord->billed_amount_minor;
        $previousAssignedUserId = $serviceRecord->assigned_user_id;
        $serviceRecord->correct($request->serviceRecordAttributes($organization, $serviceRecord), $actor);

        AuditLog::record(
            'services',
            'revised',
            "Revised service record: {$serviceRecord->title}.",
            $serviceRecord,
            array_filter([
                'client_id' => $client->id,
                'previous_billed_amount_minor' => $previousBilledMinor !== $serviceRecord->billed_amount_minor ? $previousBilledMinor : null,
                'billed_amount_minor' => $previousBilledMinor !== $serviceRecord->billed_amount_minor ? $serviceRecord->billed_amount_minor : null,
                'previous_assigned_user_id' => $previousAssignedUserId !== $serviceRecord->assigned_user_id ? $previousAssignedUserId : null,
                'assigned_user_id' => $previousAssignedUserId !== $serviceRecord->assigned_user_id ? $serviceRecord->assigned_user_id : null,
            ], static fn (mixed $value): bool => $value !== null),
            causer: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$labels['serviceRecord']} revised.",
        ]);

        return to_route('workspace.clients.show', $client);
    }
}
