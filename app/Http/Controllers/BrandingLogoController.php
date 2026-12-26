<?php

namespace App\Http\Controllers;

use App\Models\Organization;
use App\Models\QrCard;
use App\Models\User;
use App\Support\OrganizationContext;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Storage;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class BrandingLogoController extends Controller
{
    public function show(
        Request $request,
        string $uuid,
        WorkspaceOrganization $workspace,
        OrganizationContext $organizationContext,
    ): Response {
        $media = Media::query()->where('uuid', $uuid)->first();
        abort_if($media === null, 404);

        $isSvg = in_array($media->mime_type, Organization::SVG_MIMES, true);
        $isAllowedCollection = in_array($media->collection_name, [
            Organization::MEDIA_COLLECTION_LOGO,
            QrCard::MEDIA_COLLECTION_CARD_LOGO,
        ], true);

        abort_unless($isSvg && $isAllowedCollection, 404);

        $organizationId = null;

        if ($media->collection_name === QrCard::MEDIA_COLLECTION_CARD_LOGO) {
            $user = $request->user();
            abort_unless($user instanceof User, 403);

            $card = QrCard::withoutGlobalScopes()
                ->select(['id', 'organization_id'])
                ->find($media->model_id);
            abort_if($card === null, 404);

            $currentOrg = $workspace->model();
            $matchesImpersonatedOrg = $currentOrg instanceof Organization
                && $currentOrg->id === $card->organization_id;

            $belongsToOrg = $user->organizations()
                ->whereKey($card->organization_id)
                ->exists();

            abort_unless($belongsToOrg || ($user->isSuperAdmin() && $matchesImpersonatedOrg), 404);
            $organizationId = $card->organization_id;
        }

        $relativePath = $organizationId === null
            ? $media->getPathRelativeToRoot()
            : $organizationContext->run($organizationId, fn (): string => $media->getPathRelativeToRoot());
        $contents = Storage::disk($media->disk)->get($relativePath);
        abort_if(! is_string($contents), 404);

        $cacheControl = $media->collection_name === QrCard::MEDIA_COLLECTION_CARD_LOGO
            ? 'private, max-age=86400'
            : 'public, max-age=86400';

        return response($contents, 200, [
            'Content-Type' => 'image/svg+xml; charset=utf-8',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Security-Policy' => "default-src 'none'; style-src 'unsafe-inline'; sandbox",
            'Cache-Control' => $cacheControl,
        ]);
    }
}
