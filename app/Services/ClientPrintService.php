<?php

namespace App\Services;

use App\Models\Client;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Support\BillingBalance;
use App\Support\PaymentPresenter;
use App\Support\WorkspaceOrganization;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

final class ClientPrintService
{
    /**
     * @return array<string, mixed>
     */
    public function buildProfilePayload(Organization $organization, Client $client): array
    {
        $organization->loadMissing('media');

        $client->load([
            'serviceRecords' => static fn ($query) => $query
                ->with(['assignedUser:id,name', 'catalogItem:id,name'])
                ->withSum(['payments as confirmed_paid_minor' => static fn ($q) => $q->where('status', Payment::STATUS_CONFIRMED)], 'amount_minor')
                ->withSum(['payments as pending_amount_minor' => static fn ($q) => $q->where('status', Payment::STATUS_PENDING)], 'amount_minor')
                ->orderByDesc('occurred_at')
                ->orderByDesc('id'),
            'payments' => static fn ($query) => $query
                ->with(['serviceRecord:id,title'])
                ->orderByRaw('coalesce(paid_at, created_at) desc')
                ->orderByDesc('id'),
            'intakeSubmissions' => static fn ($query) => $query
                ->with(['formVersion:id,intake_form_id,version_number,name', 'formVersion.intakeForm:id,name'])
                ->orderByDesc('submitted_at')
                ->orderByDesc('id'),
            'media',
        ]);

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';
        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);

        $serviceRecords = $client->serviceRecords
            ->map(static function (ServiceRecord $record) use ($timezone): array {
                $balance = BillingBalance::forServiceRecord(
                    $record->billed_amount_minor,
                    (int) ($record->getAttribute('confirmed_paid_minor') ?? 0),
                    (int) ($record->getAttribute('pending_amount_minor') ?? 0),
                );

                return [
                    'id' => $record->id,
                    'title' => $record->title,
                    'summary' => $record->summary,
                    'notes' => $record->notes,
                    'occurredAtFormatted' => $record->occurred_at->setTimezone($timezone)->format('M j, Y, g:i A'),
                    'assignedUserName' => $record->relationLoaded('assignedUser') ? $record->assignedUser?->name : null,
                    'catalogItemName' => $record->relationLoaded('catalogItem') ? $record->catalogItem?->name : null,
                    'nextFollowUpAt' => $record->next_follow_up_at?->format('Y-m-d'),
                    'followUpNote' => $record->follow_up_note,
                    'followUpCompleted' => $record->follow_up_completed_at !== null,
                    'grossAmountMinor' => $record->gross_amount_minor ?? $record->billed_amount_minor,
                    'discountType' => $record->discount_type ?: 'none',
                    'discountValue' => $record->discount_value,
                    'vatExemptAmountMinor' => (int) ($record->vat_exempt_amount_minor ?? 0),
                    'discountAmountMinor' => (int) ($record->discount_amount_minor ?? 0),
                    'isVatExemptApplied' => (bool) $record->is_vat_exempt_applied,
                    'discountIdNumber' => $record->discount_id_number,
                    'discountReason' => $record->discount_reason,
                    ...$balance,
                ];
            })
            ->values()
            ->all();

        $totals = $this->computeTotals($serviceRecords, $client->payments);

        $payments = $client->payments
            ->map(static function (Payment $payment) use ($client, $timezone, $methodLabels): array {
                $payment->setRelation('client', $client);

                return [
                    ...PaymentPresenter::toArray($payment, $timezone, $methodLabels),
                    'paidAtFormatted' => $payment->paid_at?->setTimezone($timezone)->format('M j, Y, g:i A'),
                    'createdAtFormatted' => $payment->created_at?->setTimezone($timezone)->format('M j, Y, g:i A'),
                    'serviceRecordTitle' => $payment->relationLoaded('serviceRecord') ? $payment->serviceRecord?->title : null,
                ];
            })
            ->values()
            ->all();

        $intakeSubmissions = $client->intakeSubmissions
            ->map(static function ($submission) use ($timezone): array {
                $version = $submission->relationLoaded('formVersion') ? $submission->formVersion : null;
                $form = $version !== null && $version->relationLoaded('intakeForm') ? $version->intakeForm : null;

                return [
                    'id' => $submission->id,
                    'formTitle' => $form !== null ? $form->name : ($version !== null ? $version->name : 'Intake Form'),
                    'versionNumber' => $version?->version_number,
                    'submittedAtFormatted' => $submission->submitted_at->setTimezone($timezone)->format('M j, Y, g:i A'),
                    'hasSignature' => $submission->consented_at !== null,
                    'signerName' => $submission->signer_name,
                ];
            })
            ->values()
            ->all();

        $attachments = $client->getMedia(Client::MEDIA_COLLECTION_ATTACHMENTS)
            ->map(static fn (Media $media): array => [
                'id' => $media->id,
                'label' => $media->getCustomProperty('label') ?: $media->name,
                'fileName' => $media->file_name,
                'mimeType' => $media->mime_type,
                'uploadedAtFormatted' => $media->created_at?->setTimezone($timezone)->format('M j, Y, g:i A') ?? '—',
            ])
            ->values()
            ->all();

        return [
            'organization' => $this->serializeOrganization($organization),
            'client' => $this->serializeClient($client, $timezone, count($intakeSubmissions) > 0),
            'totals' => $totals,
            'currency' => $currency,
            'serviceRecords' => $serviceRecords,
            'payments' => $payments,
            'intakeSubmissions' => $intakeSubmissions,
            'attachments' => $attachments,
            'timezone' => $timezone,
            'generatedAtFormatted' => now($timezone)->format('M j, Y, g:i A'),
            'backUrl' => route('workspace.clients.show', $client),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function buildPaymentsPayload(Organization $organization, Client $client): array
    {
        $organization->loadMissing('media');

        $client->load([
            'serviceRecords' => static fn ($query) => $query
                ->withSum(['payments as confirmed_paid_minor' => static fn ($q) => $q->where('status', Payment::STATUS_CONFIRMED)], 'amount_minor')
                ->withSum(['payments as pending_amount_minor' => static fn ($q) => $q->where('status', Payment::STATUS_PENDING)], 'amount_minor'),
            'payments' => static fn ($query) => $query
                ->with(['serviceRecord:id,title'])
                ->orderByRaw('coalesce(paid_at, created_at) desc')
                ->orderByDesc('id'),
        ]);

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';
        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);

        $serviceRecords = $client->serviceRecords
            ->map(static function (ServiceRecord $record): array {
                return BillingBalance::forServiceRecord(
                    $record->billed_amount_minor,
                    (int) ($record->getAttribute('confirmed_paid_minor') ?? 0),
                    (int) ($record->getAttribute('pending_amount_minor') ?? 0),
                );
            })
            ->values()
            ->all();

        $totals = $this->computeTotals($serviceRecords, $client->payments);

        $payments = $client->payments
            ->map(static function (Payment $payment) use ($client, $timezone, $methodLabels): array {
                $payment->setRelation('client', $client);

                return [
                    ...PaymentPresenter::toArray($payment, $timezone, $methodLabels),
                    'paidAtFormatted' => $payment->paid_at?->setTimezone($timezone)->format('M j, Y, g:i A'),
                    'createdAtFormatted' => $payment->created_at?->setTimezone($timezone)->format('M j, Y, g:i A'),
                    'serviceRecordTitle' => $payment->relationLoaded('serviceRecord') ? $payment->serviceRecord?->title : null,
                ];
            })
            ->values()
            ->all();

        return [
            'organization' => $this->serializeOrganization($organization),
            'client' => $this->serializeClient($client, $timezone, null),
            'totals' => $totals,
            'currency' => $currency,
            'payments' => $payments,
            'timezone' => $timezone,
            'generatedAtFormatted' => now($timezone)->format('M j, Y, g:i A'),
            'backUrl' => route('workspace.clients.show', $client),
        ];
    }

    /**
     * @param  iterable<array<string, mixed>>  $serviceRecords
     * @param  iterable<int, Payment>  $payments
     * @return array{total_billed_minor: int, confirmed_paid_minor: int, pending_amount_minor: int, balance_due_minor: int}
     */
    private function computeTotals(iterable $serviceRecords, iterable $payments): array
    {
        $totalBilledMinor = 0;
        $balanceDueMinor = 0;

        foreach ($serviceRecords as $record) {
            $billed = (int) ($record['billedAmountMinor'] ?? 0);
            if ($billed > 0) {
                $totalBilledMinor += $billed;
            }
            $balanceDueMinor += (int) ($record['balanceDueMinor'] ?? 0);
        }

        $confirmedPaidMinor = 0;
        $pendingAmountMinor = 0;

        foreach ($payments as $payment) {
            if ($payment->status === Payment::STATUS_CONFIRMED) {
                $confirmedPaidMinor += $payment->amount_minor;
            } elseif ($payment->status === Payment::STATUS_PENDING) {
                $pendingAmountMinor += $payment->amount_minor;
            }
        }

        return [
            'total_billed_minor' => $totalBilledMinor,
            'confirmed_paid_minor' => $confirmedPaidMinor,
            'pending_amount_minor' => $pendingAmountMinor,
            'balance_due_minor' => $balanceDueMinor,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeOrganization(Organization $organization): array
    {
        return [
            'name' => $organization->name,
            'slogan' => $organization->slogan,
            'contactEmail' => $organization->contact_email,
            'displaySettings' => $organization->resolvedDisplaySettings(),
            'logoUrl' => $organization->logoUrl(),
            'address' => $organization->resolvedAddress(),
            'phone' => $organization->resolvedPhone(),
            'labels' => WorkspaceOrganization::labelsFor($organization),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeClient(Client $client, string $timezone, ?bool $hasSignedIntake): array
    {
        return [
            'id' => $client->id,
            'displayName' => $client->display_name,
            'phone' => $client->phone,
            'email' => $client->email,
            'importantAlerts' => $client->important_alerts,
            'isArchived' => $client->isArchived(),
            'createdAtFormatted' => $client->created_at?->setTimezone($timezone)->format('M j, Y') ?? '—',
            'hasSignedIntake' => $hasSignedIntake,
        ];
    }
}
