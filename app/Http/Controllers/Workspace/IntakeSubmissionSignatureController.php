<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\IntakeSubmission;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Storage;

class IntakeSubmissionSignatureController extends Controller
{
    private const SIGNATURE_DISK = 'local';

    public function show(IntakeSubmission $intakeSubmission): Response
    {
        $path = $intakeSubmission->signature_path;
        $allowedPrefix = 'signatures/'.$intakeSubmission->organization_id.'/';

        if (! is_string($path)
            || $path === ''
            || str_contains($path, '..')
            || ! str_starts_with($path, $allowedPrefix)
            || ! Storage::disk(self::SIGNATURE_DISK)->exists($path)) {
            abort(404);
        }

        $contents = Storage::disk(self::SIGNATURE_DISK)->get($path);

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
