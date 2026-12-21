<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\RescheduleFollowUpRequest;
use App\Models\ServiceRecord;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;

class ServiceRecordFollowUpController extends Controller
{
    public function complete(ServiceRecord $serviceRecord): RedirectResponse
    {
        Gate::authorize('manageFollowUp', $serviceRecord);

        $serviceRecord->markFollowUpDone();

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Follow-up marked as done.',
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

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Follow-up rescheduled.',
        ]);

        return back();
    }
}
