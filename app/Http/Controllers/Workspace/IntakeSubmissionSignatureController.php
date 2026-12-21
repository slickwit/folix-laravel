<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\IntakeSubmission;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Storage;

class IntakeSubmissionSignatureController extends Controller
{
    public function show(IntakeSubmission $intakeSubmission): Response
    {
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

        if (! is_string($contents) || $contents === '') {
            abort(404);
        }

        return response($contents, 200, [
            'Content-Type' => 'image/png',
            'Cache-Control' => 'private, no-store, max-age=0',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Disposition' => 'inline; filename="signature.png"',
        ]);
    }
}
