<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\StoreServiceRecordAttachmentsRequest;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Services\ServiceRecordAttachmentService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Inertia\Inertia;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ServiceRecordAttachmentController extends Controller
{
    public function store(
        StoreServiceRecordAttachmentsRequest $request,
        ServiceRecord $serviceRecord,
        ServiceRecordAttachmentService $attachmentService,
    ): RedirectResponse {
        $actor = $request->user();
        abort_unless($actor instanceof User, 403);

        $rawFiles = $request->file('files', []);
        $files = is_array($rawFiles) ? array_values($rawFiles) : [$rawFiles];

        $caption = $request->validated('caption');
        $uploaded = $attachmentService->upload(
            $serviceRecord,
            $files,
            is_string($caption) ? $caption : null,
            $actor,
        );

        $count = count($uploaded);
        Inertia::flash('toast', [
            'type' => 'success',
            'message' => $count === 1 ? 'Attachment uploaded.' : "{$count} attachments uploaded.",
        ]);

        return back();
    }

    public function show(
        Request $request,
        ServiceRecord $serviceRecord,
        Media $media,
        ServiceRecordAttachmentService $attachmentService,
    ): StreamedResponse {
        Gate::authorize('viewAttachments', $serviceRecord);

        return $attachmentService->stream($request, $serviceRecord, $media);
    }

    public function destroy(
        Request $request,
        ServiceRecord $serviceRecord,
        Media $media,
        ServiceRecordAttachmentService $attachmentService,
    ): RedirectResponse {
        Gate::authorize('manageAttachments', $serviceRecord);
        $actor = $request->user();
        abort_unless($actor instanceof User, 403);

        $attachmentService->delete($serviceRecord, $media, $actor);

        Inertia::flash('toast', [
            'type' => 'info',
            'message' => 'Attachment removed.',
        ]);

        return back();
    }
}
