<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\RescheduleFollowUpRequest;
use App\Models\ServiceRecord;
use App\Support\AuditLog;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;

class ServiceRecordFollowUpController extends Controller
{
    public function complete(ServiceRecord $serviceRecord): RedirectResponse
    {
        Gate::authorize('manageFollowUp', $serviceRecord);

        $previousCompletedAt = $serviceRecord->follow_up_completed_at?->toIso8601String();
        $nextFollowUpDate = $serviceRecord->next_follow_up_at?->format('Y-m-d');

        $serviceRecord->markFollowUpDone();

        AuditLog::record(
            'services',
            'follow_up_completed',
            "Marked follow-up done for {$serviceRecord->title}.",
            $serviceRecord,
            [
                'next_follow_up_at' => $nextFollowUpDate,
                'from_follow_up_completed_at' => $previousCompletedAt,
                'to_follow_up_completed_at' => $serviceRecord->follow_up_completed_at?->toIso8601String(),
            ],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Follow-up marked as done.',
            'action' => [
                'label' => 'Undo',
                'url' => route('workspace.service-records.follow-up.undo', $serviceRecord),
                'method' => 'post',
            ],
        ]);

        return back();
    }

    public function undo(ServiceRecord $serviceRecord): RedirectResponse
    {
        Gate::authorize('manageFollowUp', $serviceRecord);

        $serviceRecord->undoFollowUpDone();

        AuditLog::record(
            'services',
            'follow_up_reopened',
            "Reopened follow-up for {$serviceRecord->title}.",
            $serviceRecord,
        );

        Inertia::flash('toast', [
            'type' => 'info',
            'message' => 'Follow-up reopened.',
        ]);

        return back();
    }

    public function reschedule(RescheduleFollowUpRequest $request, ServiceRecord $serviceRecord): RedirectResponse
    {
        $note = $request->filled('follow_up_note')
            ? $request->string('follow_up_note')->trim()->toString()
            : null;

        $serviceRecord->rescheduleFollowUp(
            $request->string('next_follow_up_at')->toString(),
            $note !== '' ? $note : null,
        );

        AuditLog::record(
            'services',
            'follow_up_rescheduled',
            "Rescheduled follow-up for {$serviceRecord->title} to {$serviceRecord->next_follow_up_at?->format('Y-m-d')}.",
            $serviceRecord,
            ['next_follow_up_at' => $serviceRecord->next_follow_up_at?->format('Y-m-d')],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Follow-up rescheduled.',
        ]);

        return back();
    }
}
