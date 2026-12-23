<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\IntakeSubmission;
use App\Support\AuditLog;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Storage;

class IntakeSubmissionSignatureController extends Controller
{
    public function show(IntakeSubmission $intakeSubmission): Response
    {
        $media = $intakeSubmission->getFirstMedia(IntakeSubmission::MEDIA_COLLECTION_SIGNATURES);

        if ($media !== null) {
            if ($media->model_type !== $intakeSubmission->getMorphClass()
                || (string) $media->model_id !== (string) $intakeSubmission->getKey()
                || $media->disk === 'public') {
                abort(404);
            }

            $relativePath = $media->getPathRelativeToRoot();

            if ($relativePath === '' || ! Storage::disk($media->disk)->exists($relativePath)) {
                abort(404);
            }

            $contents = Storage::disk($media->disk)->get($relativePath);
        } else {
            // Fallback for legacy/seeded submissions stored via signature_path before Media Library.
            $disk = (string) config('folix.signatures_disk', 'local');
            $path = $intakeSubmission->signature_path;
            $allowedPrefix = 'signatures/'.$intakeSubmission->organization_id.'/';

            if (! is_string($path)
                || $path === ''
                || str_contains($path, '..')
                || ! str_starts_with($path, $allowedPrefix)
                || ! Storage::disk($disk)->exists($path)) {
                abort(404);
            }

            $contents = Storage::disk($disk)->get($path);
        }

        if (! is_string($contents) || $contents === '') {
            abort(404);
        }

        AuditLog::record(
            'intake',
            'signature_viewed',
            'Viewed intake submission signature.',
            $intakeSubmission,
        );

        return response($contents, 200, [
            'Content-Type' => 'image/png',
            'Cache-Control' => 'private, no-store, max-age=0',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Disposition' => 'inline; filename="signature.png"',
        ]);
    }
}
