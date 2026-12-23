<?php

namespace App\Http\Controllers\Workspace;

use App\Http\Controllers\Controller;
use App\Models\Payment;
use App\Support\AuditLog;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PaymentExportController extends Controller
{
    public function export(Request $request, WorkspaceOrganization $workspace): StreamedResponse
    {
        $organization = $workspace->requireModel();

        Gate::authorize('export', [Payment::class, $organization]);

        $validated = $request->validate([
            'all_time' => ['nullable', 'boolean'],
            'date_from' => ['nullable', 'date_format:Y-m-d'],
            'date_to' => ['nullable', 'date_format:Y-m-d'],
            'status' => ['nullable', Rule::in([
                'all',
                Payment::STATUS_CONFIRMED,
                Payment::STATUS_PENDING,
                Payment::STATUS_VOIDED,
            ])],
            'method' => ['nullable', 'string', 'max:40'],
        ]);

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $todayLocal = CarbonImmutable::now($timezone)->format('Y-m-d');
        $isAllTime = $request->boolean('all_time')
            && ! $request->filled('date_from')
            && ! $request->filled('date_to');

        $statusFilter = $validated['status'] ?? 'all';
        $methodFilter = is_string($validated['method'] ?? null) && $validated['method'] !== ''
            ? $validated['method']
            : 'all';
        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);

        $query = Payment::query()
            ->with([
                'client:id,display_name',
                'serviceRecord:id,title',
                'replacement:id,replaces_payment_id',
            ]);

        $dateFromStr = '';
        $dateToStr = '';

        if (! $isAllTime) {
            $dateFromStr = $validated['date_from'] ?? $todayLocal;
            $dateToStr = $validated['date_to'] ?? $todayLocal;

            if ($dateFromStr > $dateToStr) {
                [$dateFromStr, $dateToStr] = [$dateToStr, $dateFromStr];
            }

            $startLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateFromStr, $timezone);
            $endLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateToStr, $timezone);
            $startUtc = $startLocal !== null ? $startLocal->startOfDay()->utc() : CarbonImmutable::now($timezone)->startOfDay()->utc();
            $endUtc = $endLocal !== null ? $endLocal->endOfDay()->utc() : CarbonImmutable::now($timezone)->endOfDay()->utc();

            $query->where(function (Builder $q) use ($startUtc, $endUtc): void {
                $q->whereBetween('paid_at', [$startUtc, $endUtc])
                    ->orWhere(function (Builder $q2) use ($startUtc, $endUtc): void {
                        $q2->whereNull('paid_at')
                            ->whereBetween('created_at', [$startUtc, $endUtc]);
                    });
            });
        }

        if ($statusFilter !== 'all') {
            $query->where('status', $statusFilter);
        }

        if ($methodFilter !== 'all') {
            $query->where('method', $methodFilter);
        }

        $payments = $query
            ->orderByRaw('COALESCE(paid_at, created_at) asc')
            ->get();

        $auditDescription = $isAllTime
            ? "Exported {$payments->count()} payment rows to CSV (all time)."
            : "Exported {$payments->count()} payment rows to CSV ({$dateFromStr} to {$dateToStr}).";

        AuditLog::record(
            'payments',
            'exported',
            $auditDescription,
            $organization,
            [
                'date_from' => $isAllTime ? 'all_time' : $dateFromStr,
                'date_to' => $isAllTime ? 'all_time' : $dateToStr,
                'status' => $statusFilter,
                'method' => $methodFilter,
                'row_count' => $payments->count(),
            ],
        );

        $filename = $isAllTime
            ? 'payments-all-time.csv'
            : ($dateFromStr === $dateToStr
                ? sprintf('payments-%s.csv', $dateFromStr)
                : sprintf('payments-%s-to-%s.csv', $dateFromStr, $dateToStr));

        return response()->streamDownload(
            function () use ($payments, $timezone, $methodLabels): void {
                $handle = fopen('php://output', 'w');

                if ($handle === false) {
                    return;
                }

                // UTF-8 BOM so Excel opens ₱ and Filipino characters cleanly.
                fwrite($handle, "\xEF\xBB\xBF");

                fputcsv($handle, [
                    "Date/Time ({$timezone})",
                    'Client Name',
                    'Service Summary',
                    'Amount',
                    'Method',
                    'Payer',
                    'Status',
                    'Reference / Replaced By',
                ]);

                foreach ($payments as $payment) {
                    $timestamp = $payment->paid_at ?? $payment->created_at;
                    $formattedTime = $timestamp !== null
                        ? $timestamp->setTimezone($timezone)->format('Y-m-d H:i:s')
                        : '';

                    $currencyPrefix = $payment->currency === 'PHP' ? '₱' : $payment->currency.' ';
                    $amount = $currencyPrefix.number_format($payment->amount_minor / 100, 2, '.', '');

                    $methodLabel = $methodLabels[$payment->method]
                        ?? ucfirst(str_replace('_', ' ', $payment->method));

                    $payer = $payment->payer_name
                        ?? ($payment->payer_type !== null ? ucfirst($payment->payer_type) : '');

                    $refParts = [];
                    if ($payment->provider_reference !== null && $payment->provider_reference !== '') {
                        $refParts[] = $payment->provider_reference;
                    }
                    if ($payment->replacement !== null) {
                        $refParts[] = 'Replaced by #'.$payment->replacement->id;
                    } elseif ($payment->replaces_payment_id !== null) {
                        $refParts[] = 'Replaces #'.$payment->replaces_payment_id;
                    }

                    fputcsv($handle, [
                        self::sanitizeCsvCell($formattedTime),
                        self::sanitizeCsvCell($payment->client->display_name),
                        self::sanitizeCsvCell($payment->serviceRecord !== null ? $payment->serviceRecord->title : ''),
                        self::sanitizeCsvCell($amount),
                        self::sanitizeCsvCell($methodLabel),
                        self::sanitizeCsvCell($payer),
                        self::sanitizeCsvCell(ucfirst($payment->status)),
                        self::sanitizeCsvCell(implode(' | ', $refParts)),
                    ]);
                }

                fclose($handle);
            },
            $filename,
            [
                'Content-Type' => 'text/csv; charset=UTF-8',
            ],
        );
    }

    /**
     * Neutralize spreadsheet formula injection by prefixing dangerous leading characters.
     */
    private static function sanitizeCsvCell(?string $value): string
    {
        $str = $value ?? '';

        if ($str !== '' && preg_match('/^[=+\-@\t\r]/', $str) === 1) {
            return "'".$str;
        }

        return $str;
    }
}
