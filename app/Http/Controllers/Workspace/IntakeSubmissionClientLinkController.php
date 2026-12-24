<?php

namespace App\Http\Controllers\Workspace;

use App\Enums\WorkspacePermission;
use App\Http\Controllers\Controller;
use App\Models\Appointment;
use App\Models\Client;
use App\Models\IntakeSubmission;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

class IntakeSubmissionClientLinkController extends Controller
{
    public function update(
        Request $request,
        WorkspaceOrganization $workspace,
        IntakeSubmission $intakeSubmission,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $labels = WorkspaceOrganization::labelsFor($organization);
        $actor = $request->user();

        if (! $actor instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'client_id' => [
                'required',
                'string',
                'ulid',
                Rule::exists('clients', 'id')->where('organization_id', $organization->id),
            ],
            'add_to_queue' => ['nullable', 'boolean'],
            'appointment_id' => [
                'nullable',
                'string',
                'ulid',
                Rule::exists('appointments', 'id')
                    ->where('organization_id', $organization->id)
                    ->whereNull('client_id'),
            ],
        ], [
            'client_id.required' => "Select an active {$labels['client']} to link this response.",
        ]);

        $clientId = is_string($validated['client_id']) ? $validated['client_id'] : '';
        $client = Client::query()->whereKey($clientId)->firstOrFail();

        if ($client->isArchived()) {
            throw ValidationException::withMessages([
                'client_id' => "Restore this {$labels['client']} before linking an intake response.",
            ]);
        }

        $canManageAppointments = $actor->hasWorkspacePermission(WorkspacePermission::AppointmentsManage, $organization);
        $appointmentId = is_string($validated['appointment_id'] ?? null) && $validated['appointment_id'] !== ''
            ? $validated['appointment_id']
            : null;
        $addToQueue = (bool) ($validated['add_to_queue'] ?? false) && $canManageAppointments;
        $timezone = $organization->timezone ?: 'Asia/Manila';

        DB::transaction(function () use ($intakeSubmission, $client, $actor, $addToQueue, $appointmentId, $canManageAppointments, $timezone): void {
            $intakeSubmission->linkClient($client, $actor);

            if ($appointmentId !== null && $canManageAppointments) {
                $appointment = Appointment::query()
                    ->whereNull('client_id')
                    ->findOrFail($appointmentId);

                $appointment->forceFill([
                    'client_id' => $client->id,
                    'client_name' => $client->display_name,
                    'client_phone' => $client->phone,
                ])->save();

                AuditLog::record(
                    'services',
                    'appointment_client_linked',
                    "Linked appointment {$appointment->title} to {$client->display_name}.",
                    $appointment,
                    [
                        'client_id' => $client->id,
                        'intake_submission_id' => $intakeSubmission->id,
                    ],
                    causer: $actor,
                );
            } elseif ($addToQueue) {
                $nowUtc = CarbonImmutable::now($timezone)->utc();
                $appointment = Appointment::query()->create([
                    'client_id' => $client->id,
                    'client_name' => $client->display_name,
                    'client_phone' => $client->phone,
                    'title' => 'Walk-In Check-In',
                    'scheduled_start_at' => $nowUtc,
                    'scheduled_end_at' => $nowUtc->addMinutes(30),
                    'booking_type' => Appointment::BOOKING_WALK_IN,
                    'status' => Appointment::STATUS_CHECKED_IN,
                ]);

                AuditLog::record(
                    'services',
                    'appointment_created',
                    "Added walk-in {$client->display_name} to today's queue.",
                    $appointment,
                    [
                        'booking_type' => Appointment::BOOKING_WALK_IN,
                        'status' => Appointment::STATUS_CHECKED_IN,
                        'intake_submission_id' => $intakeSubmission->id,
                    ],
                    causer: $actor,
                );
            }
        });

        AuditLog::record(
            'intake',
            'linked',
            "Linked intake submission to {$client->display_name}.",
            $intakeSubmission,
            [
                'client_id' => $client->id,
                'client_name' => $client->display_name,
            ],
            causer: $actor,
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => "Linked response to {$client->display_name}.",
        ]);

        return back();
    }
}
