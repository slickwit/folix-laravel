<?php

namespace App\Services;

use App\Models\IntakeForm;
use App\Models\Organization;
use App\Models\QrCard;
use App\Models\User;
use App\Services\OnlineBooking\BookingSlugService;
use App\Support\AuditLog;
use App\Support\OrganizationContext;
use App\Support\WorkspaceOrganization;
use BaconQrCode\Common\ErrorCorrectionLevel;
use BaconQrCode\Renderer\Image\SvgImageBackEnd;
use BaconQrCode\Renderer\ImageRenderer;
use BaconQrCode\Renderer\RendererStyle\RendererStyle;
use BaconQrCode\Writer;

/**
 * Domain service for QR Studio cards: default intake card creation, payload encoding, and SVG rendering.
 */
final class QrCardService
{
    public function __construct(private OrganizationContext $context) {}

    public function ensureDefaultIntakeCard(Organization $organization): QrCard
    {
        return $this->context->run($organization->id, static function () use ($organization): QrCard {
            $existing = QrCard::query()
                ->where('type', QrCard::TYPE_INTAKE)
                ->where('is_default_intake', true)
                ->first();

            if ($existing instanceof QrCard) {
                return $existing;
            }

            $organization->loadMissing('media');
            $labels = WorkspaceOrganization::labelsFor($organization);

            return QrCard::query()->create([
                'type' => QrCard::TYPE_INTAKE,
                'title' => "{$labels['client']} Intake Form",
                'badge_label' => null,
                'show_badge' => true,
                'show_accent_bar' => true,
                'subtitle' => 'Scan with your phone camera to check in and sign before your visit.',
                'footer_note' => 'Please approach the front desk once submitted.',
                'payload' => null,
                'logo_position' => $organization->logoUrl() !== null ? QrCard::LOGO_CENTER_QR : QrCard::LOGO_TOP_CENTER,
                'logo_source' => QrCard::LOGO_SOURCE_ORGANIZATION,
                'accent_color' => '#0f766e',
                'print_size' => QrCard::PRINT_SIZE_A6,
                'show_org_name' => true,
                'show_slogan' => true,
                'show_phone' => true,
                'is_default_intake' => true,
                'sort_order' => 0,
            ]);
        });
    }

    public function resolveEncodedPayload(QrCard $card, Organization $organization): string
    {
        if ($card->type === QrCard::TYPE_INTAKE) {
            $activeForm = $this->context->run(
                $organization->id,
                static fn (): ?IntakeForm => IntakeForm::query()
                    ->where('status', IntakeForm::STATUS_PUBLISHED)
                    ->orderByDesc('updated_at')
                    ->first(['id', 'public_token']),
            );

            if ($activeForm === null) {
                $activeForm = $this->context->run(
                    $organization->id,
                    static fn (): ?IntakeForm => IntakeForm::query()
                        ->orderByDesc('updated_at')
                        ->first(['id', 'public_token']),
                );
            }

            if ($activeForm !== null && $activeForm->public_token !== '') {
                return route('intake.show', ['intakeForm' => $activeForm->public_token]);
            }

            return url('/');
        }

        if ($card->type === QrCard::TYPE_BOOKING) {
            $setting = app(BookingSlugService::class)->ensureSettingsForOrganization($organization);

            return route('public.booking.show', ['slug' => $setting->slug, 'src' => 'qr']);
        }

        if ($card->type === QrCard::TYPE_WIFI) {
            $security = in_array($card->wifi_security, QrCard::WIFI_SECURITIES, true)
                ? $card->wifi_security
                : 'WPA';
            $ssid = self::escapeWifiValue((string) ($card->wifi_ssid ?? ''));
            $password = $security === 'nopass'
                ? ''
                : self::escapeWifiValue((string) ($card->wifi_password ?? ''));

            return "WIFI:T:{$security};S:{$ssid};P:{$password};;";
        }

        // Preserve payment/EMVCo and link payloads untouched.
        return (string) ($card->payload ?? '');
    }

    public function renderSvg(string $payload, bool $highErrorCorrection = false, int $size = 320): string
    {
        if ($payload === '') {
            return '';
        }

        $renderer = new ImageRenderer(
            new RendererStyle($size, 2),
            new SvgImageBackEnd,
        );

        $level = $highErrorCorrection
            ? ErrorCorrectionLevel::H()
            : ErrorCorrectionLevel::M();

        return (new Writer($renderer))->writeString($payload, 'UTF-8', $level);
    }

    /**
     * @return array<string, mixed>
     */
    public function serializeCard(QrCard $card, Organization $organization): array
    {
        $resolvedPayload = $this->resolveEncodedPayload($card, $organization);

        return [
            'id' => $card->id,
            'type' => $card->type,
            'title' => $card->title,
            'badge_label' => $card->badge_label,
            'show_badge' => (bool) $card->show_badge,
            'show_accent_bar' => (bool) $card->show_accent_bar,
            'subtitle' => $card->subtitle,
            'footer_note' => $card->footer_note,
            'payload' => $card->payload,
            'wifi_ssid' => $card->wifi_ssid,
            'wifi_password' => $card->wifi_password,
            'wifi_security' => $card->wifi_security ?: 'WPA',
            'logo_position' => $card->logo_position,
            'logo_source' => $card->logo_source ?: QrCard::LOGO_SOURCE_ORGANIZATION,
            'custom_logo_url' => $card->customLogoUrl(),
            'accent_color' => $card->accent_color,
            'print_size' => $card->print_size,
            'show_org_name' => (bool) $card->show_org_name,
            'show_slogan' => (bool) $card->show_slogan,
            'show_phone' => (bool) $card->show_phone,
            'is_default_intake' => (bool) $card->is_default_intake,
            'sort_order' => (int) $card->sort_order,
            'resolved_payload' => $resolvedPayload,
            'qr_svg' => $this->renderSvg($resolvedPayload, highErrorCorrection: false, size: 320),
            'qr_svg_high' => $this->renderSvg($resolvedPayload, highErrorCorrection: true, size: 320),
            'updated_at' => $card->updated_at?->toIso8601String(),
        ];
    }

    public function logEvent(string $event, QrCard $card, ?User $actor = null): void
    {
        $displayTitle = is_string($card->title) && trim($card->title) !== ''
            ? $card->title
            : (is_string($card->badge_label) && trim($card->badge_label) !== '' ? $card->badge_label : 'Untitled QR Card');

        AuditLog::record(
            'organization',
            "qr_card_{$event}",
            match ($event) {
                'created' => "Created QR Studio card: {$displayTitle}.",
                'updated' => "Updated QR Studio card: {$displayTitle}.",
                default => "Deleted QR Studio card: {$displayTitle}.",
            },
            $card,
            [
                // Metadata only — never log wifi_password or raw payment payloads.
                'qr_card_id' => $card->id,
                'type' => $card->type,
                'title' => $displayTitle,
                'print_size' => $card->print_size,
                'logo_position' => $card->logo_position,
                'logo_source' => $card->logo_source,
            ],
            causer: $actor,
        );
    }

    private static function escapeWifiValue(string $value): string
    {
        return str_replace(
            ['\\', ';', ',', ':', '"'],
            ['\\\\', '\\;', '\\,', '\\:', '\\"'],
            $value,
        );
    }
}
