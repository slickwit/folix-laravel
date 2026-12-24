<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Support\AuditLog;
use App\Support\FinancialReportBuilder;
use App\Support\WorkspaceOrganization;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ReportController extends Controller
{
    public function index(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewReports', $organization);

        $validated = $this->validateParams($request);
        $report = FinancialReportBuilder::build($organization, $validated);

        return Inertia::render('workspace/reports/index', [
            'report' => $report,
        ]);
    }

    public function print(Request $request, WorkspaceOrganization $workspace): Response
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewReports', $organization);

        $validated = $this->validateParams($request);
        $report = FinancialReportBuilder::build($organization, $validated);

        AuditLog::record(
            'payments',
            'report_printed',
            "Opened print close-out report ({$report['filters']['date_from']} to {$report['filters']['date_to']}).",
            $organization,
            [
                'preset' => $report['filters']['preset'],
                'date_from' => $report['filters']['date_from'],
                'date_to' => $report['filters']['date_to'],
                'format' => 'print',
            ],
        );

        $metadata = is_array($organization->metadata) ? $organization->metadata : [];

        $user = $request->user();

        return Inertia::render('workspace/print/financial-report', [
            'organization' => [
                'name' => $organization->name,
                'slogan' => $organization->slogan,
                'contactEmail' => $organization->contact_email,
                'displaySettings' => $organization->resolvedDisplaySettings(),
                'logoUrl' => $organization->logoUrl(),
                'address' => $organization->resolvedAddress(),
                'phone' => $organization->resolvedPhone(),
                'labels' => WorkspaceOrganization::labelsFor($organization),
            ],
            'preparedByName' => $user !== null ? $user->name : 'System',
            'report' => $report,
            'backUrl' => route('workspace.reports.index', array_filter([
                'preset' => $report['filters']['preset'],
                'date_from' => $report['filters']['preset'] === 'custom' ? $report['filters']['date_from'] : null,
                'date_to' => $report['filters']['preset'] === 'custom' ? $report['filters']['date_to'] : null,
            ])),
        ]);
    }

    public function export(Request $request, WorkspaceOrganization $workspace): StreamedResponse
    {
        $organization = $workspace->requireModel();
        Gate::authorize('viewReports', $organization);

        $validated = $this->validateParams($request);
        $report = FinancialReportBuilder::build($organization, $validated);
        $labels = WorkspaceOrganization::labelsFor($organization);

        AuditLog::record(
            'payments',
            'report_exported',
            "Exported financial summary CSV ({$report['filters']['date_from']} to {$report['filters']['date_to']}).",
            $organization,
            [
                'preset' => $report['filters']['preset'],
                'date_from' => $report['filters']['date_from'],
                'date_to' => $report['filters']['date_to'],
                'format' => 'csv',
            ],
        );

        $dateFrom = $report['filters']['date_from'];
        $dateTo = $report['filters']['date_to'];
        $filename = $dateFrom === $dateTo
            ? sprintf('financial-report-%s.csv', $dateFrom)
            : sprintf('financial-report-%s-to-%s.csv', $dateFrom, $dateTo);

        return response()->streamDownload(
            function () use ($organization, $report, $labels): void {
                $handle = fopen('php://output', 'w');
                if ($handle === false) {
                    return;
                }

                // UTF-8 BOM for clean ₱ & Filipino character rendering in Excel.
                fwrite($handle, "\xEF\xBB\xBF");

                $currency = $report['currency'];

                fputcsv($handle, [
                    self::sanitizeCsvCell($organization->name),
                    self::sanitizeCsvCell('Financial & End-of-Day Summary'),
                    self::sanitizeCsvCell("{$report['filters']['date_from']} to {$report['filters']['date_to']} ({$report['timezone']})"),
                ]);
                fputcsv($handle, []);

                // Section 1: Payment Method Breakdown
                fputcsv($handle, ['Payment Method Breakdown']);
                fputcsv($handle, ['Method', 'Confirmed Count', 'Confirmed Total', 'Pending Count', 'Pending Total', 'Share (%)']);
                foreach ($report['methodBreakdown'] as $row) {
                    fputcsv($handle, [
                        self::sanitizeCsvCell($row['label']),
                        (string) $row['confirmedCount'],
                        self::sanitizeCsvCell(self::formatMoney($row['confirmedTotalMinor'], $currency)),
                        (string) $row['pendingCount'],
                        self::sanitizeCsvCell(self::formatMoney($row['pendingTotalMinor'], $currency)),
                        number_format($row['sharePercent'], 1).'%',
                    ]);
                }
                fputcsv($handle, []);

                // Section 2: Third-Party Payers (if any)
                if ($report['payerBreakdown'] !== []) {
                    fputcsv($handle, ['Third-Party Payers Summary']);
                    fputcsv($handle, ['Payer', 'Confirmed Count', 'Confirmed Total', 'Pending Count', 'Pending Total', 'Total']);
                    foreach ($report['payerBreakdown'] as $row) {
                        fputcsv($handle, [
                            self::sanitizeCsvCell($row['payerName']),
                            (string) $row['confirmedCount'],
                            self::sanitizeCsvCell(self::formatMoney($row['confirmedTotalMinor'], $currency)),
                            (string) $row['pendingCount'],
                            self::sanitizeCsvCell(self::formatMoney($row['pendingTotalMinor'], $currency)),
                            self::sanitizeCsvCell(self::formatMoney($row['totalMinor'], $currency)),
                        ]);
                    }
                    fputcsv($handle, []);
                }

                // Section 3: Daily Breakdown
                fputcsv($handle, ['Daily Breakdown']);
                fputcsv($handle, ['Date', $labels['serviceRecords'], 'Confirmed Count', 'Confirmed Total', 'Pending Total', 'Voided Count']);
                foreach ($report['dailyBreakdown'] as $day) {
                    fputcsv($handle, [
                        self::sanitizeCsvCell($day['date']),
                        (string) $day['visitsCount'],
                        (string) $day['confirmedCount'],
                        self::sanitizeCsvCell(self::formatMoney($day['confirmedTotalMinor'], $currency)),
                        self::sanitizeCsvCell(self::formatMoney($day['pendingTotalMinor'], $currency)),
                        (string) $day['voidedCount'],
                    ]);
                }
                fputcsv($handle, [
                    'Total',
                    (string) $report['summary']['serviceRecordsCount'],
                    (string) $report['summary']['confirmedCount'],
                    self::sanitizeCsvCell(self::formatMoney($report['summary']['confirmedTotalMinor'], $currency)),
                    self::sanitizeCsvCell(self::formatMoney($report['summary']['pendingTotalMinor'], $currency)),
                    (string) $report['summary']['voidedCount'],
                ]);

                fclose($handle);
            },
            $filename,
            [
                'Content-Type' => 'text/csv; charset=UTF-8',
            ],
        );
    }

    /**
     * @return array{preset?: ?string, date_from?: ?string, date_to?: ?string}
     */
    private function validateParams(Request $request): array
    {
        /** @var array{preset?: ?string, date_from?: ?string, date_to?: ?string} */
        return $request->validate([
            'preset' => ['nullable', Rule::in(FinancialReportBuilder::PRESETS)],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
        ]);
    }

    private static function formatMoney(int $amountMinor, string $currency): string
    {
        $prefix = $currency === 'PHP' ? '₱' : $currency.' ';

        return $prefix.number_format($amountMinor / 100, 2, '.', '');
    }

    private static function sanitizeCsvCell(?string $value): string
    {
        $str = $value ?? '';

        if ($str !== '' && preg_match('/^[=+\-@\t\r]/', $str) === 1) {
            return "'".$str;
        }

        return $str;
    }
}
