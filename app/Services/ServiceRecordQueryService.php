<?php

namespace App\Services;

use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\TablePagination;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/**
 * Shared query, billing-status filtering, aggregation, and serialization for workspace Service Records.
 */
final class ServiceRecordQueryService
{
    /**
     * @var list<string>
     */
    public const FOLLOW_UP_FILTERS = ['all', 'open', 'completed', 'none'];

    /**
     * @var list<string>
     */
    public const BILLING_STATUS_FILTERS = ['all', 'paid', 'partial', 'unpaid'];

    /**
     * @param  array{search: string, date_from: string, date_to: string, follow_up: string, billing_status: string, provider: string}  $filters
     * @return array<string, mixed>
     */
    public function buildIndexPayload(Organization $organization, array $filters, Request $request): array
    {
        $search = $filters['search'];
        $dateFrom = $filters['date_from'];
        $dateTo = $filters['date_to'];
        $followUp = $filters['follow_up'];
        $billingStatus = $filters['billing_status'];
        $provider = $filters['provider'];

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $perPage = TablePagination::resolvePerPage($request, 10);
        $nowLocal = CarbonImmutable::now($timezone);
        $todayLocal = $nowLocal->format('Y-m-d');
        $currency = $organization->default_currency ?? 'PHP';

        if ($dateFrom !== '' && $dateTo !== '' && $dateFrom > $dateTo) {
            [$dateFrom, $dateTo] = [$dateTo, $dateFrom];
        }

        $confirmedStatus = Payment::STATUS_CONFIRMED;

        $counts = [
            'all' => ServiceRecord::query()->count(),
            'open' => ServiceRecord::query()
                ->whereNotNull('next_follow_up_at')
                ->whereNull('follow_up_completed_at')
                ->count(),
            'completed' => ServiceRecord::query()
                ->whereNotNull('next_follow_up_at')
                ->whereNotNull('follow_up_completed_at')
                ->count(),
            'none' => ServiceRecord::query()
                ->whereNull('next_follow_up_at')
                ->count(),
        ];

        $billingCounts = [
            'all' => $counts['all'],
            'paid' => ServiceRecord::query()
                ->whereRaw('coalesce(billed_amount_minor, 0) > 0 and (select coalesce(sum(p.amount_minor), 0) from payments p where p.service_record_id = service_records.id and p.status = ?) >= coalesce(billed_amount_minor, 0)', [$confirmedStatus])
                ->count(),
            'partial' => ServiceRecord::query()
                ->whereRaw('coalesce(billed_amount_minor, 0) > 0 and (select coalesce(sum(p.amount_minor), 0) from payments p where p.service_record_id = service_records.id and p.status = ?) > 0 and (select coalesce(sum(p.amount_minor), 0) from payments p where p.service_record_id = service_records.id and p.status = ?) < coalesce(billed_amount_minor, 0)', [$confirmedStatus, $confirmedStatus])
                ->count(),
            'unpaid' => ServiceRecord::query()
                ->whereRaw('coalesce(billed_amount_minor, 0) > 0 and (select coalesce(sum(p.amount_minor), 0) from payments p where p.service_record_id = service_records.id and p.status = ?) = 0', [$confirmedStatus])
                ->count(),
        ];

        $query = ServiceRecord::query()
            ->with([
                'client:id,display_name,phone,email',
                'recordedBy:id,name',
                'assignedUser:id,name',
                'payments:id,service_record_id,amount_minor,currency,status',
                'media',
            ]);

        match ($followUp) {
            'open' => $query->whereNotNull('next_follow_up_at')->whereNull('follow_up_completed_at'),
            'completed' => $query->whereNotNull('next_follow_up_at')->whereNotNull('follow_up_completed_at'),
            'none' => $query->whereNull('next_follow_up_at'),
            default => null,
        };

        $this->applyBillingStatusFilter($query, $billingStatus);

        if ($provider === 'unassigned') {
            $query->whereNull('assigned_user_id');
        } elseif ($provider !== 'all' && ctype_digit($provider)) {
            $query->where('assigned_user_id', (int) $provider);
        }

        if ($dateFrom !== '') {
            $startLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateFrom, $timezone);
            if ($startLocal !== null) {
                $query->where('occurred_at', '>=', $startLocal->startOfDay()->utc());
            }
        }

        if ($dateTo !== '') {
            $endLocal = CarbonImmutable::createFromFormat('Y-m-d', $dateTo, $timezone);
            if ($endLocal !== null) {
                $query->where('occurred_at', '<=', $endLocal->endOfDay()->utc());
            }
        }

        if ($search !== '') {
            $this->applySearch($query, $search);
        }

        $paginator = $query
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->paginate($perPage)
            ->withQueryString();

        $providers = $organization->users()
            ->orderBy('name')
            ->get(['users.id', 'users.name'])
            ->map(static fn (User $member): array => [
                'id' => (string) $member->id,
                'name' => $member->name,
            ])
            ->values()
            ->all();

        return [
            'filters' => [
                'search' => $search,
                'date_from' => $dateFrom,
                'date_to' => $dateTo,
                'follow_up' => $followUp,
                'billing_status' => $billingStatus,
                'provider' => $provider,
                'perPage' => $perPage,
            ],
            'providers' => $providers,
            'counts' => $counts,
            'billingCounts' => $billingCounts,
            'currency' => $currency,
            'defaultPaidAtLocal' => $nowLocal->format('Y-m-d\TH:i'),
            'timezone' => $timezone,
            'records' => [
                'data' => $paginator->getCollection()
                    ->map(static fn (ServiceRecord $record): array => self::serializeRecord($record, $todayLocal, $timezone, $currency))
                    ->values()
                    ->all(),
                'currentPage' => $paginator->currentPage(),
                'lastPage' => $paginator->lastPage(),
                'perPage' => $paginator->perPage(),
                'total' => $paginator->total(),
                'from' => $paginator->firstItem(),
                'to' => $paginator->lastItem(),
                'prevPageUrl' => $paginator->previousPageUrl(),
                'nextPageUrl' => $paginator->nextPageUrl(),
            ],
        ];
    }

    /**
     * @param  Builder<ServiceRecord>  $query
     */
    public function applyBillingStatusFilter(Builder $query, string $billingStatus): void
    {
        $confirmedStatus = Payment::STATUS_CONFIRMED;

        match ($billingStatus) {
            'paid' => $query->whereRaw('coalesce(billed_amount_minor, 0) > 0 and (select coalesce(sum(p.amount_minor), 0) from payments p where p.service_record_id = service_records.id and p.status = ?) >= coalesce(billed_amount_minor, 0)', [$confirmedStatus]),
            'partial' => $query->whereRaw('coalesce(billed_amount_minor, 0) > 0 and (select coalesce(sum(p.amount_minor), 0) from payments p where p.service_record_id = service_records.id and p.status = ?) > 0 and (select coalesce(sum(p.amount_minor), 0) from payments p where p.service_record_id = service_records.id and p.status = ?) < coalesce(billed_amount_minor, 0)', [$confirmedStatus, $confirmedStatus]),
            'unpaid' => $query->whereRaw('coalesce(billed_amount_minor, 0) > 0 and (select coalesce(sum(p.amount_minor), 0) from payments p where p.service_record_id = service_records.id and p.status = ?) = 0', [$confirmedStatus]),
            default => null,
        };
    }

    /**
     * @param  Builder<ServiceRecord>  $query
     */
    public function applySearch(Builder $query, string $search): void
    {
        $escaped = addcslashes($search, '%_\\');
        $like = '%'.$escaped.'%';
        $digits = preg_replace('/\D+/', '', $search) ?? '';

        if (strlen($digits) >= 4 && str_starts_with($digits, '0')) {
            $digits = substr($digits, 1);
        }

        $query->where(function (Builder $subQuery) use ($like, $digits): void {
            $subQuery->where('title', 'ilike', $like)
                ->orWhere('summary', 'ilike', $like)
                ->orWhere('notes', 'ilike', $like)
                ->orWhere('follow_up_note', 'ilike', $like)
                ->orWhereHas('client', function (Builder $clientQuery) use ($like, $digits): void {
                    $clientQuery->where('display_name', 'ilike', $like)
                        ->orWhere('phone', 'ilike', $like);

                    if (strlen($digits) >= 3) {
                        $clientQuery->orWhereRaw(
                            "regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') like ?",
                            ['%'.$digits.'%'],
                        );
                    }
                });
        });
    }

    /**
     * @return array<string, mixed>
     */
    public static function serializeRecord(ServiceRecord $record, string $todayLocal, string $timezone, string $currency): array
    {
        $followUpDate = $record->next_follow_up_at?->format('Y-m-d');
        $followUpBucket = match (true) {
            $followUpDate === null => 'none',
            $record->follow_up_completed_at !== null => 'completed',
            $followUpDate < $todayLocal => 'overdue',
            $followUpDate === $todayLocal => 'due_today',
            default => 'upcoming',
        };

        $confirmedMinor = 0;
        $pendingMinor = 0;
        $voidedCount = 0;
        $paymentCurrency = $currency;

        foreach ($record->payments as $payment) {
            $paymentCurrency = $payment->currency;
            if ($payment->status === Payment::STATUS_CONFIRMED) {
                $confirmedMinor += $payment->amount_minor;
            } elseif ($payment->status === Payment::STATUS_PENDING) {
                $pendingMinor += $payment->amount_minor;
            } elseif ($payment->status === Payment::STATUS_VOIDED) {
                $voidedCount++;
            }
        }

        $paymentStatus = match (true) {
            $confirmedMinor > 0 => 'paid',
            $pendingMinor > 0 => 'pending',
            $voidedCount > 0 => 'voided',
            default => 'unpaid',
        };

        $billedMinor = $record->billed_amount_minor !== null ? max(0, (int) $record->billed_amount_minor) : 0;
        $remainingMinor = $billedMinor > 0 ? max(0, $billedMinor - $confirmedMinor) : 0;
        $isFullyPaid = $billedMinor === 0 || $remainingMinor === 0;

        $billingStatus = match (true) {
            $billedMinor === 0 => 'no_charge',
            $remainingMinor === 0 => 'paid',
            $confirmedMinor > 0 => 'partial',
            default => 'unpaid',
        };

        return [
            'id' => $record->id,
            'clientId' => $record->client_id,
            'clientName' => $record->client->display_name,
            'clientPhone' => $record->client->phone,
            'clientEmail' => $record->client->email,
            'title' => $record->title,
            'summary' => $record->summary,
            'notes' => $record->notes,
            'occurredAt' => $record->occurred_at->toIso8601String(),
            'occurredAtLocal' => $record->occurred_at->setTimezone($timezone)->format('M j, Y, g:i A'),
            'metadata' => $record->metadata,
            'recordedByName' => $record->recordedBy?->name,
            'assignedUserId' => $record->assigned_user_id !== null ? (string) $record->assigned_user_id : null,
            'assignedUserName' => $record->assignedUser?->name,
            'nextFollowUpAt' => $followUpDate,
            'followUpNote' => $record->follow_up_note,
            'followUpCompletedAt' => $record->follow_up_completed_at?->toIso8601String(),
            'followUpBucket' => $followUpBucket,
            'billedAmountMinor' => $billedMinor > 0 ? $billedMinor : null,
            'grossAmountMinor' => $record->gross_amount_minor ?? ($billedMinor > 0 ? $billedMinor : null),
            'discountType' => $record->discount_type ?: 'none',
            'discountValue' => $record->discount_value,
            'vatExemptAmountMinor' => (int) ($record->vat_exempt_amount_minor ?? 0),
            'discountAmountMinor' => (int) ($record->discount_amount_minor ?? 0),
            'isVatExemptApplied' => (bool) $record->is_vat_exempt_applied,
            'discountIdNumber' => $record->discount_id_number,
            'discountReason' => $record->discount_reason,
            'confirmedPaidMinor' => $confirmedMinor,
            'pendingPaidMinor' => $pendingMinor,
            'remainingBalanceMinor' => $remainingMinor,
            'isFullyPaid' => $isFullyPaid,
            'billingStatus' => $billingStatus,
            'summarySentAt' => $record->summary_sent_at?->toIso8601String(),
            'summarySentCount' => (int) $record->summary_sent_count,
            'summaryLastChannel' => $record->summary_last_channel,
            'summaryLastRecipient' => $record->summary_last_recipient,
            'attachments' => ServiceRecordAttachmentService::serializeCollection($record),
            'paymentSummary' => [
                'confirmedMinor' => $confirmedMinor,
                'pendingMinor' => $pendingMinor,
                'voidedCount' => $voidedCount,
                'currency' => $paymentCurrency,
                'status' => $paymentStatus,
            ],
        ];
    }
}
