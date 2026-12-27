import { zodResolver } from '@hookform/resolvers/zod';
import { router } from '@inertiajs/react';
import {
    AlertTriangle,
    Check,
    Copy,
    Loader2,
    Mail,
    MessageSquare,
    Phone,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
    markShared,
    send as sendSummary,
} from '@/actions/App/Http/Controllers/Workspace/ServiceRecordSummaryController';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import {
    Form,
    FormControl,
    FormField,
    FormItem,
    FormLabel,
    FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatMinorAmount } from '@/components/workspace/format-money';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { formatDiscountBadgeLabel } from '@/lib/discount-calculator';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { applyInertiaFormErrors } from '@/lib/inertia-form-errors';
import { buildSmsHref } from '@/lib/sms-link';

export type SendSummaryTarget = {
    id: string;
    title: string;
    occurredAtLabel: string;
    providerName: string | null;
    summary: string | null;
    notes: string | null;
    nextFollowUpAt: string | null;
    followUpNote: string | null;
    clientName: string;
    clientEmail: string | null;
    clientPhone?: string | null;
    billedAmountMinor: number | null;
    grossAmountMinor?: number | null;
    discountType?: string | null;
    discountValue?: number | null;
    vatExemptAmountMinor?: number;
    discountAmountMinor?: number;
    isVatExemptApplied?: boolean;
    discountIdNumber?: string | null;
    confirmedPaidMinor: number;
    pendingPaidMinor: number;
    remainingBalanceMinor: number;
    isFullyPaid: boolean;
    currency: string;
    summarySentAt: string | null;
    summarySentCount: number;
    summaryLastChannel: string | null;
    summaryLastRecipient: string | null;
};

type SendServiceRecordDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    target: SendSummaryTarget | null;
};

const sendSchema = z.object({
    recipient_email: z
        .string()
        .trim()
        .min(1, 'Recipient email is required.')
        .email('Enter a valid email address.')
        .max(255),
    custom_message: z.string().max(500),
    save_email_to_client: z.boolean(),
    include_detailed_notes: z.boolean(),
});

type SendFormValues = z.infer<typeof sendSchema>;

export function SendServiceRecordDialog({
    open,
    onOpenChange,
    target,
}: SendServiceRecordDialogProps) {
    const { organization, labels } = useWorkspaceOrganization();
    const [tab, setTab] = useState<'email' | 'clipboard'>('email');
    const [sending, setSending] = useState(false);
    const [copied, setCopied] = useState(false);
    const [markingShared, setMarkingShared] = useState(false);

    const form = useForm<SendFormValues>({
        resolver: zodResolver(sendSchema),
        defaultValues: {
            recipient_email: '',
            custom_message: '',
            save_email_to_client: true,
            include_detailed_notes: false,
        },
    });

    useEffect(() => {
        if (!open || !target) {
            return;
        }
        setTab('email');
        setCopied(false);
        form.reset({
            recipient_email: target.clientEmail ?? '',
            custom_message: '',
            save_email_to_client: !target.clientEmail,
            include_detailed_notes: false,
        });
    }, [open, target, form]);

    const includeDetailedNotes = useWatch({
        control: form.control,
        name: 'include_detailed_notes',
    });
    const customMessage = useWatch({
        control: form.control,
        name: 'custom_message',
    });

    const hasDetailedNotes = Boolean(
        target?.notes && target.notes.trim() !== '',
    );
    const clientHasEmail = Boolean(
        target?.clientEmail && target.clientEmail.trim() !== '',
    );

    const plainTextMessage = useMemo(() => {
        if (!target || !organization) {
            return '';
        }

        const showSlogan =
            (organization.displaySettings?.show_slogan_on_prints ?? true) &&
            Boolean(organization.slogan?.trim());
        const timezone = organization.timezone || 'Asia/Manila';
        const lines: string[] = [organization.name];
        if (showSlogan && organization.slogan) {
            lines.push(organization.slogan.trim());
        }
        lines.push('');
        lines.push(`Visit Summary — ${target.title}`);
        lines.push(`${labels.client}: ${target.clientName}`);
        lines.push(`Date: ${target.occurredAtLabel} (${timezone})`);

        if (target.providerName) {
            lines.push(
                `${labels.provider ?? 'Provider'}: ${target.providerName}`,
            );
        }
        if (target.summary?.trim()) {
            lines.push(`Summary: ${target.summary.trim()}`);
        }
        if (includeDetailedNotes && target.notes?.trim()) {
            lines.push('');
            lines.push('Detailed Notes:');
            lines.push(target.notes.trim());
        }

        lines.push('');
        const hasDiscount =
            target.discountType &&
            target.discountType !== 'none' &&
            ((target.discountAmountMinor ?? 0) > 0 ||
                (target.vatExemptAmountMinor ?? 0) > 0);
        if (hasDiscount) {
            lines.push(
                `Gross Fee: ${formatMinorAmount(target.grossAmountMinor ?? target.billedAmountMinor ?? 0, target.currency)}`,
            );
            if (
                target.isVatExemptApplied &&
                (target.vatExemptAmountMinor ?? 0) > 0
            ) {
                lines.push(
                    `Less 12% VAT Exempt: -${formatMinorAmount(target.vatExemptAmountMinor ?? 0, target.currency)}`,
                );
            }
            const discountLabel =
                formatDiscountBadgeLabel(
                    target.discountType,
                    target.discountValue,
                    target.discountAmountMinor ?? 0,
                    target.currency,
                ) ?? 'Discount';
            const idSuffix = target.discountIdNumber?.trim()
                ? ` (ID: ${target.discountIdNumber.trim()})`
                : '';
            lines.push(
                `Less Discount (${discountLabel}${idSuffix}): -${formatMinorAmount(target.discountAmountMinor ?? 0, target.currency)}`,
            );
            lines.push(
                `Net Payable: ${formatMinorAmount(target.billedAmountMinor ?? 0, target.currency)}`,
            );
        } else {
            lines.push(
                `Billed: ${formatMinorAmount(target.billedAmountMinor ?? 0, target.currency)}`,
            );
        }
        lines.push(
            `Confirmed Paid: ${formatMinorAmount(target.confirmedPaidMinor, target.currency)}`,
        );
        if (target.pendingPaidMinor > 0) {
            lines.push(
                `Pending Confirmation: ${formatMinorAmount(target.pendingPaidMinor, target.currency)}`,
            );
        }
        lines.push(
            `Remaining Balance: ${formatMinorAmount(target.remainingBalanceMinor, target.currency)}`,
        );

        if (target.nextFollowUpAt) {
            const noteSuffix = target.followUpNote?.trim()
                ? ` — ${target.followUpNote.trim()}`
                : '';
            lines.push('');
            lines.push(`Next Follow-Up: ${target.nextFollowUpAt}${noteSuffix}`);
        }

        if (customMessage?.trim()) {
            lines.push('');
            lines.push(customMessage.trim());
        }

        const contactLine = [
            organization.address,
            organization.phone
                ? formatPhPhoneDisplay(organization.phone)
                : null,
            organization.contactEmail,
        ]
            .filter(Boolean)
            .join(' · ');
        if (contactLine) {
            lines.push('');
            lines.push(contactLine);
        }

        lines.push('');
        lines.push('Service & Payment Summary — Not an Official Receipt');

        return lines.join('\n');
    }, [target, organization, labels, includeDetailedNotes, customMessage]);

    if (!target) {
        return null;
    }

    const alreadySent = target.summarySentCount > 0;
    const isUnpaid = (target.billedAmountMinor ?? 0) > 0 && !target.isFullyPaid;
    const pendingCoversRemaining =
        target.pendingPaidMinor > 0 &&
        target.pendingPaidMinor >= target.remainingBalanceMinor;

    const lastSentLabel = target.summarySentAt
        ? new Intl.DateTimeFormat(undefined, {
              dateStyle: 'medium',
              timeStyle: 'short',
          }).format(new Date(target.summarySentAt))
        : null;

    const handleSendEmail = (values: SendFormValues) => {
        setSending(true);
        router.post(
            sendSummary.url(target.id),
            {
                recipient_email: values.recipient_email,
                custom_message: values.custom_message || null,
                save_email_to_client:
                    !clientHasEmail && values.save_email_to_client,
                include_detailed_notes:
                    hasDetailedNotes && values.include_detailed_notes,
            },
            {
                preserveScroll: true,
                onSuccess: () => onOpenChange(false),
                onError: (errors: Record<string, string>) =>
                    applyInertiaFormErrors(errors, form.setError),
                onFinish: () => setSending(false),
            },
        );
    };

    const smsHref = buildSmsHref(target.clientPhone, plainTextMessage);
    const hasPhone = Boolean(smsHref);

    const handleSendSms = () => {
        if (!smsHref) {
            return;
        }
        window.location.href = smsHref;
    };

    const handleCopyMessage = async () => {
        if (!navigator.clipboard) {
            return;
        }
        await navigator.clipboard.writeText(plainTextMessage);
        setCopied(true);
        setMarkingShared(true);
        router.post(
            markShared.url(target.id),
            {
                include_detailed_notes:
                    hasDetailedNotes && Boolean(includeDetailedNotes),
            },
            {
                preserveScroll: true,
                onFinish: () => setMarkingShared(false),
            },
        );
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-xl"
            >
                <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                    <SheetTitle>Send Visit Summary</SheetTitle>
                    <SheetDescription>
                        Share{' '}
                        <span className="font-medium text-foreground">
                            {target.title}
                        </span>{' '}
                        with {target.clientName}.
                    </SheetDescription>
                </SheetHeader>

                <div className="min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto px-5 py-4">
                    {alreadySent && (
                        <Alert className="border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
                            <AlertTriangle
                                aria-hidden="true"
                                className="size-4 text-amber-600 dark:text-amber-400"
                            />
                            <AlertDescription>
                                Summary already sent {target.summarySentCount}{' '}
                                {target.summarySentCount === 1
                                    ? 'time'
                                    : 'times'}
                                {target.summaryLastChannel === 'email' &&
                                target.summaryLastRecipient
                                    ? ` — last sent via Email to ${target.summaryLastRecipient}`
                                    : target.summaryLastChannel === 'clipboard'
                                      ? ' — last copied for Messenger / Viber'
                                      : ''}
                                {lastSentLabel ? ` on ${lastSentLabel}` : ''}.
                            </AlertDescription>
                        </Alert>
                    )}

                    {isUnpaid && (
                        <Alert className="border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200">
                            <AlertTriangle
                                aria-hidden="true"
                                className="size-4 text-amber-600 dark:text-amber-400"
                            />
                            <AlertDescription>
                                {pendingCoversRemaining
                                    ? `This visit has ${formatMinorAmount(target.pendingPaidMinor, target.currency)} in pending payments not yet confirmed. You can still send the summary, and the pending status will be noted.`
                                    : `This visit is not fully paid (Remaining balance: ${formatMinorAmount(target.remainingBalanceMinor, target.currency)} of ${formatMinorAmount(target.billedAmountMinor ?? 0, target.currency)}). You can still send this summary if needed.`}
                            </AlertDescription>
                        </Alert>
                    )}

                    {hasDetailedNotes && (
                        <div className="flex items-start justify-between gap-4 rounded-xl border bg-muted/20 p-3.5">
                            <div className="space-y-0.5">
                                <Label
                                    htmlFor="send-summary-include-notes"
                                    className="text-sm font-medium"
                                >
                                    Include Detailed Notes
                                </Label>
                                <p className="text-xs text-muted-foreground">
                                    Off by default to keep internal notes
                                    private.
                                </p>
                            </div>
                            <Switch
                                id="send-summary-include-notes"
                                checked={Boolean(includeDetailedNotes)}
                                onCheckedChange={(checked) =>
                                    form.setValue(
                                        'include_detailed_notes',
                                        checked,
                                    )
                                }
                            />
                        </div>
                    )}

                    <Tabs
                        value={tab}
                        onValueChange={(value) =>
                            setTab(
                                value === 'clipboard' ? 'clipboard' : 'email',
                            )
                        }
                    >
                        <TabsList className="grid w-full grid-cols-2">
                            <TabsTrigger value="email" className="gap-1.5">
                                <Mail aria-hidden="true" className="size-3.5" />
                                <span>Send via Email</span>
                            </TabsTrigger>
                            <TabsTrigger value="clipboard" className="gap-1.5">
                                <MessageSquare
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                                <span>Messenger / Viber</span>
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="email" className="mt-4">
                            <Form {...form}>
                                <form
                                    onSubmit={form.handleSubmit(
                                        handleSendEmail,
                                    )}
                                    noValidate
                                    className="flex flex-col gap-4"
                                >
                                    <FormField
                                        control={form.control}
                                        name="recipient_email"
                                        render={({ field }) => (
                                            <FormItem className="gap-1.5">
                                                <FormLabel>
                                                    Recipient Email
                                                </FormLabel>
                                                <FormControl>
                                                    <Input
                                                        type="email"
                                                        placeholder="client@example.com"
                                                        className="h-10"
                                                        {...field}
                                                    />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />

                                    {!clientHasEmail && (
                                        <FormField
                                            control={form.control}
                                            name="save_email_to_client"
                                            render={({ field }) => (
                                                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                                                    <Checkbox
                                                        checked={field.value}
                                                        onCheckedChange={(
                                                            checked,
                                                        ) =>
                                                            field.onChange(
                                                                checked ===
                                                                    true,
                                                            )
                                                        }
                                                    />
                                                    <span>
                                                        Save email to{' '}
                                                        {labels.client.toLowerCase()}{' '}
                                                        profile
                                                    </span>
                                                </label>
                                            )}
                                        />
                                    )}

                                    <FormField
                                        control={form.control}
                                        name="custom_message"
                                        render={({ field }) => (
                                            <FormItem className="gap-1.5">
                                                <FormLabel>
                                                    Note to {labels.client}{' '}
                                                    (optional)
                                                </FormLabel>
                                                <FormControl>
                                                    <textarea
                                                        rows={2}
                                                        maxLength={500}
                                                        placeholder="Thank you for visiting us today!"
                                                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                                        {...field}
                                                    />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />

                                    <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
                                        <p className="font-medium text-foreground">
                                            Preview
                                        </p>
                                        <p className="mt-1">
                                            {target.title} ·{' '}
                                            {target.occurredAtLabel} · Billed{' '}
                                            {formatMinorAmount(
                                                target.billedAmountMinor ?? 0,
                                                target.currency,
                                            )}{' '}
                                            · Balance{' '}
                                            {formatMinorAmount(
                                                target.remainingBalanceMinor,
                                                target.currency,
                                            )}
                                        </p>
                                    </div>

                                    <SheetFooter className="mt-0 flex-col-reverse gap-2 p-0 pt-2 sm:flex-row sm:items-center sm:justify-end">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => onOpenChange(false)}
                                            disabled={sending}
                                        >
                                            Cancel
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={handleSendSms}
                                            disabled={!hasPhone || sending}
                                            title={
                                                hasPhone
                                                    ? `Send SMS to ${formatPhPhoneDisplay(target.clientPhone)}`
                                                    : `No phone number on file for this ${labels.client.toLowerCase()}`
                                            }
                                        >
                                            <Phone aria-hidden="true" />
                                            <span>Send via SMS</span>
                                        </Button>
                                        <Button
                                            type="submit"
                                            disabled={sending}
                                        >
                                            {sending && (
                                                <Loader2
                                                    aria-hidden="true"
                                                    className="animate-spin"
                                                />
                                            )}
                                            <span>
                                                {alreadySent
                                                    ? 'Resend Summary Email'
                                                    : 'Send Summary Email'}
                                            </span>
                                        </Button>
                                    </SheetFooter>
                                    {!hasPhone && (
                                        <p className="text-right text-xs text-muted-foreground">
                                            Add a phone number on the{' '}
                                            {labels.client.toLowerCase()}{' '}
                                            profile to enable SMS.
                                        </p>
                                    )}
                                </form>
                            </Form>
                        </TabsContent>

                        <TabsContent
                            value="clipboard"
                            className="mt-4 space-y-4"
                        >
                            <pre className="max-h-72 overflow-y-auto rounded-lg border bg-muted/30 p-3.5 font-sans text-xs leading-relaxed whitespace-pre-wrap text-foreground">
                                {plainTextMessage}
                            </pre>
                            <SheetFooter className="mt-0 flex-col-reverse gap-2 p-0 pt-2 sm:flex-row sm:items-center sm:justify-end">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => onOpenChange(false)}
                                >
                                    Close
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={handleSendSms}
                                    disabled={!hasPhone}
                                    title={
                                        hasPhone
                                            ? `Send SMS to ${formatPhPhoneDisplay(target.clientPhone)}`
                                            : `No phone number on file for this ${labels.client.toLowerCase()}`
                                    }
                                >
                                    <Phone aria-hidden="true" />
                                    <span>Send via SMS</span>
                                </Button>
                                <Button
                                    type="button"
                                    onClick={handleCopyMessage}
                                    disabled={markingShared}
                                >
                                    {copied ? (
                                        <Check aria-hidden="true" />
                                    ) : (
                                        <Copy aria-hidden="true" />
                                    )}
                                    <span>
                                        {copied
                                            ? 'Copied!'
                                            : alreadySent
                                              ? 'Copy Again'
                                              : 'Copy Message'}
                                    </span>
                                </Button>
                            </SheetFooter>
                            {!hasPhone && (
                                <p className="text-right text-xs text-muted-foreground">
                                    Add a phone number on the{' '}
                                    {labels.client.toLowerCase()} profile to
                                    enable SMS.
                                </p>
                            )}
                        </TabsContent>
                    </Tabs>
                </div>
            </SheetContent>
        </Sheet>
    );
}
