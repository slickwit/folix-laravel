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
            ['client_id' => $client->id],
            causer: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$labels['serviceRecord']} logged.",
        ]);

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

        $serviceRecord->correct($request->serviceRecordAttributes($organization), $actor);

        AuditLog::record(
            'services',
            'revised',
            "Revised service record: {$serviceRecord->title}.",
            $serviceRecord,
            ['client_id' => $client->id],
            causer: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "{$labels['serviceRecord']} revised.",
        ]);

        return to_route('workspace.clients.show', $client);
    }
}
