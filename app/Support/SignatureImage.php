<?php

namespace App\Support;

/**
 * Decode, bound-check, and re-encode a PNG data URL from a signature pad.
 */
final class SignatureImage
{
    private const PREFIX = 'data:image/png;base64,';

    private const MAX_BYTES = 512 * 1024;

    private const MAX_WIDTH = 2400;

    private const MAX_HEIGHT = 1200;

    /**
     * Return a sanitized PNG binary string, or null when the data URL is invalid or unsafe.
     */
    public static function decodeAndSanitizePng(string $dataUrl): ?string
    {
        if (! str_starts_with($dataUrl, self::PREFIX)) {
            return null;
        }

        $encoded = substr($dataUrl, strlen(self::PREFIX));

        if ($encoded === '') {
            return null;
        }

        $binary = base64_decode($encoded, true);

        if ($binary === false || $binary === '' || strlen($binary) > self::MAX_BYTES) {
            return null;
        }

        $dimensions = @getimagesizefromstring($binary);

        if ($dimensions === false) {
            return null;
        }

        [$width, $height, $imageType] = $dimensions;

        if ($imageType !== IMAGETYPE_PNG
            || $width < 1
            || $width > self::MAX_WIDTH
            || $height < 1
            || $height > self::MAX_HEIGHT) {
            return null;
        }

        $source = @imagecreatefromstring($binary);

        if ($source === false) {
            return null;
        }

        imagealphablending($source, false);
        imagesavealpha($source, true);

        ob_start();
        $encodedCleanly = imagepng($source, null, 6);
        $sanitized = ob_get_clean();

        return $encodedCleanly && is_string($sanitized) && $sanitized !== '' ? $sanitized : null;
    }
}
