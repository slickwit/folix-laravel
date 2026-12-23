<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Http\Requests\Workspace\StoreClientAttachmentRequest;
use App\Models\Client;
use App\Support\AuditLog;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Inertia;
use LogicException;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class ClientAttachmentController extends Controller
{
    public function store(StoreClientAttachmentRequest $request, Client $client): RedirectResponse
    {
        $disk = (string) config('folix.media_disk', config('folix.signatures_disk', 'local'));

        if ($disk === 'public') {
            throw new LogicException('Private tenant attachments cannot be stored on the public disk.');
        }

        $file = $request->file('file');

        if (! $file instanceof UploadedFile) {
            abort(422, 'A valid file is required.');
        }

        $originalFilename = $file->getClientOriginalName();
        $mimeType = $file->getClientMimeType();
        $fileSize = $file->getSize();

        $rawLabel = $request->validated('label');
        $displayName = is_string($rawLabel) && trim($rawLabel) !== ''
            ? trim($rawLabel)
            : pathinfo($originalFilename, PATHINFO_FILENAME);

        $extension = strtolower($file->extension() ?: $file->getClientOriginalExtension());
        $storedFileName = strtolower((string) Str::ulid()).($extension !== '' ? '.'.$extension : '');

        $client
            ->addMedia($file)
            ->usingName($displayName !== '' ? $displayName : 'Attachment')
            ->usingFileName($storedFileName)
            ->withCustomProperties([
                'organization_id' => $client->organization_id,
                'original_filename' => $originalFilename,
                'uploaded_by_name' => $request->user()?->name,
            ])
            ->toMediaCollection(Client::MEDIA_COLLECTION_ATTACHMENTS, $disk);

        AuditLog::record(
            'clients',
            'attachment_uploaded',
            "Uploaded attachment {$originalFilename} for {$client->display_name}.",
            $client,
            [
                'filename' => $originalFilename,
                'mime_type' => $mimeType,
                'size' => $fileSize,
            ],
        );

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'Attachment uploaded.',
        ]);

        return to_route('workspace.clients.show', $client);
    }

    public function show(Request $request, Client $client, Media $media): Response
    {
        Gate::authorize('viewAttachments', $client);

        $this->assertAttachmentBelongsToClient($client, $media);

        $relativePath = $media->getPathRelativeToRoot();

        if ($relativePath === '' || ! Storage::disk($media->disk)->exists($relativePath)) {
            abort(404);
        }

        $contents = Storage::disk($media->disk)->get($relativePath);

        if (! is_string($contents) || $contents === '') {
            abort(404);
        }

        $originalName = $media->getCustomProperty('original_filename');
        $downloadName = is_string($originalName) && trim($originalName) !== ''
            ? basename(str_replace(['\\', '/', '"', "\r", "\n"], '_', $originalName))
            : $media->file_name;

        $disposition = $request->boolean('download') ? 'attachment' : 'inline';

        return response($contents, 200, [
            'Content-Type' => $media->mime_type ?: 'application/octet-stream',
            'Cache-Control' => 'private, no-store, max-age=0',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Disposition' => "{$disposition}; filename=\"{$downloadName}\"",
        ]);
    }

    public function destroy(Client $client, Media $media): RedirectResponse
    {
        Gate::authorize('deleteAttachment', $client);

        $this->assertAttachmentBelongsToClient($client, $media);

        $originalName = $media->getCustomProperty('original_filename');
        $filename = is_string($originalName) && trim($originalName) !== '' ? $originalName : $media->file_name;
        $mimeType = $media->mime_type;

        $media->delete();

        AuditLog::record(
            'clients',
            'attachment_deleted',
            "Deleted attachment {$filename} for {$client->display_name}.",
            $client,
            [
                'filename' => $filename,
                'mime_type' => $mimeType,
            ],
        );

        Inertia::flash('toast', [
            'type' => 'info',
            'message' => 'Attachment removed.',
        ]);

        return to_route('workspace.clients.show', $client);
    }

    private function assertAttachmentBelongsToClient(Client $client, Media $media): void
    {
        if ($media->model_type !== $client->getMorphClass()
            || (string) $media->model_id !== (string) $client->getKey()
            || $media->collection_name !== Client::MEDIA_COLLECTION_ATTACHMENTS
            || $media->disk === 'public') {
            abort(404);
        }
    }
}
