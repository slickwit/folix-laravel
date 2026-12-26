<?php

namespace App\Services;

use Closure;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;
use InvalidArgumentException;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

/**
 * Shared validator and uploader for organization and QR card logos (raster + sanitized SVG).
 */
final class LogoUploadService
{
    /**
     * @var list<string>
     */
    private const RASTER_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'];

    /**
     * @var list<string>
     */
    private const RASTER_MIMES = ['image/png', 'image/jpeg', 'image/webp'];

    /**
     * @var list<string>
     */
    private const SVG_MIMES = ['image/svg+xml', 'image/svg'];

    public function __construct(private SvgSanitizerService $svgSanitizer) {}

    public function isSvgFile(UploadedFile $file): bool
    {
        $extension = strtolower($file->getClientOriginalExtension());
        $mime = strtolower((string) $file->getMimeType());

        return $extension === 'svg' || in_array($mime, self::SVG_MIMES, true);
    }

    /**
     * @return list<mixed>
     */
    public function validationRules(int $maxRasterKb = 2048, int $maxSvgKb = SvgSanitizerService::MAX_SVG_KB): array
    {
        return [
            'nullable',
            'file',
            'max:'.$maxRasterKb,
            function (string $attribute, mixed $value, Closure $fail) use ($maxSvgKb): void {
                if (! $value instanceof UploadedFile) {
                    $fail('Logo must be a valid PNG, JPG, WebP, or SVG image.');

                    return;
                }

                if ($this->isSvgFile($value)) {
                    $size = $value->getSize();

                    if ($size !== false && $size > ($maxSvgKb * 1024)) {
                        $fail("SVG logo must not be larger than {$maxSvgKb} KB.");

                        return;
                    }

                    $contents = $value->getContent();

                    try {
                        $this->svgSanitizer->sanitize($contents);
                    } catch (InvalidArgumentException $exception) {
                        $fail($exception->getMessage());
                    }

                    return;
                }

                $extension = strtolower($value->getClientOriginalExtension());
                $mime = strtolower((string) $value->getMimeType());
                $realPath = $value->getRealPath();

                if (! in_array($extension, self::RASTER_EXTENSIONS, true)
                    || ! in_array($mime, self::RASTER_MIMES, true)
                    || $realPath === false
                    || @getimagesize($realPath) === false) {
                    $fail('Logo must be a valid PNG, JPG, WebP, or SVG image.');
                }
            },
        ];
    }

    public function attachLogo(HasMedia $model, UploadedFile $file, string $collection, string $disk): Media
    {
        if ($this->isSvgFile($file)) {
            $sanitized = $this->svgSanitizer->sanitize($file->getContent());
            $baseName = pathinfo($file->getClientOriginalName(), PATHINFO_FILENAME);
            $safeFilename = Str::slug($baseName !== '' ? $baseName : 'logo').'.svg';

            return $model
                ->addMediaFromString($sanitized)
                ->usingFileName($safeFilename)
                ->toMediaCollection($collection, $disk);
        }

        return $model
            ->addMedia($file)
            ->toMediaCollection($collection, $disk);
    }
}
