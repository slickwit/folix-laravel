<?php

namespace App\Support;

use App\Models\Organization;
use Illuminate\Http\Request;

class TablePagination
{
    public const PRINT_CAP = 500;

    public static function resolvePerPage(Request $request, int $default = 10): int
    {
        $raw = $request->query('per_page');

        if ($raw === null || $raw === '' || ! is_numeric($raw)) {
            return $default;
        }

        $value = (int) $raw;

        return max(10, min(100, $value));
    }

    /**
     * @return list<string>
     */
    public static function parseSelectedIds(Request $request): array
    {
        $raw = $request->query('ids');

        if (is_string($raw)) {
            $items = explode(',', $raw);
        } elseif (is_array($raw)) {
            $items = array_map(static fn (mixed $item): string => is_scalar($item) ? (string) $item : '', $raw);
        } else {
            return [];
        }

        $cleaned = array_values(array_unique(array_filter(
            array_map('trim', $items),
            static fn (string $id): bool => $id !== '',
        )));

        return array_slice($cleaned, 0, self::PRINT_CAP);
    }

    /**
     * @param  list<array{key: string, label: string, align?: 'left'|'right'}>  $columns
     * @param  array<int, array<string, string|null>>  $rows
     * @param  list<array{label: string, value: string}>  $activeFilters
     * @return array<string, mixed>
     */
    public static function buildPrintProps(
        Organization $organization,
        string $title,
        array $columns,
        array $rows,
        array $activeFilters,
        string $backUrl,
        bool $truncated = false,
    ): array {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $metadata = $organization->metadata ?? [];
        $organization->loadMissing('media');

        return [
            'organization' => [
                'name' => $organization->name,
                'slogan' => $organization->slogan,
                'contactEmail' => $organization->contact_email,
                'displaySettings' => $organization->resolvedDisplaySettings(),
                'logoUrl' => $organization->logoUrl(),
                'address' => $organization->resolvedAddress(),
                'phone' => $organization->resolvedPhone(),
            ],
            'title' => $title,
            'generatedAt' => now()->setTimezone($timezone)->format('M j, Y, g:i A').' ('.$timezone.')',
            'columns' => $columns,
            'rows' => $rows,
            'activeFilters' => $activeFilters,
            'totalCount' => count($rows),
            'truncated' => $truncated,
            'printCap' => self::PRINT_CAP,
            'backUrl' => $backUrl,
        ];
    }
}
