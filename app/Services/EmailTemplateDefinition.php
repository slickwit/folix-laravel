<?php

namespace App\Services;

final readonly class EmailTemplateDefinition
{
    /**
     * @param  array<string, string>  $allowedVariables
     * @param  array<string, string>  $sampleVariables
     */
    public function __construct(
        public string $key,
        public string $name,
        public string $category,
        public string $description,
        public string $recipientType,
        public bool $isRequired,
        public bool $hasCta,
        public array $allowedVariables,
        public array $sampleVariables,
        public string $defaultSubject,
        public string $defaultGreeting,
        public string $defaultBodyMarkdown,
        public ?string $defaultCtaLabel,
        public string $defaultFooterMarkdown,
        public ?string $sampleActionUrl = null,
        public ?string $replyToPreview = null,
        public bool $supportsOrgLogo = false,
        public string $defaultLogoMode = 'folix',
    ) {}

    /**
     * @return array{
     *     key: string,
     *     name: string,
     *     category: string,
     *     description: string,
     *     recipientType: string,
     *     isRequired: bool,
     *     hasCta: bool,
     *     allowedVariables: array<string, string>,
     *     sampleVariables: array<string, string>,
     *     defaults: array{subject: string, greeting: string, body_markdown: string, cta_label: string, footer_markdown: string, logo_mode: string},
     *     replyToPreview: string|null,
     *     supportsOrgLogo: bool
     * }
     */
    public function toArray(): array
    {
        return [
            'key' => $this->key,
            'name' => $this->name,
            'category' => $this->category,
            'description' => $this->description,
            'recipientType' => $this->recipientType,
            'isRequired' => $this->isRequired,
            'hasCta' => $this->hasCta,
            'allowedVariables' => $this->allowedVariables,
            'sampleVariables' => $this->sampleVariables,
            'defaults' => [
                'subject' => $this->defaultSubject,
                'greeting' => $this->defaultGreeting,
                'body_markdown' => $this->defaultBodyMarkdown,
                'cta_label' => $this->defaultCtaLabel ?? '',
                'footer_markdown' => $this->defaultFooterMarkdown,
                'logo_mode' => $this->defaultLogoMode,
            ],
            'replyToPreview' => $this->replyToPreview,
            'supportsOrgLogo' => $this->supportsOrgLogo,
        ];
    }
}
