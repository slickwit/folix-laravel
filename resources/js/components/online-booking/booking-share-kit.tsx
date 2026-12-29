import { Link } from '@inertiajs/react';
import {
    Check,
    Copy,
    ExternalLink,
    MessageSquare,
    QrCode,
    Share2,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';

type BookingShareKitProps = {
    bookingUrl: string;
    organizationName: string;
    isEnabled: boolean;
    customReplyTemplate: string;
};

export function BookingShareKit({
    bookingUrl,
    organizationName,
    isEnabled,
    customReplyTemplate,
}: BookingShareKitProps) {
    const [copiedKey, setCopiedKey] = useState<string | null>(null);

    async function copyText(key: string, value: string, label: string) {
        try {
            await navigator.clipboard.writeText(value);
            setCopiedKey(key);
            toast.success(`${label} copied to clipboard.`);
            window.setTimeout(() => setCopiedKey(null), 1600);
        } catch {
            toast.error('Could not copy to clipboard.');
        }
    }

    const fbUrl = `${bookingUrl}?src=fb`;
    const igUrl = `${bookingUrl}?src=ig`;
    const smsUrl = `${bookingUrl}?src=sms`;
    const viberUrl = `${bookingUrl}?src=viber`;

    const templates = [
        {
            key: 'sms',
            title: 'Short Text / SMS',
            text:
                customReplyTemplate.trim() !== ''
                    ? customReplyTemplate
                          .replaceAll('{business}', organizationName)
                          .replaceAll('{clinic}', organizationName)
                          .replaceAll('{link}', smsUrl)
                    : `Hi! You can pick a service and book your visit at ${organizationName} online here: ${smsUrl}`,
        },
        {
            key: 'dm',
            title: 'Messenger / Viber Reply',
            text: `Hello! Thanks for messaging ${organizationName}. To view our available slots and book your preferred time right away, visit our online booking page here:\n\n${viberUrl}\n\nLet us know if you need any help!`,
        },
        {
            key: 'after_hours',
            title: 'After-Hours Auto-Reply',
            text: `Thanks for reaching out to ${organizationName}! Our front desk is currently closed, but you can book your next visit anytime online here: ${fbUrl}\n\nWe'll confirm your slot once we open.`,
        },
    ];

    return (
        <div data-tour="ob-share-kit" className="space-y-6">
            <Card className="border-border/80">
                <CardHeader className="border-b border-dashed border-border/70 pb-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <CardTitle className="flex items-center gap-2 text-base">
                                <Share2 className="size-4 text-emerald-500" />
                                Shareable Booking Link
                            </CardTitle>
                            <CardDescription>
                                Paste this on your Facebook Page &ldquo;Book
                                Now&rdquo; button, Instagram bio, Messenger,
                                Viber, or SMS replies.
                            </CardDescription>
                        </div>
                        {!isEnabled && (
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                                Currently Paused
                            </span>
                        )}
                    </div>
                </CardHeader>
                <CardContent className="space-y-4 pt-5">
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                            readOnly
                            value={bookingUrl}
                            className="font-mono text-xs"
                        />
                        <div className="flex shrink-0 gap-2">
                            <Button
                                type="button"
                                onClick={() =>
                                    void copyText(
                                        'main',
                                        bookingUrl,
                                        'Booking link',
                                    )
                                }
                                className="bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                                {copiedKey === 'main' ? (
                                    <Check className="mr-1.5 size-4" />
                                ) : (
                                    <Copy className="mr-1.5 size-4" />
                                )}
                                Copy Link
                            </Button>
                            <Button variant="outline" asChild>
                                <a
                                    href={bookingUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    <ExternalLink className="mr-1.5 size-4" />
                                    Preview
                                </a>
                            </Button>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <p className="text-xs font-medium text-muted-foreground">
                            Channel-tagged links (tracks where bookings come
                            from)
                        </p>
                        <div className="flex flex-wrap gap-2">
                            {[
                                {
                                    key: 'fb',
                                    label: 'Facebook Link',
                                    url: fbUrl,
                                },
                                {
                                    key: 'ig',
                                    label: 'Instagram Link',
                                    url: igUrl,
                                },
                                {
                                    key: 'sms_tag',
                                    label: 'SMS Link',
                                    url: smsUrl,
                                },
                                {
                                    key: 'viber_tag',
                                    label: 'Viber Link',
                                    url: viberUrl,
                                },
                            ].map((ch) => (
                                <Button
                                    key={ch.key}
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() =>
                                        void copyText(ch.key, ch.url, ch.label)
                                    }
                                >
                                    {copiedKey === ch.key ? (
                                        <Check className="mr-1.5 size-3.5 text-emerald-500" />
                                    ) : (
                                        <Copy className="mr-1.5 size-3.5" />
                                    )}
                                    {ch.label}
                                </Button>
                            ))}
                        </div>
                    </div>
                </CardContent>
            </Card>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                {templates.map((tpl) => (
                    <Card
                        key={tpl.key}
                        className="flex flex-col border-border/80"
                    >
                        <CardHeader className="pb-3">
                            <CardTitle className="flex items-center gap-2 text-sm">
                                <MessageSquare className="size-4 text-emerald-500" />
                                {tpl.title}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="flex flex-1 flex-col gap-3">
                            <div className="min-h-28 flex-1 rounded-lg border border-border/70 bg-muted/25 p-3 text-xs leading-relaxed whitespace-pre-wrap text-foreground">
                                {tpl.text}
                            </div>
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="mt-auto w-full"
                                onClick={() =>
                                    void copyText(tpl.key, tpl.text, tpl.title)
                                }
                            >
                                {copiedKey === tpl.key ? (
                                    <Check className="mr-1.5 size-3.5 text-emerald-500" />
                                ) : (
                                    <Copy className="mr-1.5 size-3.5" />
                                )}
                                Copy Reply
                            </Button>
                        </CardContent>
                    </Card>
                ))}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <Card className="border-border/80">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm">
                            Facebook Page &ldquo;Book Now&rdquo; Tip
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                        <p>
                            1. Open your Facebook Page and click{' '}
                            <strong className="text-foreground">
                                Add Action Button
                            </strong>{' '}
                            (or Edit Button).
                        </p>
                        <p>
                            2. Choose{' '}
                            <strong className="text-foreground">
                                Book Now
                            </strong>{' '}
                            and select{' '}
                            <strong className="text-foreground">
                                Link to Website
                            </strong>
                            .
                        </p>
                        <p>
                            3. Paste your{' '}
                            <strong className="text-foreground">
                                Facebook Link
                            </strong>{' '}
                            above so Messenger/FB previews show your business
                            name cleanly.
                        </p>
                    </CardContent>
                </Card>

                <Card className="border-border/80">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm">
                            Instagram Bio &amp; Story Tip
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                        <p>
                            1. Tap{' '}
                            <strong className="text-foreground">
                                Edit Profile → Links
                            </strong>{' '}
                            on Instagram and paste your{' '}
                            <strong className="text-foreground">
                                Instagram Link
                            </strong>
                            .
                        </p>
                        <p>
                            2. Add a{' '}
                            <strong className="text-foreground">
                                Link Sticker
                            </strong>{' '}
                            in Stories labeled{' '}
                            <strong className="text-foreground">
                                &ldquo;Book Slot&rdquo;
                            </strong>{' '}
                            so followers can book in 3 taps.
                        </p>
                    </CardContent>
                </Card>

                <Card className="border-border/80">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm">
                            Google Maps &ldquo;Booking Link&rdquo; Tip
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
                        <p>
                            1. Open your{' '}
                            <strong className="text-foreground">
                                Google Business Profile
                            </strong>{' '}
                            and click{' '}
                            <strong className="text-foreground">
                                Edit profile → Bookings
                            </strong>
                            .
                        </p>
                        <p>
                            2. Paste your booking link so local searchers on
                            Google Maps can book directly without calling.
                        </p>
                    </CardContent>
                </Card>
            </div>

            <Card className="border-emerald-500/25 bg-emerald-500/[0.04]">
                <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-sm">
                        <QrCode className="size-4 text-emerald-500" />
                        Printable &ldquo;Book Online&rdquo; QR Card
                    </CardTitle>
                    <CardDescription className="text-xs">
                        Print an A6/A5/A4 desk standee so walk-in clients can
                        scan and book their next visit.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <Button
                        asChild
                        className="bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                        <Link href="/workspace/qr-studio?preset=booking">
                            <QrCode className="mr-1.5 size-4" />
                            Create &ldquo;Book Online&rdquo; QR Card
                        </Link>
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
}
