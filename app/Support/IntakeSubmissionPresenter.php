<?php

namespace App\Support;

use App\Models\IntakeSubmission;
use App\Models\IntakeSubmissionLinkChange;
use Illuminate\Support\Facades\Storage;

/**
 * Serialize immutable IntakeSubmission records and derive mapped client suggestions.
 */
final class IntakeSubmissionPresenter
{
    /**
     * @return array<string, mixed>
     */
    public static function toArray(IntakeSubmission $submission, bool $includeAnswers = true): array
    {
        $version = $submission->formVersion;
        $form = $submission->intakeForm;
        $definition = $version !== null ? $version->definition : [];
        $answers = $submission->answers;
        $suggestedClient = self::extractSuggestedClient($definition, $answers, $submission->signer_name);
        $consent = $submission->consent_snapshot;

        $signatureMedia = $submission->getFirstMedia(IntakeSubmission::MEDIA_COLLECTION_SIGNATURES);
        $signaturePath = $submission->signature_path;

        if ($signatureMedia !== null) {
            $hasStoredSignatureFile = $signatureMedia->disk !== 'public'
                && Storage::disk($signatureMedia->disk)->exists($signatureMedia->getPathRelativeToRoot());
        } else {
            $signatureDisk = (string) config('folix.signatures_disk', 'local');
            $hasStoredSignatureFile = is_string($signaturePath)
                && str_starts_with($signaturePath, 'signatures/'.$submission->organization_id.'/')
                && Storage::disk($signatureDisk)->exists($signaturePath);
        }

        $linkedClient = $submission->relationLoaded('client') ? $submission->client : null;

        return [
            'id' => $submission->id,
            'formName' => $version !== null ? $version->name : ($form !== null ? $form->name : 'Intake Form'),
            'versionNumber' => $version?->version_number,
            'submittedAt' => $submission->submitted_at->toIso8601String(),
            'consentedAt' => $submission->consented_at?->toIso8601String(),
            'signerName' => $submission->signer_name,
            'signerRelationship' => $submission->signer_relationship,
            'hasSignatureRecord' => $signatureMedia !== null || (is_string($signaturePath) && $signaturePath !== ''),
            'hasSignatureImage' => $hasStoredSignatureFile,
            'suggestedClient' => $suggestedClient,
            'linkedClient' => $linkedClient !== null ? [
                'id' => $linkedClient->id,
                'displayName' => $linkedClient->display_name,
                'isArchived' => $linkedClient->isArchived(),
            ] : null,
            'consentSnapshot' => is_array($consent) && is_string($consent['text'] ?? null) ? [
                'title' => is_string($consent['title'] ?? null) && trim($consent['title']) !== '' ? trim($consent['title']) : null,
                'text' => $consent['text'],
                'required' => (bool) ($consent['required'] ?? false),
                'signatureRequired' => (bool) ($consent['signature_required'] ?? false),
            ] : null,
            'sections' => $includeAnswers ? self::buildAnswerSections($definition, $answers) : [],
            'linkHistory' => $submission->relationLoaded('linkChanges')
                ? $submission->linkChanges->map(static fn (IntakeSubmissionLinkChange $change): array => [
                    'id' => $change->id,
                    'previousClientId' => $change->previous_client_id,
                    'previousClientName' => $change->relationLoaded('previousClient')
                        ? $change->previousClient?->display_name
                        : null,
                    'clientId' => $change->client_id,
                    'clientName' => $change->relationLoaded('client')
                        ? $change->client?->display_name
                        : null,
                    'changedByName' => $change->changed_by_name,
                    'changedAt' => $change->changed_at->toIso8601String(),
                ])->values()->all()
                : [],
        ];
    }

    /**
     * @param  array<string, mixed>  $definition
     * @param  array<string, mixed>  $answers
     * @return array{displayName: string, phone: string, email: string, metadata: ?array<string, mixed>}
     */
    private static function extractSuggestedClient(array $definition, array $answers, ?string $fallbackSignerName): array
    {
        $displayName = '';
        $phone = '';
        $email = '';
        $metadata = [];

        $sections = is_array($definition['sections'] ?? null) ? $definition['sections'] : [];

        foreach ($sections as $section) {
            if (! is_array($section) || ! is_array($section['fields'] ?? null)) {
                continue;
            }

            foreach ($section['fields'] as $field) {
                if (! is_array($field) || ! is_string($field['key'] ?? null) || ! is_string($field['maps_to'] ?? null)) {
                    continue;
                }

                $key = $field['key'];
                $mapsTo = $field['maps_to'];
                $value = $answers[$key] ?? null;

                if ($mapsTo === 'client.display_name' && is_string($value) && trim($value) !== '') {
                    $displayName = trim($value);
                } elseif ($mapsTo === 'client.phone' && is_string($value) && trim($value) !== '') {
                    $phone = trim($value);
                } elseif ($mapsTo === 'client.email' && is_string($value) && trim($value) !== '') {
                    $email = trim($value);
                } elseif (str_starts_with($mapsTo, 'client.metadata.')) {
                    $path = substr($mapsTo, strlen('client.metadata.'));

                    if ($path !== '' && $value !== null && $value !== '') {
                        data_set($metadata, $path, $value);
                    }
                }
            }
        }

        if ($displayName === '' && is_string($fallbackSignerName) && trim($fallbackSignerName) !== '') {
            $displayName = trim($fallbackSignerName);
        }

        return [
            'displayName' => $displayName,
            'phone' => $phone,
            'email' => $email,
            'metadata' => $metadata === [] ? null : $metadata,
        ];
    }

    /**
     * @param  array<string, mixed>  $definition
     * @param  array<string, mixed>  $answers
     * @return list<array{key: string, title: string, items: list<array{key: string, label: string, displayValue: string}>}>
     */
    private static function buildAnswerSections(array $definition, array $answers): array
    {
        $seenKeys = [];
        $result = [];
        $sections = is_array($definition['sections'] ?? null) ? $definition['sections'] : [];

        foreach ($sections as $section) {
            if (! is_array($section) || ! is_array($section['fields'] ?? null)) {
                continue;
            }

            $items = [];

            foreach ($section['fields'] as $field) {
                if (! is_array($field) || ! is_string($field['key'] ?? null)) {
                    continue;
                }

                $key = $field['key'];
                $seenKeys[$key] = true;
                $label = is_string($field['label'] ?? null) ? $field['label'] : $key;
                $rawValue = $answers[$key] ?? null;
                $formatted = self::formatAnswerValue($rawValue, is_array($field['options'] ?? null) ? $field['options'] : []);

                if ($formatted !== null) {
                    $items[] = [
                        'key' => $key,
                        'label' => $label,
                        'displayValue' => $formatted,
                    ];
                }
            }

            if ($items !== []) {
                $result[] = [
                    'key' => is_string($section['key'] ?? null) ? $section['key'] : 'section-'.count($result),
                    'title' => is_string($section['title'] ?? null) ? $section['title'] : 'Responses',
                    'items' => $items,
                ];
            }
        }

        $unmappedItems = [];

        foreach ($answers as $key => $rawValue) {
            if (isset($seenKeys[$key])) {
                continue;
            }

            $formatted = self::formatAnswerValue($rawValue, []);

            if ($formatted !== null) {
                $unmappedItems[] = [
                    'key' => (string) $key,
                    'label' => ucfirst(str_replace('_', ' ', (string) $key)),
                    'displayValue' => $formatted,
                ];
            }
        }

        if ($unmappedItems !== []) {
            $result[] = [
                'key' => 'additional',
                'title' => 'Responses',
                'items' => $unmappedItems,
            ];
        }

        return $result;
    }

    /**
     * @param  array<int|string, mixed>  $options
     */
    private static function formatAnswerValue(mixed $value, array $options): ?string
    {
        if ($value === null) {
            return null;
        }

        if (is_bool($value)) {
            return $value ? 'Yes' : 'No';
        }

        $optionLabels = [];

        foreach ($options as $option) {
            if (is_array($option) && is_string($option['value'] ?? null) && is_string($option['label'] ?? null)) {
                $optionLabels[$option['value']] = $option['label'];
            }
        }

        if (is_array($value)) {
            $parts = [];

            foreach ($value as $entry) {
                if (is_scalar($entry)) {
                    $key = (string) $entry;
                    $parts[] = $optionLabels[$key] ?? $key;
                }
            }

            return $parts === [] ? null : implode(', ', $parts);
        }

        if (is_scalar($value)) {
            $text = trim((string) $value);

            if ($text === '') {
                return null;
            }

            return $optionLabels[$text] ?? $text;
        }

        return null;
    }
}
