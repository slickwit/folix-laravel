import { formatMinorAmount } from '@/components/workspace/format-money';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import type { PaymentItem, WorkspaceOrganizationProp } from '@/types';

export const RECEIPT_NOTICE_TEXT =
    'Acknowledgment Receipt — Supplementary proof of payment only. Not an Official BIR Sales/Service Invoice and not valid for claiming input tax.';

export function buildPaymentReceiptMessage(
    payment: PaymentItem,
    organization: WorkspaceOrganizationProp | null | undefined,
): { subject: string; body: string } {
    const orgName = organization?.name ?? 'Our Clinic';
    const timezone = organization?.timezone ?? 'Asia/Manila';
    const dateBase = payment.paidAt ?? payment.createdAt;
    const paidDate = dateBase ? new Date(dateBase) : new Date();
    const datePart = [
        paidDate.getFullYear(),
        String(paidDate.getMonth() + 1).padStart(2, '0'),
        String(paidDate.getDate()).padStart(2, '0'),
    ].join('');
    const shortId = payment.id.slice(-6).toUpperCase();
    const receiptNumber = `AR-${datePart}-${shortId}`;
    const formattedDate = new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: timezone,
    }).format(paidDate);

    const subject = `Acknowledgment Receipt ${receiptNumber} — ${orgName}`;

    const lines: string[] = [
        `Hi ${payment.clientName ?? 'there'},`,
        '',
        `Thank you for your payment at ${orgName}. Here is your Acknowledgment Receipt summary:`,
        '',
        `Receipt #: ${receiptNumber}`,
        `Date Paid: ${formattedDate} (${timezone})`,
        `Amount Paid: ${formatMinorAmount(payment.amountMinor, payment.currency)}`,
        `Method: ${payment.methodLabel}`,
    ];

    if (payment.providerReference?.trim()) {
        lines.push(`Reference #: ${payment.providerReference.trim()}`);
    }

    if (payment.payerType === 'third_party' && payment.payerName?.trim()) {
        lines.push(`Payer: ${payment.payerName.trim()}`);
    }

    if (payment.serviceRecordTitle) {
        lines.push('');
        lines.push(`For: ${payment.serviceRecordTitle}`);
        if ((payment.serviceRecordBilledMinor ?? 0) > 0) {
            const billed = payment.serviceRecordBilledMinor ?? 0;
            const confirmed = payment.serviceRecordConfirmedPaidMinor ?? 0;
            const remaining = Math.max(0, billed - confirmed);
            lines.push(
                `Total Billed: ${formatMinorAmount(billed, payment.currency)}`,
            );
            lines.push(
                `Remaining Balance: ${formatMinorAmount(remaining, payment.currency)}`,
            );
        }
    }

    lines.push('');
    lines.push(RECEIPT_NOTICE_TEXT);

    const contactParts = [
        organization?.address,
        organization?.phone ? formatPhPhoneDisplay(organization.phone) : null,
        organization?.contactEmail,
    ].filter(Boolean);

    if (contactParts.length > 0) {
        lines.push('');
        lines.push(contactParts.join(' | '));
    }

    lines.push('');
    lines.push(`— ${orgName}`);

    return {
        subject,
        body: lines.join('\n'),
    };
}
