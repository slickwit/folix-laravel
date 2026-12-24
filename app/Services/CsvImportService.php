<?php

namespace App\Services;

use App\Models\Client;
use App\Models\Organization;
use App\Models\ServiceCatalogItem;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\PaymentPresenter;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class CsvImportService
{
    public const MAX_FILE_KB = 2048;

    public const MAX_ROWS = 1000;

    public const PREVIEW_LIMIT = 50;

    /**
     * @param  list<string>  $headers
     * @param  list<list<string>>  $exampleRows
     */
    public function streamTemplate(string $filename, array $headers, array $exampleRows): StreamedResponse
    {
        return response()->streamDownload(function () use ($headers, $exampleRows): void {
            $output = fopen('php://output', 'w');
            if ($output === false) {
                return;
            }

            fputcsv($output, $headers);
            foreach ($exampleRows as $row) {
                fputcsv($output, $row);
            }

            fclose($output);
        }, $filename, [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }

    /**
     * @return array{valid_count: int, duplicate_count: int, error_count: int, total_rows: int, rows: list<array<string, mixed>>}
     */
    public function previewClients(UploadedFile $file, Organization $organization): array
    {
        $parsed = $this->parseCsv($file, ['display_name']);
        $evaluated = $this->evaluateClientRows($parsed['rows'], $organization);

        return $this->buildPreviewPayload($evaluated);
    }

    /**
     * @return array{imported_count: int, skipped_count: int, error_count: int}
     */
    public function importClients(
        UploadedFile $file,
        Organization $organization,
        bool $skipDuplicates = true,
        ?User $actor = null,
    ): array {
        $parsed = $this->parseCsv($file, ['display_name']);
        $evaluated = $this->evaluateClientRows($parsed['rows'], $organization);

        $importedCount = 0;
        $skippedCount = 0;
        $errorCount = 0;

        DB::transaction(function () use ($evaluated, $skipDuplicates, &$importedCount, &$skippedCount, &$errorCount): void {
            foreach ($evaluated as $row) {
                if ($row['status'] === 'error') {
                    $errorCount++;

                    continue;
                }

                if ($row['status'] === 'duplicate' && $skipDuplicates) {
                    $skippedCount++;

                    continue;
                }

                $notes = trim((string) ($row['data']['notes'] ?? ''));

                Client::query()->create([
                    'display_name' => $row['data']['display_name'],
                    'phone' => $row['data']['phone'] !== '' ? $row['data']['phone'] : null,
                    'email' => $row['data']['email'] !== '' ? $row['data']['email'] : null,
                    'metadata' => $notes !== '' ? ['notes' => $notes] : null,
                ]);

                $importedCount++;
            }
        });

        AuditLog::record(
            'clients',
            'csv_imported',
            "Imported {$importedCount} client(s) from CSV ({$skippedCount} skipped).",
            null,
            [
                'imported_count' => $importedCount,
                'skipped_count' => $skippedCount,
                'error_count' => $errorCount,
            ],
            causer: $actor,
        );

        return [
            'imported_count' => $importedCount,
            'skipped_count' => $skippedCount,
            'error_count' => $errorCount,
        ];
    }

    /**
     * @return array{valid_count: int, duplicate_count: int, error_count: int, total_rows: int, rows: list<array<string, mixed>>}
     */
    public function previewServiceCatalog(UploadedFile $file, Organization $organization): array
    {
        $parsed = $this->parseCsv($file, ['name']);
        $evaluated = $this->evaluateServiceCatalogRows($parsed['rows'], $organization);

        return $this->buildPreviewPayload($evaluated);
    }

    /**
     * @return array{imported_count: int, skipped_count: int, error_count: int}
     */
    public function importServiceCatalog(
        UploadedFile $file,
        Organization $organization,
        bool $skipDuplicates = true,
        ?User $actor = null,
    ): array {
        $parsed = $this->parseCsv($file, ['name']);
        $evaluated = $this->evaluateServiceCatalogRows($parsed['rows'], $organization);

        $importedCount = 0;
        $skippedCount = 0;
        $errorCount = 0;

        DB::transaction(function () use ($evaluated, $skipDuplicates, &$importedCount, &$skippedCount, &$errorCount): void {
            foreach ($evaluated as $row) {
                if ($row['status'] === 'error') {
                    $errorCount++;

                    continue;
                }

                if ($row['status'] === 'duplicate' && $skipDuplicates) {
                    $skippedCount++;

                    continue;
                }

                ServiceCatalogItem::query()->create([
                    'name' => $row['data']['name'],
                    'category' => $row['data']['category'] !== '' ? $row['data']['category'] : null,
                    'default_price_minor' => $row['data']['default_price_minor'],
                    'default_duration_minutes' => $row['data']['default_duration_minutes'],
                    'description' => $row['data']['description'] !== '' ? $row['data']['description'] : null,
                    'default_summary' => $row['data']['default_summary'] !== '' ? $row['data']['default_summary'] : null,
                    'default_detailed_notes' => $row['data']['default_detailed_notes'] !== '' ? $row['data']['default_detailed_notes'] : null,
                    'default_follow_up_days' => $row['data']['default_follow_up_days'],
                    'default_follow_up_note' => $row['data']['default_follow_up_note'] !== '' ? $row['data']['default_follow_up_note'] : null,
                    'is_active' => true,
                ]);

                $importedCount++;
            }
        });

        AuditLog::record(
            'service_catalog',
            'csv_imported',
            "Imported {$importedCount} service catalog item(s) from CSV ({$skippedCount} skipped).",
            null,
            [
                'imported_count' => $importedCount,
                'skipped_count' => $skippedCount,
                'error_count' => $errorCount,
            ],
            causer: $actor,
        );

        return [
            'imported_count' => $importedCount,
            'skipped_count' => $skippedCount,
            'error_count' => $errorCount,
        ];
    }

    /**
     * @param  list<string>  $requiredHeaders
     * @return array{headers: list<string>, rows: list<array{row_number: int, values: array<string, string>}>}
     */
    private function parseCsv(UploadedFile $file, array $requiredHeaders): array
    {
        $path = $file->getRealPath();
        if ($path === false || ! is_readable($path)) {
            abort(422, 'Could not read the uploaded CSV file.');
        }

        $handle = fopen($path, 'r');
        if ($handle === false) {
            abort(422, 'Could not open the uploaded CSV file.');
        }

        try {
            $rawHeaders = fgetcsv($handle);
            if ($rawHeaders === false || $rawHeaders === [null]) {
                abort(422, 'The uploaded CSV file is empty.');
            }

            $headers = [];
            foreach ($rawHeaders as $index => $header) {
                $cleaned = (string) ($header ?? '');
                if ($index === 0) {
                    $cleaned = (string) preg_replace('/^\xEF\xBB\xBF/', '', $cleaned);
                }
                $headers[] = strtolower(trim($cleaned));
            }

            foreach ($requiredHeaders as $required) {
                if (! in_array($required, $headers, true)) {
                    abort(422, "Missing required CSV column: {$required}.");
                }
            }

            $rows = [];
            $rowNumber = 1;

            while (($rawRow = fgetcsv($handle)) !== false) {
                $rowNumber++;

                $isBlank = true;
                foreach ($rawRow as $cell) {
                    if (trim((string) ($cell ?? '')) !== '') {
                        $isBlank = false;
                        break;
                    }
                }
                if ($isBlank) {
                    continue;
                }

                if (count($rows) >= self::MAX_ROWS) {
                    abort(422, 'CSV exceeds the maximum limit of '.number_format(self::MAX_ROWS).' rows per upload.');
                }

                $values = [];
                foreach ($headers as $index => $header) {
                    if ($header === '') {
                        continue;
                    }
                    $values[$header] = trim((string) ($rawRow[$index] ?? ''));
                }

                $rows[] = [
                    'row_number' => $rowNumber,
                    'values' => $values,
                ];
            }

            return [
                'headers' => $headers,
                'rows' => $rows,
            ];
        } finally {
            fclose($handle);
        }
    }

    /**
     * @param  list<array{row_number: int, values: array<string, string>}>  $rows
     * @return list<array<string, mixed>>
     */
    private function evaluateClientRows(array $rows, Organization $organization): array
    {
        $existingPhones = [];
        $existingNameEmails = [];

        Client::query()
            ->where('organization_id', $organization->id)
            ->get(['display_name', 'phone', 'email'])
            ->each(function (Client $client) use (&$existingPhones, &$existingNameEmails): void {
                $phoneKey = $this->normalizePhoneKey($client->phone);
                if ($phoneKey !== null) {
                    $existingPhones[$phoneKey] = true;
                }

                if ($client->email !== null && trim($client->email) !== '') {
                    $existingNameEmails[$this->nameEmailKey($client->display_name, $client->email)] = true;
                }
            });

        $evaluated = [];

        foreach ($rows as $row) {
            $values = $row['values'];
            $displayName = trim($values['display_name'] ?? '');
            $rawPhone = trim($values['phone'] ?? '');
            $phone = $this->formatPhPhone($rawPhone);
            $email = trim($values['email'] ?? '');
            $notes = trim($values['notes'] ?? '');

            $errors = [];

            if ($displayName === '') {
                $errors[] = 'display_name is required.';
            } elseif (mb_strlen($displayName) > 255) {
                $errors[] = 'display_name must not exceed 255 characters.';
            }

            if ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
                $errors[] = 'Invalid email address.';
            }

            if (mb_strlen($phone) > 40) {
                $errors[] = 'phone must not exceed 40 characters.';
            }

            if ($errors !== []) {
                $evaluated[] = [
                    'row_number' => $row['row_number'],
                    'status' => 'error',
                    'data' => [
                        'display_name' => $displayName,
                        'phone' => $phone,
                        'email' => $email,
                        'notes' => $notes,
                    ],
                    'message' => implode(' ', $errors),
                ];

                continue;
            }

            $phoneKey = $this->normalizePhoneKey($phone);
            $nameEmailKey = $email !== '' ? $this->nameEmailKey($displayName, $email) : null;
            $duplicateReason = null;

            if ($phoneKey !== null && isset($existingPhones[$phoneKey])) {
                $duplicateReason = 'Matches existing phone number.';
            } elseif ($nameEmailKey !== null && isset($existingNameEmails[$nameEmailKey])) {
                $duplicateReason = 'Matches existing name and email.';
            }

            if ($phoneKey !== null) {
                $existingPhones[$phoneKey] = true;
            }
            if ($nameEmailKey !== null) {
                $existingNameEmails[$nameEmailKey] = true;
            }

            $evaluated[] = [
                'row_number' => $row['row_number'],
                'status' => $duplicateReason !== null ? 'duplicate' : 'valid',
                'data' => [
                    'display_name' => $displayName,
                    'phone' => $phone,
                    'email' => $email,
                    'notes' => $notes,
                ],
                'message' => $duplicateReason,
            ];
        }

        return $evaluated;
    }

    /**
     * @param  list<array{row_number: int, values: array<string, string>}>  $rows
     * @return list<array<string, mixed>>
     */
    private function evaluateServiceCatalogRows(array $rows, Organization $organization): array
    {
        $existingNames = [];

        ServiceCatalogItem::query()
            ->where('organization_id', $organization->id)
            ->pluck('name')
            ->each(function (string $name) use (&$existingNames): void {
                $existingNames[mb_strtolower(trim($name))] = true;
            });

        $evaluated = [];

        foreach ($rows as $row) {
            $values = $row['values'];
            $name = trim($values['name'] ?? '');
            $category = trim($values['category'] ?? '');
            $rawPrice = trim($values['default_price'] ?? '');
            $rawDuration = trim($values['default_duration_minutes'] ?? '');
            $description = trim($values['description'] ?? '');
            $defaultSummary = trim($values['default_summary'] ?? '');
            $defaultDetailedNotes = trim($values['default_detailed_notes'] ?? '');
            $rawFollowUpDays = trim($values['default_follow_up_days'] ?? '');
            $defaultFollowUpNote = trim($values['default_follow_up_note'] ?? '');

            $errors = [];
            $priceMinor = 0;
            $durationMinutes = null;
            $followUpDays = null;

            if ($name === '') {
                $errors[] = 'name is required.';
            } elseif (mb_strlen($name) > 255) {
                $errors[] = 'name must not exceed 255 characters.';
            }

            if ($rawPrice !== '') {
                $cleanedPrice = str_replace([',', '₱', '$', ' '], '', $rawPrice);
                if (! is_numeric($cleanedPrice) || (float) $cleanedPrice < 0) {
                    $errors[] = 'default_price must be a number >= 0.';
                } else {
                    $priceMinor = PaymentPresenter::parseAmountMinor($cleanedPrice);
                }
            }

            if ($rawDuration !== '') {
                if (! ctype_digit($rawDuration) || (int) $rawDuration <= 0) {
                    $errors[] = 'default_duration_minutes must be a positive integer.';
                } else {
                    $durationMinutes = (int) $rawDuration;
                }
            }

            if ($rawFollowUpDays !== '') {
                if (! ctype_digit($rawFollowUpDays) || (int) $rawFollowUpDays < 1 || (int) $rawFollowUpDays > 730) {
                    $errors[] = 'default_follow_up_days must be an integer between 1 and 730.';
                } else {
                    $followUpDays = (int) $rawFollowUpDays;
                }
            }

            if ($errors !== []) {
                $evaluated[] = [
                    'row_number' => $row['row_number'],
                    'status' => 'error',
                    'data' => [
                        'name' => $name,
                        'category' => $category,
                        'default_price' => $rawPrice,
                        'default_price_minor' => $priceMinor,
                        'default_duration_minutes' => $durationMinutes,
                        'description' => $description,
                        'default_summary' => $defaultSummary,
                        'default_detailed_notes' => $defaultDetailedNotes,
                        'default_follow_up_days' => $followUpDays,
                        'default_follow_up_note' => $defaultFollowUpNote,
                    ],
                    'message' => implode(' ', $errors),
                ];

                continue;
            }

            $nameKey = mb_strtolower($name);
            $isDuplicate = isset($existingNames[$nameKey]);
            $existingNames[$nameKey] = true;

            $evaluated[] = [
                'row_number' => $row['row_number'],
                'status' => $isDuplicate ? 'duplicate' : 'valid',
                'data' => [
                    'name' => $name,
                    'category' => $category,
                    'default_price' => number_format($priceMinor / 100, 2, '.', ''),
                    'default_price_minor' => $priceMinor,
                    'default_duration_minutes' => $durationMinutes,
                    'description' => $description,
                    'default_summary' => $defaultSummary,
                    'default_detailed_notes' => $defaultDetailedNotes,
                    'default_follow_up_days' => $followUpDays,
                    'default_follow_up_note' => $defaultFollowUpNote,
                ],
                'message' => $isDuplicate ? 'Matches existing catalog service name.' : null,
            ];
        }

        return $evaluated;
    }

    /**
     * @param  list<array<string, mixed>>  $evaluated
     * @return array{valid_count: int, duplicate_count: int, error_count: int, total_rows: int, rows: list<array<string, mixed>>}
     */
    private function buildPreviewPayload(array $evaluated): array
    {
        $validCount = 0;
        $duplicateCount = 0;
        $errorCount = 0;

        foreach ($evaluated as $row) {
            match ($row['status']) {
                'valid' => $validCount++,
                'duplicate' => $duplicateCount++,
                default => $errorCount++,
            };
        }

        return [
            'valid_count' => $validCount,
            'duplicate_count' => $duplicateCount,
            'error_count' => $errorCount,
            'total_rows' => count($evaluated),
            'rows' => array_slice($evaluated, 0, self::PREVIEW_LIMIT),
        ];
    }

    private function formatPhPhone(string $raw): string
    {
        $trimmed = trim($raw);
        if ($trimmed === '') {
            return '';
        }

        $digits = preg_replace('/\D+/', '', $trimmed) ?? '';

        if (strlen($digits) === 11 && str_starts_with($digits, '09')) {
            $local = substr($digits, 1);

            return '+63 '.substr($local, 0, 3).' '.substr($local, 3, 3).' '.substr($local, 6, 4);
        }

        if (strlen($digits) === 12 && str_starts_with($digits, '639')) {
            $local = substr($digits, 2);

            return '+63 '.substr($local, 0, 3).' '.substr($local, 3, 3).' '.substr($local, 6, 4);
        }

        return $trimmed;
    }

    private function normalizePhoneKey(?string $phone): ?string
    {
        if ($phone === null || trim($phone) === '') {
            return null;
        }

        $digits = preg_replace('/\D+/', '', $phone) ?? '';
        if (strlen($digits) < 7) {
            return null;
        }

        if (strlen($digits) === 12 && str_starts_with($digits, '639')) {
            return substr($digits, 2);
        }

        if (strlen($digits) === 11 && str_starts_with($digits, '09')) {
            return substr($digits, 1);
        }

        return $digits;
    }

    private function nameEmailKey(string $name, string $email): string
    {
        return mb_strtolower(trim($name)).'|'.mb_strtolower(trim($email));
    }
}
