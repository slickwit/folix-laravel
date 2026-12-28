<?php

namespace App\Services;

use App\Mail\PaymentReceiptMail;
use App\Models\Organization;
use App\Models\Payment;
use App\Models\ServiceRecord;
use App\Models\User;
use App\Support\AuditLog;
use App\Support\WorkspaceOrganization;
use Illuminate\Support\Facades\Mail;

final class PaymentReceiptService
{
    public const CHANNEL_EMAIL = 'email';

    public const CHANNEL_SMS = 'sms';

    public const CHANNEL_COPY = 'copy';

    public const NOTICE_TEXT = 'Acknowledgment Receipt — Supplementary proof of payment only. Not an Official BIR Sales/Service Invoice and not valid for claiming input tax.';

    public static function receiptNumberFor(Organization $organization, Payment $payment): string
    {
        $timezone = $organization->timezone ?: 'Asia/Manila';
        $paidAt = $payment->paid_at ?? $payment->created_at;
        $datePart = $paidAt !== null ? $paidAt->setTimezone($timezone)->format('Ymd') : now($timezone)->format('Ymd');
        $shortId = strtoupper(substr($payment->id, -6));

        return "AR-{$datePart}-{$shortId}";
    }

    /**
     * @return array<string, mixed>
     */
    public function buildReceiptData(Organization $organization, Payment $payment): array
    {
        abort_unless(
            $payment->status === Payment::STATUS_CONFIRMED,
            422,
            'Receipts can only be generated for confirmed payments.',
        );

        $organization->loadMissing('media');
        $payment->loadMissing([
            'client:id,display_name,phone,email',
            'serviceRecord.recordedBy:id,name',
            'serviceRecord.payments:id,service_record_id,amount_minor,status',
        ]);

        $timezone = $organization->timezone ?: 'Asia/Manila';
        $methodLabels = WorkspaceOrganization::paymentMethodsFor($organization);
        $displaySettings = $organization->resolvedDisplaySettings();
        $showSlogan = $displaySettings['show_slogan_on_prints']
            && is_string($organization->slogan)
            && trim($organization->slogan) !== '';

        $paidAt = $payment->paid_at ?? $payment->created_at;
        $receiptNumber = self::receiptNumberFor($organization, $payment);

        $currency = $payment->currency ?: ($organization->default_currency ?? 'PHP');
        $methodLabel = $methodLabels[$payment->method] ?? ucfirst(str_replace('_', ' ', $payment->method));

        $serviceRecordData = null;
        $recordedByName = null;

        if ($payment->serviceRecord instanceof ServiceRecord) {
            $record = $payment->serviceRecord;
            $recordedByName = $record->recordedBy?->name;

            $confirmedPaidOnRecord = (int) $record->payments
                ->where('status', Payment::STATUS_CONFIRMED)
                ->sum('amount_minor');

            $netMinor = max(0, (int) ($record->billed_amount_minor ?? 0));
            $grossMinor = max(0, (int) ($record->gross_amount_minor ?? $netMinor));
            $vatExemptMinor = max(0, (int) ($record->vat_exempt_amount_minor ?? 0));
            $discountMinor = max(0, (int) ($record->discount_amount_minor ?? 0));
            $remainingMinor = $netMinor > 0 ? max(0, $netMinor - $confirmedPaidOnRecord) : 0;

            $serviceRecordData = [
                'id' => $record->id,
                'title' => $record->title,
                'summary' => $record->summary,
                'grossAmountMinor' => $grossMinor,
                'netAmountMinor' => $netMinor,
                'vatExemptAmountMinor' => $vatExemptMinor,
                'discountAmountMinor' => $discountMinor,
                'isVatExemptApplied' => (bool) $record->is_vat_exempt_applied,
                'discountType' => $record->discount_type ?: DiscountCalculatorService::TYPE_NONE,
                'discountValue' => $record->discount_value,
                'discountLabel' => DiscountCalculatorService::badgeLabel(
                    (string) ($record->discount_type ?: DiscountCalculatorService::TYPE_NONE),
                    $record->discount_value !== null ? (float) $record->discount_value : null,
                    $discountMinor,
                    $currency,
                ),
                'discountIdNumber' => $record->discount_id_number,
                'totalConfirmedPaidMinor' => $confirmedPaidOnRecord,
                'remainingBalanceMinor' => $remainingMinor,
            ];
        }

        $client = $payment->client;

        return [
            'receiptNumber' => $receiptNumber,
            'paidAtFormatted' => $paidAt?->setTimezone($timezone)->format('M j, Y, g:i A') ?? '',
            'recordedByName' => $recordedByName,
            'timezone' => $timezone,
            'currency' => $currency,
            'notice' => self::NOTICE_TEXT,
            'organization' => [
                'name' => $organization->name,
                'logoUrl' => $organization->logoUrl(),
                'slogan' => $showSlogan ? $organization->slogan : null,
                'address' => $organization->resolvedAddress(),
                'phone' => $organization->resolvedPhone(),
                'contactEmail' => $organization->contact_email,
                'isVatRegistered' => (bool) $organization->is_vat_registered,
                'labels' => WorkspaceOrganization::labelsFor($organization),
            ],
            'client' => [
                'id' => $payment->client_id,
                'displayName' => $client !== null ? $client->display_name : 'Client',
                'phone' => $client?->phone,
                'email' => $client?->email,
            ],
            'payment' => [
                'id' => $payment->id,
                'amountMinor' => $payment->amount_minor,
                'method' => $payment->method,
                'methodLabel' => $methodLabel,
                'providerReference' => $payment->provider_reference,
                'payerType' => $payment->payer_type,
                'payerName' => $payment->payer_name,
                'lastReceiptSentAt' => $payment->last_receipt_sent_at?->toIso8601String(),
            ],
            'serviceRecord' => $serviceRecordData,
        ];
    }

    /**
     * @return array{subject: string, body: string}
     */
    public function buildDefaultMessage(Organization $organization, Payment $payment): array
    {
        $data = $this->buildReceiptData($organization, $payment);
        $orgName = $data['organization']['name'];
        $clientName = $data['client']['displayName'];
        $receiptNumber = $data['receiptNumber'];
        $currency = $data['currency'];
        $formatMoney = static fn (int $minor): string => ($currency === 'PHP' ? '₱' : $currency.' ').number_format($minor / 100, 2);

        $subject = "Acknowledgment Receipt {$receiptNumber} — {$orgName}";

        $lines = [
            "Hi {$clientName},",
            '',
            "Thank you for your payment at {$orgName}. Here is your Acknowledgment Receipt summary:",
            '',
            "Receipt #: {$receiptNumber}",
            "Date Paid: {$data['paidAtFormatted']} ({$data['timezone']})",
            "Amount Paid: {$formatMoney($data['payment']['amountMinor'])}",
            "Method: {$data['payment']['methodLabel']}",
        ];

        if (is_string($data['payment']['providerReference']) && trim($data['payment']['providerReference']) !== '') {
            $lines[] = "Reference #: {$data['payment']['providerReference']}";
        }

        if ($data['payment']['payerType'] === Payment::PAYER_THIRD_PARTY && is_string($data['payment']['payerName']) && trim($data['payment']['payerName']) !== '') {
            $lines[] = "Payer: {$data['payment']['payerName']}";
        }

        if (is_array($data['serviceRecord'])) {
            $sr = $data['serviceRecord'];
            $lines[] = '';
            $lines[] = "For: {$sr['title']}";
            if ($sr['discountAmountMinor'] > 0 || $sr['vatExemptAmountMinor'] > 0) {
                $lines[] = "Gross Fee: {$formatMoney($sr['grossAmountMinor'])}";
                if ($sr['isVatExemptApplied'] && $sr['vatExemptAmountMinor'] > 0) {
                    $lines[] = "Less 12% VAT Exempt: -{$formatMoney($sr['vatExemptAmountMinor'])}";
                }
                $idSuffix = is_string($sr['discountIdNumber']) && trim($sr['discountIdNumber']) !== ''
                    ? " (ID: {$sr['discountIdNumber']})"
                    : '';
                $lines[] = "Less Discount ({$sr['discountLabel']}{$idSuffix}): -{$formatMoney($sr['discountAmountMinor'])}";
                $lines[] = "Net Payable: {$formatMoney($sr['netAmountMinor'])}";
            } elseif ($sr['netAmountMinor'] > 0) {
                $lines[] = "Total Billed: {$formatMoney($sr['netAmountMinor'])}";
            }
            if ($sr['netAmountMinor'] > 0) {
                $lines[] = "Remaining Balance: {$formatMoney($sr['remainingBalanceMinor'])}";
            }
        }

        $lines[] = '';
        $lines[] = self::NOTICE_TEXT;

        $contactParts = array_filter([
            $data['organization']['address'],
            $data['organization']['phone'],
            $data['organization']['contactEmail'],
        ], static fn (?string $value): bool => is_string($value) && trim($value) !== '');

        if ($contactParts !== []) {
            $lines[] = '';
            $lines[] = implode(' | ', $contactParts);
        }

        $lines[] = '';
        $lines[] = "— {$orgName}";

        return [
            'subject' => $subject,
            'body' => implode("\n", $lines),
        ];
    }

    public function sendReceipt(
        Organization $organization,
        Payment $payment,
        User $actor,
        string $channel,
        ?string $recipientEmail,
        string $subject,
        string $message,
    ): void {
        abort_unless(
            $payment->status === Payment::STATUS_CONFIRMED,
            422,
            'Receipts can only be sent for confirmed payments.',
        );

        $cleanEmail = is_string($recipientEmail) && trim($recipientEmail) !== ''
            ? trim($recipientEmail)
            : null;

        if ($channel === self::CHANNEL_EMAIL && $cleanEmail !== null) {
            Mail::to($cleanEmail)->queue(new PaymentReceiptMail(
                organizationName: $organization->name,
                subjectLine: trim($subject),
                messageBody: trim($message),
                replyToEmail: is_string($organization->contact_email) && trim($organization->contact_email) !== ''
                    ? trim($organization->contact_email)
                    : null,
                organizationId: $organization->id,
                clientId: $payment->client_id,
                triggeredByUserId: $actor->id,
            ));
        } else {
            $payment->loadMissing('client:id,display_name,phone');
            app(CommunicationLogService::class)->logChannelMessage(
                organization: $organization,
                channel: $channel,
                category: 'billing',
                clientId: $payment->client_id,
                recipientName: $payment->client?->display_name,
                recipientAddress: $payment->client->phone ?? ($cleanEmail ?? 'not-provided'),
                subject: trim($subject),
                body: trim($message),
                actor: $actor,
                templateKey: 'billing.payment_receipt',
                metadata: ['payment_id' => $payment->id],
            );
        }

        $payment->markReceiptSent();

        $channelLabel = match ($channel) {
            self::CHANNEL_EMAIL => 'email',
            self::CHANNEL_SMS => 'SMS',
            default => 'clipboard copy',
        };

        AuditLog::record(
            'payments',
            'receipt_sent',
            "Sent acknowledgment receipt for {$payment->amount_minor} ({$payment->currency}) via {$channelLabel}.",
            $payment,
            [
                'channel' => $channel,
                'recipient_email' => $channel === self::CHANNEL_EMAIL ? $cleanEmail : null,
            ],
            causer: $actor,
        );
    }
}
