<?php

namespace App\Services;

use App\Mail\ClientServiceRecordSummaryMail;
use App\Models\CommunicationLog;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\AuditLog;
use Illuminate\Support\Facades\Mail;

final class ServiceRecordSummaryService
{
    /**
     * @return array{billed_amount_minor: int, confirmed_paid_minor: int, pending_paid_minor: int, remaining_balance_minor: int, is_fully_paid: bool}
     */
    public function paymentState(ServiceRecord $record): array
    {
        $record->loadMissing(['payments']);

        $billedMinor = max(0, (int) ($record->billed_amount_minor ?? 0));
        $confirmedMinor = (int) $record->payments
            ->where('status', Payment::STATUS_CONFIRMED)
            ->sum('amount_minor');
        $pendingMinor = (int) $record->payments
            ->where('status', Payment::STATUS_PENDING)
            ->sum('amount_minor');

        if ($billedMinor === 0) {
            return [
                'billed_amount_minor' => 0,
                'confirmed_paid_minor' => $confirmedMinor,
                'pending_paid_minor' => $pendingMinor,
                'remaining_balance_minor' => 0,
                'is_fully_paid' => true,
            ];
        }

        $remainingMinor = max(0, $billedMinor - $confirmedMinor);

        return [
            'billed_amount_minor' => $billedMinor,
            'confirmed_paid_minor' => $confirmedMinor,
            'pending_paid_minor' => $pendingMinor,
            'remaining_balance_minor' => $remainingMinor,
            'is_fully_paid' => $remainingMinor === 0,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function buildPayload(
        Organization $organization,
        ServiceRecord $record,
        bool $includeDetailedNotes = false,
        ?string $customMessage = null,
    ): array {
        $record->loadMissing(['client:id,display_name,email,phone', 'assignedUser:id,name', 'payments']);

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $currency = $organization->default_currency ?? 'PHP';
        $symbol = $currency === 'PHP' ? '₱' : $currency.' ';
        $formatMoney = static fn (int $minor): string => $symbol.number_format($minor / 100, 2);

        $displaySettings = $organization->resolvedDisplaySettings();
        $showSlogan = $displaySettings['show_slogan_on_prints'] && is_string($organization->slogan) && trim($organization->slogan) !== '';
        $paymentState = $this->paymentState($record);
        $occurredFormatted = $record->occurred_at->setTimezone($timezone)->format('M j, Y, g:i A');
        $followUpDate = $record->next_follow_up_at?->format('Y-m-d');
        $trimmedCustomMessage = $customMessage !== null && trim($customMessage) !== '' ? trim($customMessage) : null;

        $lines = [
            $organization->name,
        ];
        if ($showSlogan) {
            $lines[] = trim((string) $organization->slogan);
        }
        $lines[] = '';
        $lines[] = "Visit Summary — {$record->title}";
        $lines[] = "Client: {$record->client->display_name}";
        $lines[] = "Date: {$occurredFormatted} ({$timezone})";

        if ($record->assignedUser !== null) {
            $lines[] = "Provider: {$record->assignedUser->name}";
        }
        if (is_string($record->summary) && trim($record->summary) !== '') {
            $lines[] = "Summary: {$record->summary}";
        }
        if ($includeDetailedNotes && is_string($record->notes) && trim($record->notes) !== '') {
            $lines[] = '';
            $lines[] = 'Detailed Notes:';
            $lines[] = trim($record->notes);
        }

        $lines[] = '';
        $hasDiscount = ($record->discount_type ?? 'none') !== 'none'
            && (((int) ($record->discount_amount_minor ?? 0)) > 0 || ((int) ($record->vat_exempt_amount_minor ?? 0)) > 0);
        if ($hasDiscount) {
            $grossMinor = (int) ($record->gross_amount_minor ?? $paymentState['billed_amount_minor']);
            $lines[] = "Gross Fee: {$formatMoney($grossMinor)}";
            if ((bool) $record->is_vat_exempt_applied && (int) ($record->vat_exempt_amount_minor ?? 0) > 0) {
                $lines[] = "Less 12% VAT Exempt: -{$formatMoney((int) $record->vat_exempt_amount_minor)}";
            }
            $discountLabel = DiscountCalculatorService::badgeLabel(
                (string) $record->discount_type,
                $record->discount_value !== null ? (float) $record->discount_value : null,
                (int) ($record->discount_amount_minor ?? 0),
                $currency,
            ) ?? 'Discount';
            $idSuffix = is_string($record->discount_id_number) && trim($record->discount_id_number) !== ''
                ? ' (ID: '.trim($record->discount_id_number).')'
                : '';
            $lines[] = "Less Discount ({$discountLabel}{$idSuffix}): -{$formatMoney((int) ($record->discount_amount_minor ?? 0))}";
            $lines[] = "Net Payable: {$formatMoney($paymentState['billed_amount_minor'])}";
        } else {
            $lines[] = "Billed: {$formatMoney($paymentState['billed_amount_minor'])}";
        }
        $lines[] = "Confirmed Paid: {$formatMoney($paymentState['confirmed_paid_minor'])}";
        if ($paymentState['pending_paid_minor'] > 0) {
            $lines[] = "Pending Confirmation: {$formatMoney($paymentState['pending_paid_minor'])}";
        }
        $lines[] = "Remaining Balance: {$formatMoney($paymentState['remaining_balance_minor'])}";

        if ($followUpDate !== null) {
            $followUpLine = "Next Follow-Up: {$followUpDate}";
            if (is_string($record->follow_up_note) && trim($record->follow_up_note) !== '') {
                $followUpLine .= " — {$record->follow_up_note}";
            }
            $lines[] = '';
            $lines[] = $followUpLine;
        }

        if ($trimmedCustomMessage !== null) {
            $lines[] = '';
            $lines[] = $trimmedCustomMessage;
        }

        $contactParts = array_filter([
            $organization->resolvedAddress(),
            $organization->resolvedPhone(),
            $organization->contact_email,
        ]);
        if ($contactParts !== []) {
            $lines[] = '';
            $lines[] = implode(' · ', $contactParts);
        }

        $lines[] = '';
        $lines[] = 'Service & Payment Summary — Not an Official Receipt';

        return [
            'organization' => [
                'name' => $organization->name,
                'slogan' => $showSlogan ? $organization->slogan : null,
                'address' => $organization->resolvedAddress(),
                'phone' => $organization->resolvedPhone(),
                'contact_email' => $organization->contact_email,
            ],
            'client' => [
                'name' => $record->client->display_name,
                'email' => $record->client->email,
            ],
            'service' => [
                'title' => $record->title,
                'occurred_at_formatted' => $occurredFormatted,
                'provider_name' => $record->assignedUser?->name,
                'summary' => $record->summary,
                'detailed_notes' => $includeDetailedNotes ? $record->notes : null,
            ],
            'billing' => [
                ...$paymentState,
                'billed_formatted' => $formatMoney($paymentState['billed_amount_minor']),
                'gross_formatted' => $hasDiscount ? $formatMoney((int) ($record->gross_amount_minor ?? $paymentState['billed_amount_minor'])) : null,
                'vat_exempt_formatted' => ($hasDiscount && (bool) $record->is_vat_exempt_applied && (int) ($record->vat_exempt_amount_minor ?? 0) > 0)
                    ? $formatMoney((int) $record->vat_exempt_amount_minor)
                    : null,
                'discount_formatted' => $hasDiscount ? $formatMoney((int) ($record->discount_amount_minor ?? 0)) : null,
                'discount_label' => $hasDiscount ? DiscountCalculatorService::badgeLabel(
                    (string) $record->discount_type,
                    $record->discount_value !== null ? (float) $record->discount_value : null,
                    (int) ($record->discount_amount_minor ?? 0),
                    $currency,
                ) : null,
                'discount_id_number' => $hasDiscount ? $record->discount_id_number : null,
                'confirmed_paid_formatted' => $formatMoney($paymentState['confirmed_paid_minor']),
                'pending_paid_formatted' => $formatMoney($paymentState['pending_paid_minor']),
                'remaining_balance_formatted' => $formatMoney($paymentState['remaining_balance_minor']),
            ],
            'follow_up' => [
                'date' => $followUpDate,
                'note' => $record->follow_up_note,
            ],
            'custom_message' => $trimmedCustomMessage,
            'timezone' => $timezone,
            'plain_text' => implode("\n", $lines),
        ];
    }

    public function sendEmail(
        Organization $organization,
        ServiceRecord $record,
        string $recipientEmail,
        bool $includeDetailedNotes,
        bool $saveEmailToClient,
        ?string $customMessage,
        User $actor,
    ): void {
        $wasResend = ((int) $record->summary_sent_count) > 0;
        $paymentState = $this->paymentState($record);
        $wasUnpaid = $paymentState['billed_amount_minor'] > 0 && ! $paymentState['is_fully_paid'];

        $payload = $this->buildPayload($organization, $record, $includeDetailedNotes, $customMessage);

        Mail::to($recipientEmail)->send(
            new ClientServiceRecordSummaryMail(
                summary: $payload,
                replyToEmail: $organization->contact_email,
                organizationId: $organization->id,
                clientId: $record->client_id,
                triggeredByUserId: $actor->id,
            ),
        );

        if ($saveEmailToClient && ($record->client->email === null || trim($record->client->email) === '')) {
            $record->client->forceFill(['email' => trim($recipientEmail)])->save();
        }

        $record->recordSummaryDelivery('email', trim($recipientEmail));

        AuditLog::record(
            'service_record',
            'summary_sent',
            "Sent visit summary email for {$record->title}.",
            $record,
            [
                'channel' => 'email',
                'recipient_email' => trim($recipientEmail),
                'include_detailed_notes' => $includeDetailedNotes,
                'was_unpaid' => $wasUnpaid,
                'was_resend' => $wasResend,
            ],
            causer: $actor,
        );
    }

    public function markShared(
        ServiceRecord $record,
        bool $includeDetailedNotes,
        User $actor,
    ): void {
        $wasResend = ((int) $record->summary_sent_count) > 0;
        $paymentState = $this->paymentState($record);
        $wasUnpaid = $paymentState['billed_amount_minor'] > 0 && ! $paymentState['is_fully_paid'];

        $record->recordSummaryDelivery('clipboard', null);
        $record->loadMissing(['organization', 'client:id,display_name,phone,email']);

        if ($record->organization !== null) {
            $payload = $this->buildPayload($record->organization, $record, $includeDetailedNotes);
            app(CommunicationLogService::class)->logChannelMessage(
                organization: $record->organization,
                channel: CommunicationLog::CHANNEL_COPY,
                category: 'billing',
                clientId: $record->client_id,
                recipientName: $record->client->display_name,
                recipientAddress: $record->client->phone ?? ($record->client->email ?? 'not-provided'),
                subject: "{$record->organization->name} — {$record->title}",
                body: (string) ($payload['plain_text'] ?? ''),
                actor: $actor,
                templateKey: 'billing.visit_summary',
                metadata: ['service_record_id' => $record->id, 'include_detailed_notes' => $includeDetailedNotes],
            );
        }

        AuditLog::record(
            'service_record',
            'summary_shared',
            "Copied visit summary for Messenger / Viber: {$record->title}.",
            $record,
            [
                'channel' => 'clipboard',
                'include_detailed_notes' => $includeDetailedNotes,
                'was_unpaid' => $wasUnpaid,
                'was_resend' => $wasResend,
            ],
            causer: $actor,
        );
    }
}
