import { Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import {
    storeSender,
    updateSender,
} from '@/actions/App/Http/Controllers/Admin/AdminOutreachController';
import type { OutreachSender } from '@/components/outreach/outreach-types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetFooter,
    SheetHeader,
    SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { patchJson, postJson } from '@/lib/csrf-fetch';

type SenderSheetProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    sender: OutreachSender | null;
    onSaved: (sender: OutreachSender) => void;
};

export function SenderSheet({
    open,
    onOpenChange,
    sender,
    onSaved,
}: SenderSheetProps) {
    const [label, setLabel] = useState('');
    const [fromName, setFromName] = useState('');
    const [fromEmail, setFromEmail] = useState('');
    const [replyToEmail, setReplyToEmail] = useState('');
    const [mailerMode, setMailerMode] = useState<
        'default_smtp' | 'custom_smtp'
    >('default_smtp');
    const [smtpHost, setSmtpHost] = useState('');
    const [smtpPort, setSmtpPort] = useState('587');
    const [smtpEncryption, setSmtpEncryption] = useState<'tls' | 'ssl'>('tls');
    const [smtpUsername, setSmtpUsername] = useState('');
    const [smtpPassword, setSmtpPassword] = useState('');
    const [dailyLimit, setDailyLimit] = useState('30');
    const [isDefault, setIsDefault] = useState(false);
    const [isActive, setIsActive] = useState(true);
    const [saving, setSaving] = useState(false);
    const [errors, setErrors] = useState<Record<string, string[]>>({});

    useEffect(() => {
        if (!open) {
            return;
        }
        setErrors({});
        setSmtpPassword('');
        if (sender) {
            setLabel(sender.label);
            setFromName(sender.from_name);
            setFromEmail(sender.from_email);
            setReplyToEmail(sender.reply_to_email ?? '');
            setMailerMode(sender.mailer_mode);
            setSmtpHost(sender.smtp_host ?? '');
            setSmtpPort(sender.smtp_port ? String(sender.smtp_port) : '587');
            setSmtpEncryption(sender.smtp_encryption ?? 'tls');
            setSmtpUsername(sender.smtp_username ?? '');
            setDailyLimit(String(sender.daily_limit));
            setIsDefault(sender.is_default);
            setIsActive(sender.is_active);
        } else {
            setLabel('');
            setFromName('Kenneth Ryan Dy');
            setFromEmail('');
            setReplyToEmail('');
            setMailerMode('default_smtp');
            setSmtpHost('');
            setSmtpPort('587');
            setSmtpEncryption('tls');
            setSmtpUsername('');
            setDailyLimit('30');
            setIsDefault(false);
            setIsActive(true);
        }
    }, [open, sender]);

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        setSaving(true);
        setErrors({});

        const payload: Record<string, unknown> = {
            label,
            from_name: fromName,
            from_email: fromEmail,
            reply_to_email: replyToEmail.trim() === '' ? null : replyToEmail,
            mailer_mode: mailerMode,
            daily_limit: Number(dailyLimit) || 30,
            is_default: isDefault,
            is_active: isActive,
        };

        if (mailerMode === 'custom_smtp') {
            payload.smtp_host = smtpHost;
            payload.smtp_port = Number(smtpPort) || 587;
            payload.smtp_encryption = smtpEncryption;
            payload.smtp_username = smtpUsername;
            if (smtpPassword.trim() !== '') {
                payload.smtp_password = smtpPassword;
            }
        }

        const result = sender
            ? await patchJson<{ sender: OutreachSender; message: string }>(
                  updateSender.url(sender.id),
                  payload,
              )
            : await postJson<{ sender: OutreachSender; message: string }>(
                  storeSender.url(),
                  payload,
              );

        setSaving(false);

        if (!result.ok || !result.data) {
            setErrors(result.errors);
            toast.error(result.message ?? 'Could not save sender profile.');
            return;
        }

        toast.success(result.data.message);
        onSaved(result.data.sender);
        onOpenChange(false);
    }

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
                <SheetHeader className="border-b border-border/70 px-6 py-4">
                    <SheetTitle>
                        {sender ? 'Edit Sender Profile' : 'Add Sender Profile'}
                    </SheetTitle>
                    <SheetDescription>
                        Choose the From / Reply-To identity and optional custom
                        SMTP credentials. Passwords are encrypted at rest and
                        never returned to the browser.
                    </SheetDescription>
                </SheetHeader>

                <form
                    onSubmit={handleSubmit}
                    className="flex min-h-0 flex-1 flex-col"
                >
                    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
                        <div className="space-y-1.5">
                            <Label htmlFor="sender-label">Profile Label</Label>
                            <Input
                                id="sender-label"
                                value={label}
                                onChange={(e) => setLabel(e.target.value)}
                                placeholder="e.g. Kenneth (Personal)"
                                required
                            />
                            {errors.label && (
                                <p className="text-xs text-destructive">
                                    {errors.label[0]}
                                </p>
                            )}
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="sender-from-name">
                                    From Name
                                </Label>
                                <Input
                                    id="sender-from-name"
                                    value={fromName}
                                    onChange={(e) =>
                                        setFromName(e.target.value)
                                    }
                                    placeholder="Kenneth Ryan Dy"
                                    required
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="sender-daily-limit">
                                    Daily Cap (24h)
                                </Label>
                                <Input
                                    id="sender-daily-limit"
                                    type="number"
                                    min={1}
                                    max={1000}
                                    value={dailyLimit}
                                    onChange={(e) =>
                                        setDailyLimit(e.target.value)
                                    }
                                    className="tabular-nums"
                                    required
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="sender-from-email">
                                    From Email
                                </Label>
                                <Input
                                    id="sender-from-email"
                                    type="email"
                                    value={fromEmail}
                                    onChange={(e) =>
                                        setFromEmail(e.target.value)
                                    }
                                    placeholder="kennethryandy@folixdesk.com"
                                    required
                                />
                                {errors.from_email && (
                                    <p className="text-xs text-destructive">
                                        {errors.from_email[0]}
                                    </p>
                                )}
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="sender-reply-to">
                                    Reply-To (optional)
                                </Label>
                                <Input
                                    id="sender-reply-to"
                                    type="email"
                                    value={replyToEmail}
                                    onChange={(e) =>
                                        setReplyToEmail(e.target.value)
                                    }
                                    placeholder="Same as From Email"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label>Delivery Mode</Label>
                            <Select
                                value={mailerMode}
                                onValueChange={(value) =>
                                    setMailerMode(
                                        value as 'default_smtp' | 'custom_smtp',
                                    )
                                }
                            >
                                <SelectTrigger className="w-full">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent collisionPadding={8}>
                                    <SelectItem value="default_smtp">
                                        Default Server Mailer (.env)
                                    </SelectItem>
                                    <SelectItem value="custom_smtp">
                                        Custom SMTP Credentials
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {mailerMode === 'custom_smtp' && (
                            <div className="space-y-4 rounded-xl border border-dashed border-border bg-muted/25 p-4">
                                <div className="flex items-center gap-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                                    <ShieldCheck className="size-4" />
                                    SMTP password is encrypted with Laravel
                                    APP_KEY
                                </div>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                    <div className="space-y-1.5 sm:col-span-2">
                                        <Label htmlFor="smtp-host">
                                            SMTP Host
                                        </Label>
                                        <Input
                                            id="smtp-host"
                                            value={smtpHost}
                                            onChange={(e) =>
                                                setSmtpHost(e.target.value)
                                            }
                                            placeholder="smtp.hostinger.com"
                                            required
                                        />
                                        {errors.smtp_host && (
                                            <p className="text-xs text-destructive">
                                                {errors.smtp_host[0]}
                                            </p>
                                        )}
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="smtp-port">Port</Label>
                                        <Input
                                            id="smtp-port"
                                            type="number"
                                            min={1}
                                            max={65535}
                                            value={smtpPort}
                                            onChange={(e) =>
                                                setSmtpPort(e.target.value)
                                            }
                                            className="tabular-nums"
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label>Encryption</Label>
                                        <Select
                                            value={smtpEncryption}
                                            onValueChange={(value) =>
                                                setSmtpEncryption(
                                                    value as 'tls' | 'ssl',
                                                )
                                            }
                                        >
                                            <SelectTrigger className="w-full">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent collisionPadding={8}>
                                                <SelectItem value="tls">
                                                    STARTTLS (587)
                                                </SelectItem>
                                                <SelectItem value="ssl">
                                                    SSL/TLS (465)
                                                </SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label htmlFor="smtp-username">
                                            Username
                                        </Label>
                                        <Input
                                            id="smtp-username"
                                            value={smtpUsername}
                                            onChange={(e) =>
                                                setSmtpUsername(e.target.value)
                                            }
                                            placeholder="kennethryandy@folixdesk.com"
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label htmlFor="smtp-password">
                                        SMTP Password
                                    </Label>
                                    <Input
                                        id="smtp-password"
                                        type="password"
                                        value={smtpPassword}
                                        onChange={(e) =>
                                            setSmtpPassword(e.target.value)
                                        }
                                        placeholder={
                                            sender?.has_smtp_password
                                                ? 'Leave blank to keep saved password'
                                                : 'Enter SMTP password'
                                        }
                                        autoComplete="new-password"
                                        required={!sender?.has_smtp_password}
                                    />
                                    {errors.smtp_password && (
                                        <p className="text-xs text-destructive">
                                            {errors.smtp_password[0]}
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}

                        <div className="flex flex-col gap-3 rounded-lg border border-border/70 p-3.5">
                            <div className="flex items-center justify-between">
                                <div>
                                    <p className="text-sm font-medium">
                                        Default sender
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        Pre-selected when opening Outreach.
                                    </p>
                                </div>
                                <Switch
                                    checked={isDefault}
                                    onCheckedChange={setIsDefault}
                                />
                            </div>
                            <div className="flex items-center justify-between border-t border-dashed border-border/70 pt-3">
                                <div>
                                    <p className="text-sm font-medium">
                                        Active
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        Allow new campaigns to use this sender.
                                    </p>
                                </div>
                                <Switch
                                    checked={isActive}
                                    onCheckedChange={setIsActive}
                                />
                            </div>
                        </div>
                    </div>

                    <SheetFooter className="border-t border-border/70 px-6 py-4">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            disabled={saving}
                            className="bg-emerald-600 text-white hover:bg-emerald-700"
                        >
                            {saving && (
                                <Loader2 className="mr-2 size-4 animate-spin" />
                            )}
                            {sender ? 'Save Sender' : 'Add Sender'}
                        </Button>
                    </SheetFooter>
                </form>
            </SheetContent>
        </Sheet>
    );
}
