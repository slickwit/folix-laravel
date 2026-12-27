import {
    AlertTriangle,
    Check,
    Copy,
    Loader2,
    Mail,
    MessageSquare,
    Phone,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { buildSmsHref } from '@/lib/sms-link';

export type ClientMessageWarning = {
    key: string;
    message: string;
    variant?: 'warning' | 'info';
};

export type SendClientMessageDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    description?: string;
    badgeLabel?: string;
    clientName: string;
    clientEmail?: string | null;
    clientPhone?: string | null;
    defaultSubject: string;
    defaultMessage: string;
    warnings?: ClientMessageWarning[];
    extraFields?: ReactNode;
    sendingEmail?: boolean;
    onSendEmail: (payload: {
        recipientEmail: string;
        subject: string;
        message: string;
    }) => void;
    onLogChannel?: (payload: {
        channel: 'sms' | 'copy';
        subject: string;
        message: string;
    }) => void;
};

export function SendClientMessageDialog({
    open,
    onOpenChange,
    title,
    description,
    badgeLabel,
    clientName,
    clientEmail,
    clientPhone,
    defaultSubject,
    defaultMessage,
    warnings = [],
    extraFields,
    sendingEmail = false,
    onSendEmail,
    onLogChannel,
}: SendClientMessageDialogProps) {
    const [recipientEmail, setRecipientEmail] = useState(clientEmail ?? '');
    const [subject, setSubject] = useState(defaultSubject);
    const [message, setMessage] = useState(defaultMessage);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        if (!open) {
            return;
        }

        setRecipientEmail(clientEmail ?? '');
        setSubject(defaultSubject);
        setMessage(defaultMessage);
        setCopied(false);
    }, [open, clientEmail, defaultSubject, defaultMessage]);

    const trimmedEmail = recipientEmail.trim();
    const hasValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);
    const smsHref = buildSmsHref(clientPhone, message);
    const hasPhone = Boolean(smsHref);

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(message.trim());
            setCopied(true);
            toast.success('Message copied for Messenger / Viber.');
            onLogChannel?.({
                channel: 'copy',
                subject: subject.trim(),
                message: message.trim(),
            });
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            toast.error('Unable to copy message. Please copy it manually.');
        }
    };

    const handleSms = () => {
        if (!smsHref) {
            return;
        }

        onLogChannel?.({
            channel: 'sms',
            subject: subject.trim(),
            message: message.trim(),
        });
        window.open(smsHref, '_self');
    };

    const handleSendEmail = () => {
        if (!hasValidEmail || sendingEmail) {
            return;
        }

        onSendEmail({
            recipientEmail: trimmedEmail,
            subject: subject.trim(),
            message: message.trim(),
        });
    };

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className="flex h-full w-full flex-col gap-0 overflow-hidden border-l border-border/80 bg-card p-0 shadow-xl sm:max-w-lg"
            >
                <SheetHeader className="shrink-0 border-b border-border/70 px-5 py-4 pr-12 text-left">
                    <div className="flex flex-wrap items-center gap-2">
                        <SheetTitle>{title}</SheetTitle>
                        {badgeLabel && (
                            <Badge variant="outline">{badgeLabel}</Badge>
                        )}
                    </div>
                    {description && (
                        <SheetDescription>{description}</SheetDescription>
                    )}
                </SheetHeader>

                <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4">
                    {/* Recipient summary */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
                        <span className="font-semibold text-foreground">
                            {clientName}
                        </span>
                        {clientPhone && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                                <Phone
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                                {formatPhPhoneDisplay(clientPhone)}
                            </span>
                        )}
                        {clientEmail && (
                            <span className="inline-flex items-center gap-1">
                                <Mail aria-hidden="true" className="size-3.5" />
                                {clientEmail}
                            </span>
                        )}
                    </div>

                    {/* Non-blocking warnings */}
                    {warnings.map((warning) => (
                        <Alert
                            key={warning.key}
                            className={
                                warning.variant === 'info'
                                    ? 'border-sky-500/30 bg-sky-500/5 text-foreground'
                                    : 'border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                            }
                        >
                            <AlertTriangle
                                aria-hidden="true"
                                className="size-4 shrink-0"
                            />
                            <AlertDescription className="text-xs leading-relaxed">
                                {warning.message}
                            </AlertDescription>
                        </Alert>
                    ))}

                    <div className="space-y-1.5">
                        <Label htmlFor="client-message-email">
                            Recipient Email
                        </Label>
                        <Input
                            id="client-message-email"
                            type="email"
                            value={recipientEmail}
                            onChange={(event) =>
                                setRecipientEmail(event.target.value)
                            }
                            placeholder="name@example.com"
                        />
                        {!clientEmail && !hasValidEmail && (
                            <p className="text-xs text-muted-foreground">
                                No email on file — enter one to send via email,
                                or use SMS / Copy below.
                            </p>
                        )}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="client-message-subject">Subject</Label>
                        <Input
                            id="client-message-subject"
                            value={subject}
                            onChange={(event) => setSubject(event.target.value)}
                            maxLength={255}
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="client-message-body">Message</Label>
                        <Textarea
                            id="client-message-body"
                            rows={8}
                            value={message}
                            onChange={(event) => setMessage(event.target.value)}
                            maxLength={4000}
                            className="leading-relaxed"
                        />
                    </div>

                    {extraFields}
                </div>

                <SheetFooter className="shrink-0 flex-col gap-2 border-t border-border/70 px-5 py-3.5 sm:flex-row sm:flex-wrap sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleCopy}
                            disabled={message.trim() === ''}
                        >
                            {copied ? (
                                <Check aria-hidden="true" className="size-4" />
                            ) : (
                                <Copy aria-hidden="true" className="size-4" />
                            )}
                            <span>
                                {copied
                                    ? 'Copied!'
                                    : 'Copy for Messenger / Viber'}
                            </span>
                        </Button>

                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleSms}
                            disabled={!hasPhone || message.trim() === ''}
                            title={
                                hasPhone
                                    ? 'Open SMS app with this message'
                                    : 'No phone number on file'
                            }
                        >
                            <MessageSquare
                                aria-hidden="true"
                                className="size-4"
                            />
                            <span>Send via SMS</span>
                        </Button>
                    </div>

                    <Button
                        type="button"
                        size="sm"
                        onClick={handleSendEmail}
                        disabled={
                            !hasValidEmail ||
                            sendingEmail ||
                            subject.trim() === '' ||
                            message.trim() === ''
                        }
                    >
                        {sendingEmail ? (
                            <Loader2
                                aria-hidden="true"
                                className="size-4 animate-spin"
                            />
                        ) : (
                            <Mail aria-hidden="true" className="size-4" />
                        )}
                        <span>Send Email</span>
                    </Button>
                </SheetFooter>
            </SheetContent>
        </Sheet>
    );
}
