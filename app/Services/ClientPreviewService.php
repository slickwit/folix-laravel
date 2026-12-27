<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Support\WorkspaceOrganization;
use Carbon\CarbonImmutable;
use Throwable;

/**
 * Builds compact, tenant-scoped read-only client preview payloads for the front-desk Quick-View Sheet.
 */
final class ClientPreviewService
{
    /**
     * @return array<string, mixed>
     */
    public function build(Organization $organization, Client $client): array
    {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $nowLocal = CarbonImmutable::now($timezone);
        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);
        $acceptsThirdParty = (bool) $organization->accepts_third_party_payers;

        $metadata = is_array($client->metadata) ? $client->metadata : [];
        $dateOfBirth = $this->extractDateOfBirth($metadata);
        $age = $this->calculateAge($dateOfBirth, $nowLocal);

        $hasSignedIntake = $client->intakeSubmissions()->exists();

        $allRecords = $client->serviceRecords()
            ->select([
                'id',
                'client_id',
                'title',
                'billed_amount_minor',
                'occurred_at',
                'assigned_user_id',
                'recorded_by',
            ])
            ->withSum(
                ['payments as confirmed_paid_minor' => static fn ($q) => $q->where('status', Payment::STATUS_CONFIRMED)],
                'amount_minor',
            )
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->get();

        $totalBilledMinor = 0;
        $unpaidBalanceMinor = 0;
        $unpaidRecordCount = 0;
        $totalVisitsCount = $allRecords->count();

        foreach ($allRecords as $record) {
            $billed = max(0, (int) ($record->billed_amount_minor ?? 0));
            $paid = max(0, (int) ($record->getAttribute('confirmed_paid_minor') ?? 0));
            $balance = max(0, $billed - $paid);

            $totalBilledMinor += $billed;
            $unpaidBalanceMinor += $balance;

            if ($balance > 0) {
                $unpaidRecordCount++;
            }
        }

        $totalConfirmedPaidMinor = (int) $client->payments()
            ->where('status', Payment::STATUS_CONFIRMED)
            ->sum('amount_minor');

        $totalPendingMinor = (int) $client->payments()
            ->where('status', Payment::STATUS_PENDING)
            ->sum('amount_minor');

        $unpaidThirdPartyCount = $acceptsThirdParty
            ? $client->payments()
                ->thirdPartyReceivable()
                ->where('status', Payment::STATUS_PENDING)
                ->count()
            : null;

        $recentRecordsCollection = $allRecords->take(5);
        $recentRecordsCollection->loadMissing(['assignedUser:id,name', 'recordedBy:id,name']);

        $recentServiceRecords = $recentRecordsCollection
            ->map(static function (ServiceRecord $record): array {
                $billed = max(0, (int) ($record->billed_amount_minor ?? 0));
                $paid = max(0, (int) ($record->getAttribute('confirmed_paid_minor') ?? 0));
                $balance = max(0, $billed - $paid);

                $paymentStatus = match (true) {
                    $billed === 0 => 'no_charge',
                    $balance === 0 => 'paid',
                    $paid > 0 => 'partial',
                    default => 'unpaid',
                };

                return [
                    'id' => $record->id,
                    'title' => $record->title,
                    'occurred_at' => $record->occurred_at->toIso8601String(),
                    'net_payable_centavos' => $billed,
                    'paid_centavos' => $paid,
                    'balance_due_centavos' => $balance,
                    'payment_status' => $paymentStatus,
                    'provider_name' => $record->assignedUser->name ?? $record->recordedBy?->name,
                ];
            })
            ->values()
            ->all();

        $paymentServiceRecords = $allRecords
            ->take(25)
            ->map(static function (ServiceRecord $record): array {
                $billed = max(0, (int) ($record->billed_amount_minor ?? 0));
                $paid = max(0, (int) ($record->getAttribute('confirmed_paid_minor') ?? 0));

                return [
                    'id' => $record->id,
                    'title' => $record->title,
                    'occurredAt' => $record->occurred_at->toIso8601String(),
                    'billedAmountMinor' => $billed,
                    'balanceDueMinor' => max(0, $billed - $paid),
                ];
            })
            ->values()
            ->all();

        $recentPayments = $client->payments()
            ->with('serviceRecord:id,title')
            ->orderByRaw('coalesce(paid_at, created_at) desc')
            ->orderByDesc('id')
            ->limit(5)
            ->get()
            ->map(static function (Payment $payment) use ($organization, $methodLabels): array {
                $isConfirmed = $payment->status === Payment::STATUS_CONFIRMED;

                return [
                    'id' => $payment->id,
                    'paid_at' => ($payment->paid_at ?? $payment->created_at)?->toIso8601String(),
                    'receipt_number' => $isConfirmed
                        ? PaymentReceiptService::receiptNumberFor($organization, $payment)
                        : null,
                    'receipt_url' => $isConfirmed
                        ? route('workspace.payments.receipt', $payment)
                        : null,
                    'method' => $payment->method,
                    'method_label' => $methodLabels[$payment->method] ?? ucfirst(str_replace('_', ' ', $payment->method)),
                    'amount_centavos' => (int) $payment->amount_minor,
                    'status' => $payment->status,
                    'payer_type' => $payment->payer_type,
                    'service_record_title' => $payment->serviceRecord?->title,
                ];
            })
            ->values()
            ->all();

        $upcomingAppointmentModel = Appointment::query()
            ->where('client_id', $client->id)
            ->whereIn('status', Appointment::ACTIVE_STATUSES)
            ->where('scheduled_start_at', '>=', $nowLocal->startOfDay()->utc())
            ->with('assignedUser:id,name')
            ->orderBy('scheduled_start_at')
            ->orderBy('id')
            ->first();

        $upcomingAppointment = $upcomingAppointmentModel instanceof Appointment ? [
            'id' => $upcomingAppointmentModel->id,
            'title' => $upcomingAppointmentModel->title,
            'status' => $upcomingAppointmentModel->status,
            'booking_type' => $upcomingAppointmentModel->booking_type,
            'scheduled_start_at' => $upcomingAppointmentModel->scheduled_start_at->toIso8601String(),
            'provider_name' => $upcomingAppointmentModel->assignedUser?->name,
        ] : null;

        $tags = [];
        if ($client->isArchived()) {
            $tags[] = 'Archived';
        }
        if ($hasSignedIntake) {
            $tags[] = 'Signed Intake';
        }

        return [
            'client' => [
                'id' => $client->id,
                'full_name' => $client->display_name,
                'phone' => $client->phone,
                'email' => $client->email,
                'date_of_birth' => $dateOfBirth,
                'age' => $age,
                'pinned_alert' => $client->important_alerts,
                'is_archived' => $client->isArchived(),
                'has_signed_intake' => $hasSignedIntake,
                'created_at' => $client->created_at?->toIso8601String(),
                'tags' => $tags,
            ],
            'financials' => [
                'total_billed_centavos' => $totalBilledMinor,
                'total_paid_centavos' => $totalConfirmedPaidMinor,
                'total_pending_centavos' => $totalPendingMinor,
                'unpaid_balance_centavos' => $unpaidBalanceMinor,
                'unpaid_record_count' => $unpaidRecordCount,
                'total_visits_count' => $totalVisitsCount,
                'unpaid_third_party_count' => $unpaidThirdPartyCount,
            ],
            'upcoming_appointment' => $upcomingAppointment,
            'recent_service_records' => $recentServiceRecords,
            'recent_payments' => $recentPayments,
            'payment_service_records' => $paymentServiceRecords,
            'currency' => $organization->default_currency ?? 'PHP',
            'default_paid_at_local' => $nowLocal->format('Y-m-d\TH:i'),
            'accepts_third_party_payers' => $acceptsThirdParty,
            'full_profile_url' => route('workspace.clients.show', $client),
            'log_service_url' => route('workspace.clients.show', [$client, 'action' => 'log_service']),
        ];
    }

    /**
     * @param  array<string, mixed>  $metadata
     */
    private function extractDateOfBirth(array $metadata): ?string
    {
        foreach (['date_of_birth', 'dob', 'birth_date'] as $key) {
            $value = $metadata[$key] ?? null;

            if (is_string($value) && trim($value) !== '') {
                return trim($value);
            }
        }

        return null;
    }

    private function calculateAge(?string $dateOfBirth, CarbonImmutable $nowLocal): ?int
    {
        if ($dateOfBirth === null) {
            return null;
        }

        try {
            $dob = CarbonImmutable::parse($dateOfBirth, $nowLocal->getTimezone());
        } catch (Throwable) {
            return null;
        }

        if ($dob->isFuture()) {
            return null;
        }

        return (int) $dob->diffInYears($nowLocal);
    }
}
