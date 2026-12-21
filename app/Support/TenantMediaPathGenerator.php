<?php

namespace App\Support;

use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Spatie\MediaLibrary\Support\PathGenerator\PathGenerator;

/**
 * Store tenant media files under `{collection}/{organization_id}/{media_id}/` on private disks.
 */
final class TenantMediaPathGenerator implements PathGenerator
{
    public function getPath(Media $media): string
    {
        $organizationId = $media->getCustomProperty('organization_id');

        if (! is_string($organizationId) || $organizationId === '') {
            $model = $media->model;
            $candidate = is_object($model) ? $model->getAttribute('organization_id') : null;
            $organizationId = is_string($candidate) && $candidate !== '' ? $candidate : null;
        }

        $prefix = $organizationId !== null
            ? "{$media->collection_name}/{$organizationId}/{$media->getKey()}/"
            : "{$media->collection_name}/{$media->getKey()}/";

        return $prefix;
    }

    public function getPathForConversions(Media $media): string
    {
        return $this->getPath($media).'conversions/';
    }

    public function getPathForResponsiveImages(Media $media): string
    {
        return $this->getPath($media).'responsive-images/';
    }
}
