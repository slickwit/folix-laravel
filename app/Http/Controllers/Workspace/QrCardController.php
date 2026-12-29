<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Organization;
use App\Models\QrCard;
use App\Models\User;
use App\Services\LogoUploadService;
use App\Services\OnlineBooking\BookingSlugService;
use App\Services\QrCardService;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class QrCardController extends Controller
{
    public function index(
        Request $request,
        WorkspaceOrganization $workspace,
        QrCardService $qrCards,
        BookingSlugService $bookingSlugs,
    ): Response {
        $organization = $workspace->requireModel();
        $user = $request->user();
        $canManage = $user instanceof User && $user->isOwnerOf($organization);

        $qrCards->ensureDefaultIntakeCard($organization);
        $bookingSetting = $bookingSlugs->ensureSettingsForOrganization($organization);

        $cards = QrCard::query()
            ->with('media')
            ->orderByDesc('is_default_intake')
            ->orderBy('sort_order')
            ->orderBy('created_at')
            ->get()
            ->map(static fn (QrCard $card): array => $qrCards->serializeCard($card, $organization))
            ->values()
            ->all();

        $bookingUrl = route('public.booking.show', ['slug' => $bookingSetting->slug, 'src' => 'qr']);

        return Inertia::render('workspace/qr-studio/index', [
            'cards' => $cards,
            'branding' => $this->serializeBranding($organization),
            'can_manage' => $canManage,
            'online_booking' => [
                'is_enabled' => (bool) $bookingSetting->is_enabled,
                'slug' => $bookingSetting->slug,
                'url' => $bookingUrl,
                'qr_svg' => $qrCards->renderSvg($bookingUrl, highErrorCorrection: false, size: 320),
                'qr_svg_high' => $qrCards->renderSvg($bookingUrl, highErrorCorrection: true, size: 320),
                'settings_url' => route('workspace.online-booking.index', ['tab' => 'settings']),
            ],
        ]);
    }

    public function intakeCard(
        WorkspaceOrganization $workspace,
        QrCardService $qrCards,
    ): JsonResponse {
        $organization = $workspace->requireModel();
        $card = $qrCards->ensureDefaultIntakeCard($organization);
        $card->loadMissing('media');

        return response()->json([
            'card' => $qrCards->serializeCard($card, $organization),
            'branding' => $this->serializeBranding($organization),
            'print_url' => route('workspace.qr-studio.print', $card),
        ]);
    }

    public function store(
        Request $request,
        WorkspaceOrganization $workspace,
        QrCardService $qrCards,
        LogoUploadService $logoUploads,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless($user instanceof User && $user->isOwnerOf($organization), 403);

        $validated = $this->validateCard($request, $logoUploads, isUpdate: false);

        if ($validated['type'] === QrCard::TYPE_INTAKE) {
            $hasDefault = QrCard::query()
                ->where('type', QrCard::TYPE_INTAKE)
                ->where('is_default_intake', true)
                ->exists();

            if ($hasDefault) {
                return back()->withErrors([
                    'type' => 'Your organization already has a default Intake Form QR card. Edit that card instead.',
                ]);
            }
        }

        $nextOrder = ((int) QrCard::query()->max('sort_order')) + 1;

        $card = QrCard::query()->create([
            'type' => $validated['type'],
            'title' => isset($validated['title']) && trim((string) $validated['title']) !== '' ? trim((string) $validated['title']) : null,
            'badge_label' => isset($validated['badge_label']) && trim((string) $validated['badge_label']) !== '' ? trim((string) $validated['badge_label']) : null,
            'show_badge' => (bool) $validated['show_badge'],
            'show_accent_bar' => (bool) $validated['show_accent_bar'],
            'subtitle' => $validated['subtitle'] ?? null,
            'footer_note' => $validated['footer_note'] ?? null,
            'payload' => $validated['type'] === QrCard::TYPE_INTAKE ? null : ($validated['payload'] ?? null),
            'wifi_ssid' => $validated['type'] === QrCard::TYPE_WIFI ? ($validated['wifi_ssid'] ?? null) : null,
            'wifi_password' => $validated['type'] === QrCard::TYPE_WIFI && ($validated['wifi_security'] ?? 'WPA') !== 'nopass'
                ? ($validated['wifi_password'] ?? null)
                : null,
            'wifi_security' => $validated['type'] === QrCard::TYPE_WIFI ? ($validated['wifi_security'] ?? 'WPA') : null,
            'logo_position' => $validated['logo_position'],
            'logo_source' => $validated['logo_source'],
            'accent_color' => $validated['accent_color'],
            'print_size' => $validated['print_size'],
            'show_org_name' => (bool) $validated['show_org_name'],
            'show_slogan' => (bool) $validated['show_slogan'],
            'show_phone' => (bool) $validated['show_phone'],
            'is_default_intake' => false,
            'sort_order' => $nextOrder,
        ]);

        $customLogoFile = $request->file('custom_logo');
        if ($customLogoFile instanceof UploadedFile) {
            $logoUploads->attachLogo(
                $card,
                $customLogoFile,
                QrCard::MEDIA_COLLECTION_CARD_LOGO,
                (string) config('folix.logos_disk', 'public'),
            );
        }

        $qrCards->logEvent('created', $card, $user);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'QR card saved.',
        ]);

        return back();
    }

    public function update(
        Request $request,
        QrCard $qrCard,
        WorkspaceOrganization $workspace,
        QrCardService $qrCards,
        LogoUploadService $logoUploads,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless($user instanceof User && $user->isOwnerOf($organization), 403);

        $validated = $this->validateCard($request, $logoUploads, isUpdate: true, existing: $qrCard);
        $type = $qrCard->is_default_intake ? QrCard::TYPE_INTAKE : $validated['type'];

        $qrCard->forceFill([
            'type' => $type,
            'title' => isset($validated['title']) && trim((string) $validated['title']) !== '' ? trim((string) $validated['title']) : null,
            'badge_label' => isset($validated['badge_label']) && trim((string) $validated['badge_label']) !== '' ? trim((string) $validated['badge_label']) : null,
            'show_badge' => (bool) $validated['show_badge'],
            'show_accent_bar' => (bool) $validated['show_accent_bar'],
            'subtitle' => $validated['subtitle'] ?? null,
            'footer_note' => $validated['footer_note'] ?? null,
            'payload' => $type === QrCard::TYPE_INTAKE ? null : ($validated['payload'] ?? null),
            'wifi_ssid' => $type === QrCard::TYPE_WIFI ? ($validated['wifi_ssid'] ?? null) : null,
            'wifi_password' => $type === QrCard::TYPE_WIFI && ($validated['wifi_security'] ?? 'WPA') !== 'nopass'
                ? ($validated['wifi_password'] ?? null)
                : null,
            'wifi_security' => $type === QrCard::TYPE_WIFI ? ($validated['wifi_security'] ?? 'WPA') : null,
            'logo_position' => $validated['logo_position'],
            'logo_source' => $validated['logo_source'],
            'accent_color' => $validated['accent_color'],
            'print_size' => $validated['print_size'],
            'show_org_name' => (bool) $validated['show_org_name'],
            'show_slogan' => (bool) $validated['show_slogan'],
            'show_phone' => (bool) $validated['show_phone'],
        ])->save();

        $customLogoFile = $request->file('custom_logo');
        if ($customLogoFile instanceof UploadedFile) {
            $logoUploads->attachLogo(
                $qrCard,
                $customLogoFile,
                QrCard::MEDIA_COLLECTION_CARD_LOGO,
                (string) config('folix.logos_disk', 'public'),
            );
        } elseif ($request->boolean('remove_custom_logo')) {
            $qrCard->clearMediaCollection(QrCard::MEDIA_COLLECTION_CARD_LOGO);
        }

        $qrCards->logEvent('updated', $qrCard, $user);

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'QR card updated.',
        ]);

        return back();
    }

    public function destroy(
        Request $request,
        QrCard $qrCard,
        WorkspaceOrganization $workspace,
        QrCardService $qrCards,
    ): RedirectResponse {
        $organization = $workspace->requireModel();
        $user = $request->user();
        abort_unless($user instanceof User && $user->isOwnerOf($organization), 403);

        if ($qrCard->is_default_intake) {
            abort(422, 'The default Intake Form QR card cannot be deleted.');
        }

        $qrCards->logEvent('deleted', $qrCard, $user);
        $qrCard->delete();

        Inertia::flash('toast', [
            'type' => 'success',
            'message' => 'QR card deleted.',
        ]);

        return back();
    }

    public function print(
        QrCard $qrCard,
        WorkspaceOrganization $workspace,
        QrCardService $qrCards,
    ): Response {
        $organization = $workspace->requireModel();
        $qrCard->loadMissing('media');

        return Inertia::render('workspace/qr-studio/print', [
            'card' => $qrCards->serializeCard($qrCard, $organization),
            'branding' => $this->serializeBranding($organization),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function validateCard(
        Request $request,
        LogoUploadService $logoUploads,
        bool $isUpdate,
        ?QrCard $existing = null,
    ): array {
        $type = $isUpdate && $existing?->is_default_intake
            ? QrCard::TYPE_INTAKE
            : (string) $request->input('type', QrCard::TYPE_LINK);

        $rules = [
            'type' => ['required', 'string', Rule::in(QrCard::TYPES)],
            'title' => ['nullable', 'string', 'max:120'],
            'badge_label' => ['nullable', 'string', 'max:40'],
            'show_badge' => ['required', 'boolean'],
            'show_accent_bar' => ['required', 'boolean'],
            'subtitle' => ['nullable', 'string', 'max:255'],
            'footer_note' => ['nullable', 'string', 'max:255'],
            'logo_position' => ['required', 'string', Rule::in(QrCard::LOGO_POSITIONS)],
            'logo_source' => ['required', 'string', Rule::in(QrCard::LOGO_SOURCES)],
            'custom_logo' => $logoUploads->validationRules(QrCard::MAX_LOGO_KB, QrCard::MAX_SVG_LOGO_KB),
            'remove_custom_logo' => ['nullable', 'boolean'],
            'accent_color' => ['required', 'string', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'print_size' => ['required', 'string', Rule::in(QrCard::PRINT_SIZES)],
            'show_org_name' => ['required', 'boolean'],
            'show_slogan' => ['required', 'boolean'],
            'show_phone' => ['required', 'boolean'],
        ];

        if ($type === QrCard::TYPE_LINK) {
            $rules['payload'] = ['required', 'string', 'url:http,https', 'max:2048'];
        } elseif ($type === QrCard::TYPE_PAYMENT || $type === QrCard::TYPE_CUSTOM) {
            $rules['payload'] = ['required', 'string', 'max:4096'];
        } else {
            $rules['payload'] = ['nullable', 'string', 'max:4096'];
        }

        if ($type === QrCard::TYPE_WIFI) {
            $rules['wifi_ssid'] = ['required', 'string', 'max:120'];
            $rules['wifi_security'] = ['required', 'string', Rule::in(QrCard::WIFI_SECURITIES)];
            $rules['wifi_password'] = ['nullable', 'string', 'max:120'];
        } else {
            $rules['wifi_ssid'] = ['nullable', 'string', 'max:120'];
            $rules['wifi_security'] = ['nullable', 'string', Rule::in(QrCard::WIFI_SECURITIES)];
            $rules['wifi_password'] = ['nullable', 'string', 'max:120'];
        }

        return $request->validate($rules);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeBranding(Organization $organization): array
    {
        $organization->loadMissing('media');

        return [
            'name' => $organization->name,
            'logo_url' => $organization->logoUrl(),
            'logo_thumb_url' => $organization->logoThumbUrl(),
            'slogan' => $organization->slogan,
            'display_settings' => $organization->resolvedDisplaySettings(),
            'phone' => $organization->resolvedPhone(),
            'address' => $organization->resolvedAddress(),
        ];
    }
}
