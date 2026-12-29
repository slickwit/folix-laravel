<?php

namespace App\Services;

use App\Models\OutreachRecipient;
use App\Models\SuppressedEmail;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

final class OutreachRecipientParser
{
    /**
     * @var list<string>
     */
    private const HEADER_KEYWORDS = [
        'email',
        'e-mail',
        'business',
        'business_name',
        'clinic',
        'clinic_name',
        'name',
        'city',
        'location',
    ];

    /**
     * @return array{
     *     valid: list<array{email: string, business_name: string|null, city: string|null}>,
     *     duplicates: list<array{email: string, raw: string}>,
     *     invalid: list<array{raw: string, reason: string}>,
     *     suppressed: list<array{email: string, business_name: string|null, city: string|null}>,
     *     already_contacted: list<array{email: string, business_name: string|null, city: string|null}>,
     *     summary: array{
     *         total_lines: int,
     *         valid_count: int,
     *         duplicate_count: int,
     *         invalid_count: int,
     *         suppressed_count: int,
     *         already_contacted_count: int
     *     },
     *     csv_headers?: list<string>
     * }
     */
    public function parseRawText(string $rawText, bool $skipPreviouslyContacted = true): array
    {
        $normalized = str_replace(["\r\n", "\r"], "\n", $rawText);
        $lines = explode("\n", $normalized);
        $entries = [];
        $invalid = [];
        $totalLines = 0;

        foreach ($lines as $index => $rawLine) {
            $line = trim($rawLine);
            if ($line === '') {
                continue;
            }

            if ($index === 0 && $this->looksLikeHeaderLine($line)) {
                continue;
            }

            $totalLines++;
            $parsed = $this->parseSingleLine($line);

            if ($parsed === null) {
                $invalid[] = [
                    'raw' => Str::limit($line, 180),
                    'reason' => 'No valid email address found.',
                ];

                continue;
            }

            $entries[] = [
                'raw' => $line,
                'email' => $parsed['email'],
                'business_name' => $parsed['business_name'],
                'city' => $parsed['city'],
            ];
        }

        return $this->categorizeEntries($entries, $invalid, $totalLines, $skipPreviouslyContacted);
    }

    /**
     * @param  array{email_column?: int|null, business_name_column?: int|null, city_column?: int|null, has_header?: bool|null}  $options
     * @return array{
     *     valid: list<array{email: string, business_name: string|null, city: string|null}>,
     *     duplicates: list<array{email: string, raw: string}>,
     *     invalid: list<array{raw: string, reason: string}>,
     *     suppressed: list<array{email: string, business_name: string|null, city: string|null}>,
     *     already_contacted: list<array{email: string, business_name: string|null, city: string|null}>,
     *     summary: array{
     *         total_lines: int,
     *         valid_count: int,
     *         duplicate_count: int,
     *         invalid_count: int,
     *         suppressed_count: int,
     *         already_contacted_count: int
     *     },
     *     csv_headers: list<string>
     * }
     */
    public function parseCsvFile(
        UploadedFile $file,
        array $options = [],
        bool $skipPreviouslyContacted = true,
    ): array {
        $handle = fopen($file->getRealPath(), 'rb');
        if ($handle === false) {
            return [
                ...$this->categorizeEntries([], [['raw' => $file->getClientOriginalName(), 'reason' => 'Unable to read uploaded CSV file.']], 0, $skipPreviouslyContacted),
                'csv_headers' => [],
            ];
        }

        $rows = [];
        while (($row = fgetcsv($handle, 0, ',', '"', '\\')) !== false) {
            $cleanedRow = array_map(static fn (?string $cell): string => trim((string) $cell), $row);
            if (implode('', $cleanedRow) === '') {
                continue;
            }

            $rows[] = $cleanedRow;
        }
        fclose($handle);

        if ($rows === []) {
            return [
                ...$this->categorizeEntries([], [], 0, $skipPreviouslyContacted),
                'csv_headers' => [],
            ];
        }

        $firstRow = $rows[0];
        $hasHeader = $options['has_header'] ?? $this->rowLooksLikeHeader($firstRow);
        $csvHeaders = $hasHeader ? $firstRow : array_map(
            static fn (int $idx): string => 'Column '.($idx + 1),
            array_keys($firstRow),
        );

        $emailCol = $options['email_column'] ?? null;
        $businessCol = $options['business_name_column'] ?? null;
        $cityCol = $options['city_column'] ?? null;

        if ($emailCol === null) {
            $emailCol = $this->detectColumn($csvHeaders, ['email', 'e-mail', 'mail']);
        }
        if ($emailCol === null) {
            $emailCol = 0;
        }
        if ($businessCol === null && $hasHeader) {
            $businessCol = $this->detectColumn($csvHeaders, ['business', 'clinic', 'salon', 'company', 'shop', 'practice', 'name']);
        }
        if ($cityCol === null && $hasHeader) {
            $cityCol = $this->detectColumn($csvHeaders, ['city', 'location', 'municipality', 'town', 'province', 'area']);
        }

        $dataRows = $hasHeader ? array_slice($rows, 1) : $rows;
        $entries = [];
        $invalid = [];
        $totalLines = 0;

        foreach ($dataRows as $row) {
            $totalLines++;
            $rawJoined = Str::limit(implode(', ', $row), 180);
            $rawEmail = $row[$emailCol] ?? '';
            $email = $this->normalizeEmail($rawEmail);

            if ($email === null) {
                $invalid[] = [
                    'raw' => $rawJoined,
                    'reason' => 'Invalid email in selected email column.',
                ];

                continue;
            }

            $businessName = $businessCol !== null ? $this->cleanText($row[$businessCol] ?? null, 160) : null;
            $city = $cityCol !== null ? $this->cleanText($row[$cityCol] ?? null, 120) : null;

            $entries[] = [
                'raw' => $rawJoined,
                'email' => $email,
                'business_name' => $businessName,
                'city' => $city,
            ];
        }

        return [
            ...$this->categorizeEntries($entries, $invalid, $totalLines, $skipPreviouslyContacted),
            'csv_headers' => $csvHeaders,
        ];
    }

    /**
     * @return array{email: string, business_name: string|null, city: string|null}|null
     */
    private function parseSingleLine(string $line): ?array
    {
        // Support "Business Name <email@domain.com>" or "Business Name <email@domain.com>, City"
        if (preg_match('/^(.*?)<([^<>]+)>(.*)$/', $line, $matches) === 1) {
            $email = $this->normalizeEmail($matches[2]);
            if ($email === null) {
                return null;
            }

            $businessName = $this->cleanText(trim($matches[1], " \t\"',;"), 160);
            $cityPart = ltrim($matches[3], " \t,;|-");
            $city = $this->cleanText(trim($cityPart, " \t\"'"), 120);

            return [
                'email' => $email,
                'business_name' => $businessName,
                'city' => $city,
            ];
        }

        // Split on tab, semicolon, or comma
        $delimiter = str_contains($line, "\t")
            ? "\t"
            : (str_contains($line, ';') ? ';' : ',');

        $parts = array_map(static fn (?string $p): string => trim((string) $p), str_getcsv($line, $delimiter, '"', '\\'));

        $email = $this->normalizeEmail($parts[0]);
        if ($email !== null) {
            return [
                'email' => $email,
                'business_name' => $this->cleanText($parts[1] ?? null, 160),
                'city' => $this->cleanText($parts[2] ?? null, 120),
            ];
        }

        // Fallback: if email is in column 2 or 3 (e.g. "Clinic Name, email@domain.com, Davao")
        foreach ($parts as $idx => $part) {
            $candidate = $this->normalizeEmail($part);
            if ($candidate !== null) {
                $remaining = [];
                foreach ($parts as $otherIdx => $otherPart) {
                    if ($otherIdx !== $idx) {
                        $remaining[] = $otherPart;
                    }
                }

                return [
                    'email' => $candidate,
                    'business_name' => $this->cleanText($remaining[0] ?? null, 160),
                    'city' => $this->cleanText($remaining[1] ?? null, 120),
                ];
            }
        }

        return null;
    }

    /**
     * @param  list<array{raw: string, email: string, business_name: string|null, city: string|null}>  $entries
     * @param  list<array{raw: string, reason: string}>  $invalid
     * @return array{
     *     valid: list<array{email: string, business_name: string|null, city: string|null}>,
     *     duplicates: list<array{email: string, raw: string}>,
     *     invalid: list<array{raw: string, reason: string}>,
     *     suppressed: list<array{email: string, business_name: string|null, city: string|null}>,
     *     already_contacted: list<array{email: string, business_name: string|null, city: string|null}>,
     *     summary: array{
     *         total_lines: int,
     *         valid_count: int,
     *         duplicate_count: int,
     *         invalid_count: int,
     *         suppressed_count: int,
     *         already_contacted_count: int
     *     }
     * }
     */
    private function categorizeEntries(
        array $entries,
        array $invalid,
        int $totalLines,
        bool $skipPreviouslyContacted,
    ): array {
        $seen = [];
        $deduped = [];
        $duplicates = [];

        foreach ($entries as $entry) {
            $email = $entry['email'];
            if (isset($seen[$email])) {
                $duplicates[] = [
                    'email' => $email,
                    'raw' => Str::limit($entry['raw'], 180),
                ];

                continue;
            }

            $seen[$email] = true;
            $deduped[] = $entry;
        }

        $emails = array_column($deduped, 'email');
        $suppressedLookup = [];
        $contactedLookup = [];

        if ($emails !== []) {
            foreach (array_chunk($emails, 500) as $chunk) {
                $suppressedRows = SuppressedEmail::query()
                    ->whereIn('email', $chunk)
                    ->pluck('email')
                    ->all();
                foreach ($suppressedRows as $suppressedEmail) {
                    $suppressedLookup[Str::lower(trim($suppressedEmail))] = true;
                }

                if ($skipPreviouslyContacted) {
                    $sentRows = OutreachRecipient::query()
                        ->whereIn('email', $chunk)
                        ->where('status', OutreachRecipient::STATUS_SENT)
                        ->distinct()
                        ->pluck('email')
                        ->all();
                    foreach ($sentRows as $sentEmail) {
                        $contactedLookup[Str::lower(trim($sentEmail))] = true;
                    }
                }
            }
        }

        $valid = [];
        $suppressed = [];
        $alreadyContacted = [];

        foreach ($deduped as $entry) {
            $item = [
                'email' => $entry['email'],
                'business_name' => $entry['business_name'],
                'city' => $entry['city'],
            ];

            if (isset($suppressedLookup[$entry['email']])) {
                $suppressed[] = $item;

                continue;
            }

            if ($skipPreviouslyContacted && isset($contactedLookup[$entry['email']])) {
                $alreadyContacted[] = $item;

                continue;
            }

            $valid[] = $item;
        }

        return [
            'valid' => $valid,
            'duplicates' => $duplicates,
            'invalid' => $invalid,
            'suppressed' => $suppressed,
            'already_contacted' => $alreadyContacted,
            'summary' => [
                'total_lines' => $totalLines,
                'valid_count' => count($valid),
                'duplicate_count' => count($duplicates),
                'invalid_count' => count($invalid),
                'suppressed_count' => count($suppressed),
                'already_contacted_count' => count($alreadyContacted),
            ],
        ];
    }

    private function normalizeEmail(string $candidate): ?string
    {
        $cleaned = Str::lower(trim($candidate, " \t\n\r\0\x0B\"'<>"));
        if ($cleaned === '' || strlen($cleaned) > 190) {
            return null;
        }

        if (str_contains($cleaned, "\r") || str_contains($cleaned, "\n")) {
            return null;
        }

        if (filter_var($cleaned, FILTER_VALIDATE_EMAIL) === false) {
            return null;
        }

        return $cleaned;
    }

    private function cleanText(?string $value, int $maxLength): ?string
    {
        if ($value === null) {
            return null;
        }

        $cleaned = str_replace(["\r", "\n", "\0"], ' ', $value);
        $cleaned = trim((string) preg_replace('/\s+/', ' ', $cleaned));

        if ($cleaned === '') {
            return null;
        }

        return Str::limit($cleaned, $maxLength, '');
    }

    private function looksLikeHeaderLine(string $line): bool
    {
        if (str_contains($line, '@')) {
            return false;
        }

        $delimiter = str_contains($line, "\t")
            ? "\t"
            : (str_contains($line, ';') ? ';' : ',');

        $parts = array_map(
            static fn (?string $cell): string => Str::lower(trim((string) $cell)),
            str_getcsv($line, $delimiter, '"', '\\'),
        );

        return $this->rowLooksLikeHeader($parts);
    }

    /**
     * @param  list<string>  $cells
     */
    private function rowLooksLikeHeader(array $cells): bool
    {
        foreach ($cells as $cell) {
            if (str_contains($cell, '@')) {
                return false;
            }
        }

        $matches = 0;
        foreach ($cells as $cell) {
            $normalized = Str::lower(trim($cell));
            if (in_array($normalized, self::HEADER_KEYWORDS, true)) {
                $matches++;
            }
        }

        return $matches >= 1;
    }

    /**
     * @param  list<string>  $headers
     * @param  list<string>  $needles
     */
    private function detectColumn(array $headers, array $needles): ?int
    {
        foreach ($headers as $index => $header) {
            $lower = Str::lower(trim($header));
            foreach ($needles as $needle) {
                if (str_contains($lower, $needle)) {
                    return $index;
                }
            }
        }

        return null;
    }
}
