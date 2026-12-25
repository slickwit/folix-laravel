<?php

namespace App\Services;

use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use LogicException;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class ServiceRecordAttachmentService
{
    public function resolveDisk(): string
    {
        $disk = (string) config('folix.media_disk', config('folix.signatures_disk', 'local'));

        if ($disk === 'public') {
            throw new LogicException('Private visit attachments cannot be stored on the public disk.');
        }

        return $disk;
    }

    /**
     * @param  list<UploadedFile>  $files
     * @return list<Media>
     */
    public function upload(ServiceRecord $record, array $files, ?string $caption, User $actor): array
    {
        $disk = $this->resolveDisk();
        $existingCount = $record->getMedia(ServiceRecord::MEDIA_COLLECTION_ATTACHMENTS)->count();
        $incomingCount = count($files);

        if ($existingCount + $incomingCount > ServiceRecord::MAX_ATTACHMENTS) {
            $remaining = max(0, ServiceRecord::MAX_ATTACHMENTS - $existingCount);
            throw ValidationException::withMessages([
                'files' => $remaining === 0
                    ? 'Maximum of '.ServiceRecord::MAX_ATTACHMENTS.' attachments per record reached.'
                    : "You can upload up to {$remaining} more ".($remaining === 1 ? 'file' : 'files').' (max '.ServiceRecord::MAX_ATTACHMENTS.' per record).',
            ]);
        }

        $trimmedCaption = is_string($caption) && trim($caption) !== ''
            ? mb_substr(trim($caption), 0, 120)
            : null;

        $uploaded = [];

        foreach ($files as $file) {
            $originalFilename = $file->getClientOriginalName();
            $mimeType = (string) $file->getMimeType();
            $fileSize = (int) $file->getSize();
            $extension = strtolower($file->extension() ?: $file->getClientOriginalExtension());
            $storedFileName = strtolower((string) Str::ulid()).($extension !== '' ? '.'.$extension : '');
            $displayName = $trimmedCaption ?? (pathinfo($originalFilename, PATHINFO_FILENAME) ?: 'Visit Attachment');

            $media = $record
                ->addMedia($file)
                ->usingName($displayName)
                ->usingFileName($storedFileName)
                ->withCustomProperties(array_filter([
                    'organization_id' => $record->organization_id,
                    'original_filename' => $originalFilename,
                    'caption' => $trimmedCaption,
                    'uploaded_by_name' => $actor->name,
                ], static fn (mixed $v): bool => $v !== null))
                ->toMediaCollection(ServiceRecord::MEDIA_COLLECTION_ATTACHMENTS, $disk);

            $uploaded[] = $media;

            AuditLog::record(
                'service_records',
                'attachment_uploaded',
                "Uploaded visit attachment {$originalFilename} on {$record->title}.",
                $record,
                [
                    'media_id' => $media->id,
                    'filename' => $originalFilename,
                    'mime_type' => $mimeType,
                    'size' => $fileSize,
                ],
                causer: $actor,
            );
        }

        return $uploaded;
    }

    public function delete(ServiceRecord $record, Media $media, User $actor): void
    {
        $this->assertBelongsToRecord($record, $media);

        $originalName = $media->getCustomProperty('original_filename');
        $filename = is_string($originalName) && trim($originalName) !== '' ? $originalName : $media->file_name;
        $mimeType = $media->mime_type;

        $media->delete();

        AuditLog::record(
            'service_records',
            'attachment_deleted',
            "Deleted visit attachment {$filename} from {$record->title}.",
            $record,
            [
                'filename' => $filename,
                'mime_type' => $mimeType,
            ],
            causer: $actor,
        );
    }

    public function stream(Request $request, ServiceRecord $record, Media $media): StreamedResponse
    {
        $this->assertBelongsToRecord($record, $media);

        $isImage = str_starts_with((string) $media->mime_type, 'image/');
        $wantsThumb = $request->query('variant') === 'thumb' && $isImage;

        $conversion = $wantsThumb ? ServiceRecord::MEDIA_CONVERSION_THUMB : '';
        $diskName = $wantsThumb && $media->hasGeneratedConversion($conversion)
            ? ($media->conversions_disk ?: $media->disk)
            : $media->disk;
        $relativePath = $wantsThumb && $media->hasGeneratedConversion($conversion)
            ? $media->getPathRelativeToRoot($conversion)
            : $media->getPathRelativeToRoot();

        $disk = Storage::disk($diskName);

        if ($relativePath === '' || ! $disk->exists($relativePath)) {
            if ($wantsThumb) {
                $disk = Storage::disk($media->disk);
                $relativePath = $media->getPathRelativeToRoot();
            }

            if ($relativePath === '' || ! $disk->exists($relativePath)) {
                abort(404);
            }
        }

        $originalName = $media->getCustomProperty('original_filename');
        $downloadName = is_string($originalName) && trim($originalName) !== ''
            ? basename(str_replace(['\\', '/', '"', "\r", "\n"], '_', $originalName))
            : $media->file_name;

        $disposition = $request->boolean('download') ? 'attachment' : 'inline';
        $contentType = $wantsThumb && $media->hasGeneratedConversion($conversion)
            ? 'image/jpeg'
            : ($media->mime_type ?: 'application/octet-stream');

        return $disk->response($relativePath, $downloadName, [
            'Content-Type' => $contentType,
            'Cache-Control' => 'private, max-age=3600',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Disposition' => "{$disposition}; filename=\"{$downloadName}\"",
        ]);
    }

    public function assertBelongsToRecord(ServiceRecord $record, Media $media): void
    {
        $belongs = $media->model_type === $record->getMorphClass()
            && (string) $media->model_id === (string) $record->getKey()
            && $media->collection_name === ServiceRecord::MEDIA_COLLECTION_ATTACHMENTS
            && (string) $media->getCustomProperty('organization_id') === (string) $record->organization_id;

        if (! $belongs) {
            abort(404);
        }
    }

    /**
     * @return list<array{id: int, name: string, fileName: string, caption: ?string, mimeType: string, size: int, isImage: bool, uploadedByName: ?string, createdAt: ?string, viewUrl: string, thumbUrl: string, downloadUrl: string}>
     */
    public static function serializeCollection(ServiceRecord $record): array
    {
        if (! $record->relationLoaded('media')) {
            return [];
        }

        return array_values($record->media
            ->where('collection_name', ServiceRecord::MEDIA_COLLECTION_ATTACHMENTS)
            ->sortBy('id')
            ->map(static function (Media $media) use ($record): array {
                $originalFilename = $media->getCustomProperty('original_filename');
                $caption = $media->getCustomProperty('caption');
                $uploadedByName = $media->getCustomProperty('uploaded_by_name');
                $mimeType = $media->mime_type ?? 'application/octet-stream';
                $isImage = str_starts_with($mimeType, 'image/');

                return [
                    'id' => $media->id,
                    'name' => $media->name,
                    'fileName' => is_string($originalFilename) && $originalFilename !== '' ? $originalFilename : $media->file_name,
                    'caption' => is_string($caption) && trim($caption) !== '' ? trim($caption) : null,
                    'mimeType' => $mimeType,
                    'size' => (int) $media->size,
                    'isImage' => $isImage,
                    'uploadedByName' => is_string($uploadedByName) && $uploadedByName !== '' ? $uploadedByName : null,
                    'createdAt' => $media->created_at?->toIso8601String(),
                    'viewUrl' => route('workspace.service-records.attachments.show', [$record, $media]),
                    'thumbUrl' => route('workspace.service-records.attachments.show', [$record, $media, 'variant' => 'thumb']),
                    'downloadUrl' => route('workspace.service-records.attachments.show', [$record, $media, 'download' => 1]),
                ];
            })
            ->values()
            ->all());
    }
}
