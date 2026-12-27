<?php

namespace App\Support;

use App\Models\Payment;

/**
 * Serialize Payment records and convert major currency inputs into integer minor units.
 */
final class PaymentPresenter
{
    /**
     * @param  array<string, string>  $methodLabels
     * @return array{id: string, clientId: string, clientName: ?string, clientEmail: ?string, clientPhone: ?string, serviceRecordId: ?string, serviceRecordTitle: ?string, serviceRecordBilledMinor: ?int, serviceRecordConfirmedPaidMinor: ?int, counterSaleId: ?string, counterSaleSlipNumber: ?string, amountMinor: int, amountFormatted: string, currency: string, method: string, methodLabel: string, payerType: ?string, payerName: ?string, status: string, providerReference: ?string, paidAt: ?string, paidAtLocal: ?string, lastReceiptSentAt: ?string, createdAt: ?string, replacesPaymentId: ?string, voidedAt: ?string, voidedByName: ?string, voidReason: ?string}
     */
    public static function toArray(Payment $payment, string $timezone, array $methodLabels): array
    {
        $client = $payment->relationLoaded('client') ? $payment->client : null;
        $serviceRecord = $payment->relationLoaded('serviceRecord') ? $payment->serviceRecord : null;
        $counterSale = $payment->relationLoaded('counterSale') ? $payment->counterSale : null;
        $confirmedPaidRaw = $serviceRecord?->getAttribute('confirmed_paid_minor');

        return [
            'id' => $payment->id,
            'clientId' => $payment->client_id,
            'clientName' => $client?->display_name,
            'clientEmail' => $client?->email,
            'clientPhone' => $client?->phone,
            'serviceRecordId' => $payment->service_record_id,
            'serviceRecordTitle' => $serviceRecord?->title,
            'serviceRecordBilledMinor' => $serviceRecord?->billed_amount_minor,
            'serviceRecordConfirmedPaidMinor' => is_numeric($confirmedPaidRaw) ? (int) $confirmedPaidRaw : null,
            'counterSaleId' => $payment->counter_sale_id,
            'counterSaleSlipNumber' => $counterSale?->slip_number,
            'amountMinor' => $payment->amount_minor,
            'amountFormatted' => number_format($payment->amount_minor / 100, 2, '.', ''),
            'currency' => $payment->currency,
            'method' => $payment->method,
            'methodLabel' => $methodLabels[$payment->method] ?? ucfirst(str_replace('_', ' ', $payment->method)),
            'payerType' => $payment->payer_type,
            'payerName' => $payment->payer_name,
            'status' => $payment->status,
            'providerReference' => $payment->provider_reference,
            'paidAt' => $payment->paid_at?->toIso8601String(),
            'paidAtLocal' => $payment->paid_at?->setTimezone($timezone)->format('Y-m-d\TH:i'),
            'lastReceiptSentAt' => $payment->last_receipt_sent_at?->toIso8601String(),
            'createdAt' => $payment->created_at?->toIso8601String(),
            'replacesPaymentId' => $payment->replaces_payment_id,
            'voidedAt' => $payment->voided_at?->toIso8601String(),
            'voidedByName' => $payment->voided_by_name,
            'voidReason' => $payment->void_reason,
        ];
    }

    /**
     * Convert major currency units (e.g. "1500.50") to integer minor units (150050).
     */
    public static function parseAmountMinor(string|int|float $amount): int
    {
        return (int) round(((float) $amount) * 100);
    }
}
