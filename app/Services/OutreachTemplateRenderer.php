<?php

namespace App\Services;

use Illuminate\Support\Str;

final class OutreachTemplateRenderer
{
    public const DEFAULT_SENDER_NAME = 'Kenneth Ryan Dy';

    public const DEFAULT_SITE_URL = 'https://folixdesk.com';

    public const DEFAULT_CTA_LABEL = 'Try Free for 30 Days';

    /**
     * @var list<string>
     */
    public const SUPPORTED_VARIABLES = [
        'business_name',
        'city',
        'sender_name',
        'site_url',
    ];

    public static function isValidHttpUrl(?string $url): bool
    {
        if ($url === null) {
            return false;
        }

        $trimmed = trim($url);
        if ($trimmed === '') {
            return false;
        }

        if (preg_match('#^https?://#i', $trimmed) !== 1) {
            return false;
        }

        if (preg_match('/[\s"\'<>]/', $trimmed) === 1) {
            return false;
        }

        return filter_var($trimmed, FILTER_VALIDATE_URL) !== false;
    }

    public function sanitizeSiteUrl(?string $url): string
    {
        $candidate = $this->cleanInline($url);
        if (self::isValidHttpUrl($candidate)) {
            return $candidate;
        }

        $configured = $this->cleanInline((string) config('folix.marketing_url', self::DEFAULT_SITE_URL));
        if (self::isValidHttpUrl($configured)) {
            return $configured;
        }

        return self::DEFAULT_SITE_URL;
    }

    /**
     * @param  array{business_name?: string|null, city?: string|null, sender_name?: string|null, site_url?: string|null}  $variables
     * @return array{subject: string, text: string, html: string, cta_label: string|null, cta_url: string}
     */
    public function render(string $subject, string $bodyText, array $variables = [], ?string $ctaLabel = null): array
    {
        $resolved = $this->resolveVariables($variables);

        $renderedSubject = $this->sanitizeSubject(
            $this->interpolate($subject, $resolved),
        );

        $normalizedBody = $this->sanitizeBody($bodyText);
        $renderedText = $this->interpolate($normalizedBody, $resolved);
        $renderedHtml = $this->plainTextToMinimalHtml($renderedText);

        $renderedCtaLabel = null;
        if ($ctaLabel !== null) {
            $cleanedCta = $this->cleanInline($this->interpolate($ctaLabel, $resolved));
            if ($cleanedCta !== '') {
                $renderedCtaLabel = Str::limit($cleanedCta, 80, '');
            }
        }

        return [
            'subject' => $renderedSubject !== '' ? $renderedSubject : '(No subject)',
            'text' => $renderedText,
            'html' => $renderedHtml,
            'cta_label' => $renderedCtaLabel,
            'cta_url' => $resolved['site_url'],
        ];
    }

    /**
     * @param  array{business_name?: string|null, city?: string|null, sender_name?: string|null, site_url?: string|null}  $overrides
     * @return array{subject: string, text: string, html: string, cta_label: string|null, cta_url: string, recipient_label: string}
     */
    public function preview(
        string $subject,
        string $bodyText,
        ?string $senderName = null,
        array $overrides = [],
        bool $useFallback = false,
        ?string $ctaLabel = null,
    ): array {
        $businessName = $useFallback
            ? null
            : ($overrides['business_name'] ?? 'Smile Craft Dental');
        $city = $useFallback
            ? null
            : ($overrides['city'] ?? 'Davao City');

        $rendered = $this->render(
            $subject,
            $bodyText,
            [
                'business_name' => $businessName,
                'city' => $city,
                'sender_name' => $senderName ?? ($overrides['sender_name'] ?? self::DEFAULT_SENDER_NAME),
                'site_url' => $overrides['site_url'] ?? null,
            ],
            $ctaLabel,
        );

        return [
            'subject' => $rendered['subject'],
            'text' => $rendered['text'],
            'html' => $rendered['html'],
            'cta_label' => $rendered['cta_label'],
            'cta_url' => $rendered['cta_url'],
            'recipient_label' => $useFallback
                ? 'Fallback preview (no business name)'
                : (trim($businessName) !== '' ? trim($businessName) : 'Sample recipient'),
        ];
    }

    /**
     * @param  array{business_name?: string|null, city?: string|null, sender_name?: string|null, site_url?: string|null}  $variables
     * @return array<string, string>
     */
    private function resolveVariables(array $variables): array
    {
        $businessName = $this->cleanInline($variables['business_name'] ?? null);
        $city = $this->cleanInline($variables['city'] ?? null);
        $senderName = $this->cleanInline($variables['sender_name'] ?? null);
        $siteUrl = $this->sanitizeSiteUrl($variables['site_url'] ?? null);

        return [
            'business_name' => $businessName !== '' ? $businessName : 'there',
            'city' => $city !== '' ? $city : 'your area',
            'sender_name' => $senderName !== '' ? $senderName : self::DEFAULT_SENDER_NAME,
            'site_url' => $siteUrl,
        ];
    }

    /**
     * @param  array<string, string>  $variables
     */
    private function interpolate(string $template, array $variables): string
    {
        return (string) preg_replace_callback(
            '/\{\{\s*([a-z_]+)\s*\}\}/i',
            static function (array $matches) use ($variables): string {
                $key = Str::lower($matches[1]);

                return $variables[$key] ?? $matches[0];
            },
            $template,
        );
    }

    private function sanitizeSubject(string $subject): string
    {
        $cleaned = str_replace(["\r", "\n", "\0"], ' ', $subject);
        $cleaned = (string) preg_replace('/\s+/', ' ', $cleaned);

        return Str::limit(trim($cleaned), 200, '');
    }

    private function sanitizeBody(string $body): string
    {
        $cleaned = str_replace(["\r\n", "\r"], "\n", $body);
        $cleaned = str_replace("\0", '', $cleaned);

        return trim($cleaned);
    }

    private function cleanInline(?string $value): string
    {
        if ($value === null) {
            return '';
        }

        $cleaned = str_replace(["\r", "\n", "\0"], ' ', $value);

        return trim((string) preg_replace('/\s+/', ' ', $cleaned));
    }

    private function plainTextToMinimalHtml(string $text): string
    {
        if (trim($text) === '') {
            return '';
        }

        $blocks = preg_split("/\n{2,}/", $text);
        if ($blocks === false) {
            $blocks = [$text];
        }

        $paragraphs = [];
        foreach ($blocks as $block) {
            $trimmed = trim($block);
            if ($trimmed === '') {
                continue;
            }

            $escaped = e($trimmed);
            $linked = (string) preg_replace_callback(
                '#(https?://[^\s<]+)#i',
                static function (array $matches): string {
                    $url = $matches[1];
                    $trailing = '';

                    if (preg_match('/(&(?:quot|#0*39|lt|gt);.*)$/i', $url, $entityMatch) === 1) {
                        $trailing = $entityMatch[1];
                        $url = substr($url, 0, -strlen($trailing));
                    }

                    while ($url !== '' && preg_match('/[.,!?;:)\]]$/', $url) === 1) {
                        $trailing = substr($url, -1).$trailing;
                        $url = substr($url, 0, -1);
                    }

                    if ($url === '') {
                        return $matches[0];
                    }

                    return '<a href="'.$url.'" style="color:#047857;text-decoration:underline;" rel="noopener noreferrer">'.$url.'</a>'.$trailing;
                },
                $escaped,
            );

            $paragraphs[] = '<p style="margin:0 0 14px 0;line-height:1.55;">'.nl2br($linked, false).'</p>';
        }

        return implode("\n", $paragraphs);
    }
}
