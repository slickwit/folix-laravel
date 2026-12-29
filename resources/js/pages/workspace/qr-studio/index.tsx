import { zodResolver } from '@hookform/resolvers/zod';
import { Head, Link, router, setLayoutProps } from '@inertiajs/react';
import {
    AlertTriangle,
    CalendarCheck2,
    CheckCircle2,
    CreditCard,
    Download,
    FileText,
    Link2,
    Loader2,
    Pencil,
    Plus,
    Printer,
    QrCode,
    Trash2,
    Upload,
    Wifi,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import {
    destroy as destroyQrCard,
    index as qrStudioIndex,
    print as printQrCard,
    store as storeQrCard,
    update as updateQrCard,
} from '@/actions/App/Http/Controllers/Workspace/QrCardController';
import {
    QrCardPreview,
    type QrCardBranding,
    type QrCardType,
    type QrLogoPosition,
    type QrLogoSource,
    type QrPrintSize,
} from '@/components/qr-card-preview';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { decodeQrImage } from '@/lib/decode-qr-image';
import { exportQrPng } from '@/lib/export-qr-png';
import { applyInertiaFormErrors } from '@/lib/inertia-form-errors';
import { cn } from '@/lib/utils';

type QrCardItem = {
    id: string;
    type: QrCardType;
    title: string | null;
    badge_label: string | null;
    show_badge: boolean;
    show_accent_bar: boolean;
    subtitle: string | null;
    footer_note: string | null;
    payload: string | null;
    wifi_ssid: string | null;
    wifi_password: string | null;
    wifi_security: 'WPA' | 'WEP' | 'nopass';
    logo_position: QrLogoPosition;
    logo_source: QrLogoSource;
    custom_logo_url: string | null;
    accent_color: string;
    print_size: QrPrintSize;
    show_org_name: boolean;
    show_slogan: boolean;
    show_phone: boolean;
    is_default_intake: boolean;
    sort_order: number;
    resolved_payload: string;
    qr_svg: string;
    qr_svg_high: string;
    updated_at: string | null;
};

type QrStudioProps = {
    cards: QrCardItem[];
    branding: QrCardBranding;
    can_manage: boolean;
    online_booking?: {
        is_enabled: boolean;
        slug: string;
        url: string;
        qr_svg?: string;
        qr_svg_high?: string;
        settings_url: string;
    };
};

const ACCENT_PRESETS = [
    { value: '#0f766e', label: 'Teal' },
    { value: '#059669', label: 'Emerald' },
    { value: '#1d4ed8', label: 'Blue' },
    { value: '#4338ca', label: 'Indigo' },
    { value: '#be123c', label: 'Rose' },
    { value: '#b45309', label: 'Amber' },
    { value: '#0f172a', label: 'Slate' },
];

const LOGO_OPTIONS: { value: QrLogoPosition; label: string }[] = [
    { value: 'center_qr', label: 'Center of QR' },
    { value: 'top_center', label: 'Header (Center)' },
    { value: 'top_left', label: 'Header (Left)' },
    { value: 'both', label: 'Header + Center' },
    { value: 'hidden', label: 'None' },
];

const ALLOWED_LOGO_TYPES = [
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/svg+xml',
];
const MAX_RASTER_LOGO_BYTES = 2 * 1024 * 1024;
const MAX_SVG_LOGO_BYTES = 512 * 1024;

const TYPE_META: Record<
    QrCardType,
    {
        label: string;
        icon: typeof QrCode;
        badgeVariant: 'info' | 'success' | 'secondary' | 'outline';
    }
> = {
    intake: { label: 'Intake Form', icon: FileText, badgeVariant: 'success' },
    booking: {
        label: 'Book Online',
        icon: CalendarCheck2,
        badgeVariant: 'success',
    },
    payment: {
        label: 'Payment / QRPh',
        icon: CreditCard,
        badgeVariant: 'info',
    },
    link: { label: 'Website / Link', icon: Link2, badgeVariant: 'secondary' },
    wifi: { label: 'Guest Wi-Fi', icon: Wifi, badgeVariant: 'outline' },
    custom: { label: 'Custom QR', icon: QrCode, badgeVariant: 'secondary' },
};

const cardSchema = z.object({
    type: z.enum(['intake', 'booking', 'payment', 'link', 'wifi', 'custom']),
    title: z.string().max(120),
    badge_label: z.string().max(40),
    show_badge: z.boolean(),
    show_accent_bar: z.boolean(),
    subtitle: z.string().max(255),
    footer_note: z.string().max(255),
    payload: z.string().max(4096),
    wifi_ssid: z.string().max(120),
    wifi_password: z.string().max(120),
    wifi_security: z.enum(['WPA', 'WEP', 'nopass']),
    logo_position: z.enum([
        'top_center',
        'top_left',
        'center_qr',
        'both',
        'hidden',
    ]),
    logo_source: z.enum(['organization', 'custom']),
    accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Pick a valid color.'),
    print_size: z.enum(['a6', 'a5', 'a4']),
    show_org_name: z.boolean(),
    show_slogan: z.boolean(),
    show_phone: z.boolean(),
});

type CardFormValues = z.infer<typeof cardSchema>;

function displayLabelForCard(card: QrCardItem): string {
    return card.title?.trim() || card.badge_label?.trim() || 'Untitled QR Card';
}

function defaultValuesForCard(
    card: QrCardItem | null,
    hasOrgLogo: boolean,
): CardFormValues {
    if (!card) {
        return {
            type: 'payment',
            title: 'Scan to Pay',
            badge_label: '',
            show_badge: true,
            show_accent_bar: true,
            subtitle: 'Open GCash, Maya, or your banking app and scan to pay.',
            footer_note: 'Please show receipt at the front desk.',
            payload: '',
            wifi_ssid: '',
            wifi_password: '',
            wifi_security: 'WPA',
            logo_position: hasOrgLogo ? 'center_qr' : 'top_center',
            logo_source: 'organization',
            accent_color: '#0f766e',
            print_size: 'a6',
            show_org_name: true,
            show_slogan: true,
            show_phone: true,
        };
    }

    return {
        type: card.type,
        title: card.title ?? '',
        badge_label: card.badge_label ?? '',
        show_badge: card.show_badge,
        show_accent_bar: card.show_accent_bar,
        subtitle: card.subtitle ?? '',
        footer_note: card.footer_note ?? '',
        payload: card.payload ?? '',
        wifi_ssid: card.wifi_ssid ?? '',
        wifi_password: card.wifi_password ?? '',
        wifi_security: card.wifi_security ?? 'WPA',
        logo_position: card.logo_position,
        logo_source: card.logo_source ?? 'organization',
        accent_color: card.accent_color,
        print_size: card.print_size,
        show_org_name: card.show_org_name,
        show_slogan: card.show_slogan,
        show_phone: card.show_phone,
    };
}

export default function QrStudioIndex({
    cards,
    branding,
    can_manage,
    online_booking,
}: QrStudioProps) {
    useEffect(() => {
        setLayoutProps({
            breadcrumbs: [
                {
                    title: 'QR Studio',
                    href: qrStudioIndex(),
                },
            ],
        });
    }, []);

    const [selectedCardId, setSelectedCardId] = useState<string | null>(
        cards[0]?.id ?? null,
    );
    const [creatingNew, setCreatingNew] = useState(false);
    const [saving, setSaving] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState<QrCardItem | null>(null);
    const [deleting, setDeleting] = useState(false);

    // Client-side QR image decoder state
    const qrFileInputRef = useRef<HTMLInputElement | null>(null);
    const [decodingQr, setDecodingQr] = useState(false);
    const [decodeError, setDecodeError] = useState<string | null>(null);
    const [decodeSuccess, setDecodeSuccess] = useState<{
        isEmvQrPh: boolean;
    } | null>(null);

    // Per-card custom logo state
    const logoFileInputRef = useRef<HTMLInputElement | null>(null);
    const [customLogoFile, setCustomLogoFile] = useState<File | null>(null);
    const [customLogoPreviewUrl, setCustomLogoPreviewUrl] = useState<
        string | null
    >(null);
    const [customLogoError, setCustomLogoError] = useState<string | null>(null);
    const [removeCustomLogo, setRemoveCustomLogo] = useState(false);
    const [exportingPng, setExportingPng] = useState(false);

    const hasOrgLogo = Boolean(branding.logo_url);

    const activeCard = creatingNew
        ? null
        : (cards.find((c) => c.id === selectedCardId) ?? cards[0] ?? null);

    const form = useForm<CardFormValues>({
        resolver: zodResolver(cardSchema),
        defaultValues: defaultValuesForCard(activeCard, hasOrgLogo),
    });

    const watchedValues = useWatch({ control: form.control });

    useEffect(() => {
        if (typeof window === 'undefined' || !can_manage) {
            return;
        }
        const params = new URLSearchParams(window.location.search);
        if (params.get('preset') === 'booking') {
            setCreatingNew(true);
            setSelectedCardId(null);
            form.reset({
                ...defaultValuesForCard(null, hasOrgLogo),
                type: 'booking',
                title: 'Book Your Next Visit',
                badge_label: 'BOOK ONLINE',
                subtitle:
                    'Scan with your phone camera to choose a service and time online.',
                footer_note: 'No app download needed.',
                accent_color: '#059669',
            });
        }
        // Run only once on initial mount when deep-linked from Online Booking
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const resetTransientStates = () => {
        setDecodeError(null);
        setDecodeSuccess(null);
        setCustomLogoFile(null);
        setCustomLogoError(null);
        if (customLogoPreviewUrl) {
            URL.revokeObjectURL(customLogoPreviewUrl);
        }
        setCustomLogoPreviewUrl(null);
        setRemoveCustomLogo(false);
    };

    const selectCard = (card: QrCardItem) => {
        setCreatingNew(false);
        setSelectedCardId(card.id);
        resetTransientStates();
        form.reset(defaultValuesForCard(card, hasOrgLogo));
    };

    const startNewCard = () => {
        setCreatingNew(true);
        resetTransientStates();
        form.reset(defaultValuesForCard(null, hasOrgLogo));
    };

    const handleQrImageSelected = async (file: File | undefined) => {
        if (!file) {
            return;
        }

        setDecodingQr(true);
        setDecodeError(null);
        setDecodeSuccess(null);

        try {
            const decoded = await decodeQrImage(file);
            // Set exact untouched string to preserve EMVCo / QRPh CRC16 checksums.
            form.setValue('payload', decoded.text, { shouldDirty: true });
            setDecodeSuccess({ isEmvQrPh: decoded.isEmvQrPh });
        } catch (error) {
            setDecodeError(
                error instanceof Error
                    ? error.message
                    : 'Could not read a QR code from this image.',
            );
        } finally {
            setDecodingQr(false);
            if (qrFileInputRef.current) {
                qrFileInputRef.current.value = '';
            }
        }
    };

    const handleCustomLogoChange = (file: File | undefined) => {
        if (!file) {
            return;
        }

        const isSvg =
            file.type === 'image/svg+xml' ||
            file.name.toLowerCase().endsWith('.svg');

        if (!isSvg && !ALLOWED_LOGO_TYPES.includes(file.type)) {
            setCustomLogoError('Logo must be a PNG, JPG, WebP, or SVG image.');
            return;
        }

        if (isSvg && file.size > MAX_SVG_LOGO_BYTES) {
            setCustomLogoError('SVG logo must not exceed 512 KB.');
            return;
        }

        if (!isSvg && file.size > MAX_RASTER_LOGO_BYTES) {
            setCustomLogoError('Logo must not exceed 2 MB.');
            return;
        }

        setCustomLogoError(null);

        if (customLogoPreviewUrl) {
            URL.revokeObjectURL(customLogoPreviewUrl);
        }

        setCustomLogoFile(file);
        setCustomLogoPreviewUrl(URL.createObjectURL(file));
        setRemoveCustomLogo(false);
        form.setValue('logo_source', 'custom', { shouldDirty: true });
        if (form.getValues('logo_position') === 'hidden') {
            form.setValue('logo_position', 'center_qr', { shouldDirty: true });
        }
    };

    const handleRemoveCustomLogo = () => {
        if (customLogoPreviewUrl) {
            URL.revokeObjectURL(customLogoPreviewUrl);
        }
        setCustomLogoFile(null);
        setCustomLogoPreviewUrl(null);
        setCustomLogoError(null);
        setRemoveCustomLogo(true);
        if (logoFileInputRef.current) {
            logoFileInputRef.current.value = '';
        }
    };

    const handleSubmit = (values: CardFormValues) => {
        setSaving(true);
        const basePayload = {
            ...values,
            title: values.title.trim() || null,
            badge_label: values.badge_label.trim() || null,
            subtitle: values.subtitle.trim() || null,
            footer_note: values.footer_note.trim() || null,
            // Never trim payment/custom/link payload strings (preserves EMVCo CRC16).
            payload: values.type === 'intake' ? null : values.payload,
            wifi_ssid: values.type === 'wifi' ? values.wifi_ssid.trim() : null,
            wifi_password:
                values.type === 'wifi' && values.wifi_security !== 'nopass'
                    ? values.wifi_password
                    : null,
            wifi_security: values.type === 'wifi' ? values.wifi_security : null,
            remove_custom_logo: removeCustomLogo,
            ...(customLogoFile ? { custom_logo: customLogoFile } : {}),
        };

        if (activeCard && !creatingNew) {
            router.post(
                updateQrCard.url(activeCard.id),
                {
                    _method: 'PATCH',
                    ...basePayload,
                },
                {
                    forceFormData: true,
                    preserveScroll: true,
                    onSuccess: () => {
                        setCustomLogoFile(null);
                        setRemoveCustomLogo(false);
                    },
                    onError: (errors) => {
                        applyInertiaFormErrors(errors, form.setError);
                        if (errors.custom_logo) {
                            setCustomLogoError(errors.custom_logo);
                        }
                    },
                    onFinish: () => setSaving(false),
                },
            );
            return;
        }

        router.post(storeQrCard.url(), basePayload, {
            forceFormData: true,
            preserveScroll: true,
            onSuccess: () => {
                setCreatingNew(false);
                resetTransientStates();
            },
            onError: (errors) => {
                applyInertiaFormErrors(errors, form.setError);
                if (errors.custom_logo) {
                    setCustomLogoError(errors.custom_logo);
                }
            },
            onFinish: () => setSaving(false),
        });
    };

    const handleConfirmDelete = () => {
        if (!deleteTarget) {
            return;
        }

        setDeleting(true);
        router.delete(destroyQrCard.url(deleteTarget.id), {
            preserveScroll: true,
            onSuccess: () => {
                if (selectedCardId === deleteTarget.id) {
                    const fallback = cards.find(
                        (c) => c.id !== deleteTarget.id,
                    );
                    setSelectedCardId(fallback?.id ?? null);
                    if (fallback) {
                        form.reset(defaultValuesForCard(fallback, hasOrgLogo));
                    }
                }
            },
            onFinish: () => {
                setDeleting(false);
                setDeleteTarget(null);
            },
        });
    };

    const previewType = (watchedValues.type ??
        activeCard?.type ??
        'intake') as QrCardType;
    const activePayloadLength = (
        watchedValues.payload ??
        activeCard?.payload ??
        ''
    ).length;
    const supportsImageUpload =
        previewType === 'payment' ||
        previewType === 'link' ||
        previewType === 'custom';
    const resolvedCustomLogoPreview = removeCustomLogo
        ? null
        : customLogoPreviewUrl || activeCard?.custom_logo_url || null;
    const previewLogoPosition = (watchedValues.logo_position ??
        activeCard?.logo_position ??
        'top_center') as QrLogoPosition;
    const previewLogoSource = (watchedValues.logo_source ??
        activeCard?.logo_source ??
        'organization') as QrLogoSource;
    const previewResolvedLogoUrl =
        previewLogoSource === 'custom' && resolvedCustomLogoPreview
            ? resolvedCustomLogoPreview
            : branding.logo_url;
    const previewHasCenterLogo =
        (previewLogoPosition === 'center_qr' ||
            previewLogoPosition === 'both') &&
        Boolean(previewResolvedLogoUrl);

    const handleDownloadPng = async () => {
        if (!activeCard || creatingNew) {
            return;
        }

        const svgToExport = previewHasCenterLogo
            ? activeCard.qr_svg_high || activeCard.qr_svg
            : activeCard.qr_svg;

        setExportingPng(true);
        try {
            await exportQrPng({
                qrSvg: svgToExport,
                logoUrl: previewHasCenterLogo ? previewResolvedLogoUrl : null,
                filename: displayLabelForCard(activeCard),
            });
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : 'Could not export QR PNG.',
            );
        } finally {
            setExportingPng(false);
        }
    };

    return (
        <>
            <Head title="QR Studio" />

            <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
                {/* Header */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                        <h1
                            data-tour="qr-studio-header"
                            className="text-2xl font-semibold tracking-tight text-foreground"
                        >
                            QR Studio
                        </h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            Upload any existing QR screenshot or create custom
                            branded standees for your front desk.
                        </p>
                    </div>

                    {can_manage && (
                        <Button
                            type="button"
                            data-tour="qr-new-card-button"
                            onClick={startNewCard}
                        >
                            <Plus aria-hidden="true" />
                            <span>New QR Card</span>
                        </Button>
                    )}
                </div>

                {/* Saved Cards Strip */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {cards.map((card) => {
                        const meta = TYPE_META[card.type];
                        const Icon = meta.icon;
                        const isActive =
                            !creatingNew && activeCard?.id === card.id;

                        return (
                            <Card
                                key={card.id}
                                className={cn(
                                    'cursor-pointer py-3.5 transition-colors hover:border-primary/50',
                                    isActive &&
                                        'border-primary ring-1 ring-primary/40',
                                )}
                                onClick={() => selectCard(card)}
                            >
                                <CardContent className="flex flex-col gap-2.5 px-4">
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="flex items-center gap-1.5">
                                            <Icon className="size-4 text-muted-foreground" />
                                            <Badge variant={meta.badgeVariant}>
                                                {card.badge_label?.trim() ||
                                                    meta.label}
                                            </Badge>
                                        </div>
                                        <Badge
                                            variant="outline"
                                            className="uppercase"
                                        >
                                            {card.print_size}
                                        </Badge>
                                    </div>

                                    <p className="truncate text-sm font-semibold text-foreground">
                                        {displayLabelForCard(card)}
                                    </p>

                                    <div
                                        className="flex items-center gap-1.5"
                                        onClick={(e) => e.stopPropagation()}
                                    >
                                        <Button
                                            asChild
                                            size="sm"
                                            variant="outline"
                                            data-tour={
                                                card.is_default_intake
                                                    ? 'qr-default-intake-print'
                                                    : undefined
                                            }
                                            className="h-7 flex-1 text-xs"
                                        >
                                            <Link
                                                href={printQrCard.url(card.id)}
                                            >
                                                <Printer
                                                    aria-hidden="true"
                                                    className="size-3.5"
                                                />
                                                <span>Print</span>
                                            </Link>
                                        </Button>

                                        {can_manage && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                className="h-7 px-2 text-xs"
                                                onClick={() => selectCard(card)}
                                            >
                                                <Pencil
                                                    aria-hidden="true"
                                                    className="size-3.5"
                                                />
                                                <span>Edit</span>
                                            </Button>
                                        )}

                                        {can_manage &&
                                            !card.is_default_intake && (
                                                <Button
                                                    type="button"
                                                    size="icon"
                                                    variant="ghost"
                                                    aria-label={`Delete ${displayLabelForCard(card)}`}
                                                    className="size-7 text-destructive hover:text-destructive"
                                                    onClick={() =>
                                                        setDeleteTarget(card)
                                                    }
                                                >
                                                    <Trash2 className="size-3.5" />
                                                </Button>
                                            )}
                                    </div>
                                </CardContent>
                            </Card>
                        );
                    })}
                </div>

                {/* Split-Screen Editor + Sticky Preview */}
                <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                    {can_manage && (
                        <Card
                            data-tour="qr-editor-panel"
                            className="lg:col-span-7"
                        >
                            <CardHeader>
                                <CardTitle className="text-base">
                                    {creatingNew
                                        ? 'New QR Card'
                                        : `Edit: ${activeCard ? displayLabelForCard(activeCard) : 'QR Card'}`}
                                </CardTitle>
                                <CardDescription className="text-xs">
                                    Customize wording, layout, logos, and print
                                    size. All uploaded QR images are decoded
                                    locally in your browser.
                                </CardDescription>
                            </CardHeader>

                            <CardContent>
                                <Form {...form}>
                                    <form
                                        onSubmit={form.handleSubmit(
                                            handleSubmit,
                                        )}
                                        noValidate
                                        className="space-y-4"
                                    >
                                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                            <FormField
                                                control={form.control}
                                                name="type"
                                                render={({ field }) => (
                                                    <FormItem className="gap-1.5">
                                                        <FormLabel>
                                                            Card Type
                                                        </FormLabel>
                                                        <Select
                                                            value={field.value}
                                                            onValueChange={(
                                                                val,
                                                            ) => {
                                                                field.onChange(
                                                                    val,
                                                                );
                                                                setDecodeError(
                                                                    null,
                                                                );
                                                                setDecodeSuccess(
                                                                    null,
                                                                );
                                                            }}
                                                            disabled={Boolean(
                                                                !creatingNew &&
                                                                activeCard?.is_default_intake,
                                                            )}
                                                        >
                                                            <FormControl>
                                                                <SelectTrigger className="w-full">
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                            </FormControl>
                                                            <SelectContent>
                                                                {activeCard?.is_default_intake && (
                                                                    <SelectItem value="intake">
                                                                        Intake
                                                                        Form
                                                                        (Permanent)
                                                                    </SelectItem>
                                                                )}
                                                                <SelectItem value="booking">
                                                                    Book Online
                                                                    (Live Link)
                                                                </SelectItem>
                                                                <SelectItem value="payment">
                                                                    Payment /
                                                                    QRPh
                                                                </SelectItem>
                                                                <SelectItem value="link">
                                                                    Website /
                                                                    Review Link
                                                                </SelectItem>
                                                                <SelectItem value="wifi">
                                                                    Guest Wi-Fi
                                                                </SelectItem>
                                                                <SelectItem value="custom">
                                                                    Custom QR
                                                                </SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />

                                            <FormField
                                                control={form.control}
                                                name="print_size"
                                                render={({ field }) => (
                                                    <FormItem className="gap-1.5">
                                                        <FormLabel>
                                                            Print Size
                                                        </FormLabel>
                                                        <Select
                                                            value={field.value}
                                                            onValueChange={
                                                                field.onChange
                                                            }
                                                        >
                                                            <FormControl>
                                                                <SelectTrigger className="w-full">
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                            </FormControl>
                                                            <SelectContent>
                                                                <SelectItem value="a6">
                                                                    A6 Desk
                                                                    Standee (105
                                                                    × 148 mm)
                                                                </SelectItem>
                                                                <SelectItem value="a5">
                                                                    A5 Counter
                                                                    Card (148 ×
                                                                    210 mm)
                                                                </SelectItem>
                                                                <SelectItem value="a4">
                                                                    A4 Wall
                                                                    Poster (210
                                                                    × 297 mm)
                                                                </SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        </div>

                                        {watchedValues.type === 'booking' &&
                                            online_booking &&
                                            !online_booking.is_enabled && (
                                                <Alert>
                                                    <AlertTriangle className="size-4" />
                                                    <AlertDescription className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                                        <span>
                                                            Online Booking is
                                                            currently paused.
                                                            Enable it so scanned
                                                            QR codes accept
                                                            bookings right away.
                                                        </span>
                                                        <Link
                                                            href={
                                                                online_booking.settings_url
                                                            }
                                                            className="font-semibold underline"
                                                        >
                                                            Open Settings
                                                        </Link>
                                                    </AlertDescription>
                                                </Alert>
                                            )}

                                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                            <FormField
                                                control={form.control}
                                                name="title"
                                                render={({ field }) => (
                                                    <FormItem className="gap-1.5">
                                                        <FormLabel>
                                                            Title (optional)
                                                        </FormLabel>
                                                        <FormControl>
                                                            <Input
                                                                maxLength={120}
                                                                placeholder="Leave blank for minimal QR card"
                                                                {...field}
                                                            />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />

                                            <FormField
                                                control={form.control}
                                                name="badge_label"
                                                render={({ field }) => (
                                                    <FormItem className="gap-1.5">
                                                        <FormLabel>
                                                            Badge Label
                                                            (optional)
                                                        </FormLabel>
                                                        <FormControl>
                                                            <Input
                                                                maxLength={40}
                                                                placeholder="e.g. GCASH, QRPH, FOLLOW US"
                                                                {...field}
                                                            />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        </div>

                                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                            <FormField
                                                control={form.control}
                                                name="subtitle"
                                                render={({ field }) => (
                                                    <FormItem className="gap-1.5">
                                                        <FormLabel>
                                                            Subtitle /
                                                            Instructions
                                                        </FormLabel>
                                                        <FormControl>
                                                            <Input
                                                                maxLength={255}
                                                                placeholder="Short counter instruction"
                                                                {...field}
                                                            />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />

                                            <FormField
                                                control={form.control}
                                                name="footer_note"
                                                render={({ field }) => (
                                                    <FormItem className="gap-1.5">
                                                        <FormLabel>
                                                            Footer Note
                                                        </FormLabel>
                                                        <FormControl>
                                                            <Input
                                                                maxLength={255}
                                                                placeholder="Account name or reminder"
                                                                {...field}
                                                            />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        </div>

                                        {/* Client-Side Upload Existing QR Image */}
                                        {supportsImageUpload && (
                                            <div className="space-y-2 rounded-xl border border-dashed border-border bg-muted/20 p-3.5">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="min-w-0 space-y-0.5">
                                                        <p className="text-xs font-semibold text-foreground">
                                                            Upload Existing QR
                                                            Image
                                                        </p>
                                                        <p className="text-[11px] text-muted-foreground">
                                                            Upload a GCash,
                                                            Maya, BPI, QRPh, or
                                                            any QR screenshot —
                                                            decoded locally with
                                                            zero server upload.
                                                        </p>
                                                    </div>

                                                    <input
                                                        ref={qrFileInputRef}
                                                        type="file"
                                                        accept="image/png,image/jpeg,image/webp"
                                                        className="hidden"
                                                        onChange={(e) => {
                                                            void handleQrImageSelected(
                                                                e.target
                                                                    .files?.[0],
                                                            );
                                                        }}
                                                    />
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        disabled={decodingQr}
                                                        onClick={() =>
                                                            qrFileInputRef.current?.click()
                                                        }
                                                    >
                                                        {decodingQr ? (
                                                            <Loader2
                                                                aria-hidden="true"
                                                                className="size-3.5 animate-spin"
                                                            />
                                                        ) : (
                                                            <Upload
                                                                aria-hidden="true"
                                                                className="size-3.5"
                                                            />
                                                        )}
                                                        <span>
                                                            {decodingQr
                                                                ? 'Decoding…'
                                                                : 'Choose QR Image'}
                                                        </span>
                                                    </Button>
                                                </div>

                                                {decodeSuccess && (
                                                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                                        <Badge variant="success">
                                                            <CheckCircle2
                                                                aria-hidden="true"
                                                                className="mr-1 size-3"
                                                            />
                                                            QR decoded cleanly
                                                            (exact payload
                                                            preserved)
                                                        </Badge>
                                                        {decodeSuccess.isEmvQrPh && (
                                                            <Badge variant="info">
                                                                Verified QRPh /
                                                                EMVCo format
                                                                detected
                                                            </Badge>
                                                        )}
                                                    </div>
                                                )}

                                                {decodeError && (
                                                    <p className="text-xs text-destructive">
                                                        {decodeError}
                                                    </p>
                                                )}
                                            </div>
                                        )}

                                        {/* Type-specific Payload Fields */}
                                        {previewType === 'link' && (
                                            <FormField
                                                control={form.control}
                                                name="payload"
                                                render={({ field }) => (
                                                    <FormItem className="gap-1.5">
                                                        <FormLabel>
                                                            Destination URL
                                                        </FormLabel>
                                                        <FormControl>
                                                            <Input
                                                                type="url"
                                                                placeholder="https://g.page/r/your-review-link"
                                                                {...field}
                                                            />
                                                        </FormControl>
                                                        <FormMessage />
                                                    </FormItem>
                                                )}
                                            />
                                        )}

                                        {(previewType === 'payment' ||
                                            previewType === 'custom') && (
                                            <div className="space-y-2">
                                                <FormField
                                                    control={form.control}
                                                    name="payload"
                                                    render={({ field }) => (
                                                        <FormItem className="gap-1.5">
                                                            <FormLabel>
                                                                {previewType ===
                                                                'payment'
                                                                    ? 'Payment QR Content / Payload'
                                                                    : 'QR Content / Payload'}
                                                            </FormLabel>
                                                            <FormControl>
                                                                <textarea
                                                                    rows={3}
                                                                    placeholder={
                                                                        previewType ===
                                                                        'payment'
                                                                            ? 'Upload a QR screenshot above or paste your GCash, Maya, or QRPh payload…'
                                                                            : 'Upload a QR screenshot above or paste any text, URL, or vCard payload…'
                                                                    }
                                                                    className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs text-foreground shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                                                                    {...field}
                                                                />
                                                            </FormControl>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />
                                                {previewType === 'payment' && (
                                                    <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200 [&>svg]:text-amber-600 dark:[&>svg]:text-amber-400">
                                                        <AlertTriangle aria-hidden="true" />
                                                        <AlertDescription className="text-xs text-amber-800 dark:text-amber-300">
                                                            Always test-scan the
                                                            regenerated QR with
                                                            your
                                                            banking/e-wallet app
                                                            before printing.
                                                        </AlertDescription>
                                                    </Alert>
                                                )}
                                            </div>
                                        )}

                                        {previewType === 'wifi' && (
                                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                                                <FormField
                                                    control={form.control}
                                                    name="wifi_ssid"
                                                    render={({ field }) => (
                                                        <FormItem className="gap-1.5">
                                                            <FormLabel>
                                                                Network Name
                                                                (SSID)
                                                            </FormLabel>
                                                            <FormControl>
                                                                <Input
                                                                    placeholder="Guest Wi-Fi"
                                                                    {...field}
                                                                />
                                                            </FormControl>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />

                                                <FormField
                                                    control={form.control}
                                                    name="wifi_security"
                                                    render={({ field }) => (
                                                        <FormItem className="gap-1.5">
                                                            <FormLabel>
                                                                Security
                                                            </FormLabel>
                                                            <Select
                                                                value={
                                                                    field.value
                                                                }
                                                                onValueChange={
                                                                    field.onChange
                                                                }
                                                            >
                                                                <FormControl>
                                                                    <SelectTrigger className="w-full">
                                                                        <SelectValue />
                                                                    </SelectTrigger>
                                                                </FormControl>
                                                                <SelectContent>
                                                                    <SelectItem value="WPA">
                                                                        WPA /
                                                                        WPA2
                                                                    </SelectItem>
                                                                    <SelectItem value="WEP">
                                                                        WEP
                                                                    </SelectItem>
                                                                    <SelectItem value="nopass">
                                                                        Open (No
                                                                        Password)
                                                                    </SelectItem>
                                                                </SelectContent>
                                                            </Select>
                                                            <FormMessage />
                                                        </FormItem>
                                                    )}
                                                />

                                                {watchedValues.wifi_security !==
                                                    'nopass' && (
                                                    <FormField
                                                        control={form.control}
                                                        name="wifi_password"
                                                        render={({ field }) => (
                                                            <FormItem className="gap-1.5">
                                                                <FormLabel>
                                                                    Password
                                                                </FormLabel>
                                                                <FormControl>
                                                                    <Input
                                                                        placeholder="Wi-Fi password"
                                                                        {...field}
                                                                    />
                                                                </FormControl>
                                                                <FormMessage />
                                                            </FormItem>
                                                        )}
                                                    />
                                                )}
                                            </div>
                                        )}

                                        <Separator />

                                        {/* Logo Position & Source */}
                                        <div className="space-y-2">
                                            <Label>Logo Position</Label>
                                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                                                {LOGO_OPTIONS.map((opt) => {
                                                    const selected =
                                                        watchedValues.logo_position ===
                                                        opt.value;
                                                    return (
                                                        <button
                                                            key={opt.value}
                                                            type="button"
                                                            onClick={() =>
                                                                form.setValue(
                                                                    'logo_position',
                                                                    opt.value,
                                                                )
                                                            }
                                                            className={cn(
                                                                'cursor-pointer rounded-lg border px-2 py-2 text-xs font-medium transition-colors',
                                                                selected
                                                                    ? 'border-primary bg-primary/10 text-primary'
                                                                    : 'border-border bg-card text-muted-foreground hover:text-foreground',
                                                            )}
                                                        >
                                                            {opt.label}
                                                        </button>
                                                    );
                                                })}
                                            </div>

                                            {(watchedValues.logo_position ===
                                                'center_qr' ||
                                                watchedValues.logo_position ===
                                                    'both') &&
                                                activePayloadLength > 120 && (
                                                    <p className="text-[11px] text-amber-700 dark:text-amber-400">
                                                        Dense payment payloads
                                                        use maximum error
                                                        correction (Level H)
                                                        with a center logo, and
                                                        scan fastest on older
                                                        phones with{' '}
                                                        <strong>
                                                            Header (Center)
                                                        </strong>{' '}
                                                        or{' '}
                                                        <strong>
                                                            Header (Left)
                                                        </strong>
                                                        .
                                                    </p>
                                                )}
                                        </div>

                                        {watchedValues.logo_position !==
                                            'hidden' && (
                                            <div className="space-y-2.5 rounded-lg border bg-muted/20 p-3">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <Label className="text-xs">
                                                        Logo Source
                                                    </Label>
                                                    <div className="inline-flex rounded-md border bg-card p-0.5 text-xs">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                form.setValue(
                                                                    'logo_source',
                                                                    'organization',
                                                                )
                                                            }
                                                            className={cn(
                                                                'cursor-pointer rounded px-2.5 py-1 font-medium transition-colors',
                                                                watchedValues.logo_source !==
                                                                    'custom'
                                                                    ? 'bg-primary text-primary-foreground'
                                                                    : 'text-muted-foreground hover:text-foreground',
                                                            )}
                                                        >
                                                            Business Logo
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                form.setValue(
                                                                    'logo_source',
                                                                    'custom',
                                                                )
                                                            }
                                                            className={cn(
                                                                'cursor-pointer rounded px-2.5 py-1 font-medium transition-colors',
                                                                watchedValues.logo_source ===
                                                                    'custom'
                                                                    ? 'bg-primary text-primary-foreground'
                                                                    : 'text-muted-foreground hover:text-foreground',
                                                            )}
                                                        >
                                                            Custom Card Logo
                                                        </button>
                                                    </div>
                                                </div>

                                                {watchedValues.logo_source ===
                                                    'custom' && (
                                                    <div className="flex flex-wrap items-center gap-3 pt-1">
                                                        {resolvedCustomLogoPreview ? (
                                                            <img
                                                                src={
                                                                    resolvedCustomLogoPreview
                                                                }
                                                                alt="Custom logo preview"
                                                                className="size-11 rounded-md border bg-white object-contain p-1"
                                                            />
                                                        ) : (
                                                            <div className="flex size-11 items-center justify-center rounded-md border border-dashed bg-white text-[10px] text-slate-400">
                                                                None
                                                            </div>
                                                        )}

                                                        <input
                                                            ref={
                                                                logoFileInputRef
                                                            }
                                                            type="file"
                                                            accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                                                            className="hidden"
                                                            onChange={(e) =>
                                                                handleCustomLogoChange(
                                                                    e.target
                                                                        .files?.[0],
                                                                )
                                                            }
                                                        />

                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                onClick={() =>
                                                                    logoFileInputRef.current?.click()
                                                                }
                                                            >
                                                                <Upload className="size-3.5" />
                                                                <span>
                                                                    {resolvedCustomLogoPreview
                                                                        ? 'Replace Logo'
                                                                        : 'Upload Logo'}
                                                                </span>
                                                            </Button>
                                                            {resolvedCustomLogoPreview && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    onClick={
                                                                        handleRemoveCustomLogo
                                                                    }
                                                                >
                                                                    Remove
                                                                </Button>
                                                            )}
                                                        </div>
                                                        <span className="text-[11px] text-muted-foreground">
                                                            PNG, JPG, WebP (max
                                                            2 MB) or SVG (max
                                                            512 KB)
                                                        </span>
                                                        {customLogoError && (
                                                            <p className="w-full text-xs text-destructive">
                                                                {
                                                                    customLogoError
                                                                }
                                                            </p>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        <div className="space-y-2">
                                            <Label>Accent Color</Label>
                                            <div className="flex flex-wrap items-center gap-2">
                                                {ACCENT_PRESETS.map(
                                                    (preset) => {
                                                        const selected =
                                                            watchedValues.accent_color ===
                                                            preset.value;
                                                        return (
                                                            <button
                                                                key={
                                                                    preset.value
                                                                }
                                                                type="button"
                                                                title={
                                                                    preset.label
                                                                }
                                                                onClick={() =>
                                                                    form.setValue(
                                                                        'accent_color',
                                                                        preset.value,
                                                                    )
                                                                }
                                                                className={cn(
                                                                    'size-7 cursor-pointer rounded-full border-2 transition-transform hover:scale-105',
                                                                    selected
                                                                        ? 'border-foreground ring-2 ring-ring'
                                                                        : 'border-transparent',
                                                                )}
                                                                style={{
                                                                    backgroundColor:
                                                                        preset.value,
                                                                }}
                                                            />
                                                        );
                                                    },
                                                )}
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-3">
                                            <FormField
                                                control={form.control}
                                                name="show_badge"
                                                render={({ field }) => (
                                                    <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                                                        <Label
                                                            htmlFor="qr-show-badge"
                                                            className="text-xs"
                                                        >
                                                            Show Badge
                                                        </Label>
                                                        <Switch
                                                            id="qr-show-badge"
                                                            checked={
                                                                field.value
                                                            }
                                                            onCheckedChange={
                                                                field.onChange
                                                            }
                                                        />
                                                    </div>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="show_accent_bar"
                                                render={({ field }) => (
                                                    <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                                                        <Label
                                                            htmlFor="qr-show-accent"
                                                            className="text-xs"
                                                        >
                                                            Accent Bar
                                                        </Label>
                                                        <Switch
                                                            id="qr-show-accent"
                                                            checked={
                                                                field.value
                                                            }
                                                            onCheckedChange={
                                                                field.onChange
                                                            }
                                                        />
                                                    </div>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="show_org_name"
                                                render={({ field }) => (
                                                    <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                                                        <Label
                                                            htmlFor="qr-show-name"
                                                            className="text-xs"
                                                        >
                                                            Business Name
                                                        </Label>
                                                        <Switch
                                                            id="qr-show-name"
                                                            checked={
                                                                field.value
                                                            }
                                                            onCheckedChange={
                                                                field.onChange
                                                            }
                                                        />
                                                    </div>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="show_slogan"
                                                render={({ field }) => (
                                                    <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                                                        <Label
                                                            htmlFor="qr-show-slogan"
                                                            className="text-xs"
                                                        >
                                                            Show Slogan
                                                        </Label>
                                                        <Switch
                                                            id="qr-show-slogan"
                                                            checked={
                                                                field.value
                                                            }
                                                            onCheckedChange={
                                                                field.onChange
                                                            }
                                                        />
                                                    </div>
                                                )}
                                            />
                                            <FormField
                                                control={form.control}
                                                name="show_phone"
                                                render={({ field }) => (
                                                    <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                                                        <Label
                                                            htmlFor="qr-show-phone"
                                                            className="text-xs"
                                                        >
                                                            Show Phone
                                                        </Label>
                                                        <Switch
                                                            id="qr-show-phone"
                                                            checked={
                                                                field.value
                                                            }
                                                            onCheckedChange={
                                                                field.onChange
                                                            }
                                                        />
                                                    </div>
                                                )}
                                            />
                                        </div>

                                        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                                            {activeCard && !creatingNew && (
                                                <>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        disabled={exportingPng}
                                                        onClick={() =>
                                                            void handleDownloadPng()
                                                        }
                                                    >
                                                        {exportingPng ? (
                                                            <Loader2
                                                                aria-hidden="true"
                                                                className="animate-spin"
                                                            />
                                                        ) : (
                                                            <Download aria-hidden="true" />
                                                        )}
                                                        <span>
                                                            Download PNG
                                                        </span>
                                                    </Button>
                                                    <Button
                                                        asChild
                                                        type="button"
                                                        variant="outline"
                                                    >
                                                        <Link
                                                            href={printQrCard.url(
                                                                activeCard.id,
                                                            )}
                                                        >
                                                            <Printer aria-hidden="true" />
                                                            <span>
                                                                Open Print View
                                                            </span>
                                                        </Link>
                                                    </Button>
                                                </>
                                            )}

                                            <Button
                                                type="submit"
                                                disabled={saving}
                                            >
                                                {saving && (
                                                    <Loader2
                                                        aria-hidden="true"
                                                        className="animate-spin"
                                                    />
                                                )}
                                                <span>
                                                    {creatingNew
                                                        ? 'Save New QR Card'
                                                        : 'Save Changes'}
                                                </span>
                                            </Button>
                                        </div>
                                    </form>
                                </Form>
                            </CardContent>
                        </Card>
                    )}

                    {/* Sticky Light-Mode Live Standee Preview */}
                    <div
                        data-tour="qr-live-preview"
                        className={cn(
                            'mx-auto w-full max-w-[360px] lg:sticky lg:top-20 lg:max-w-none',
                            can_manage
                                ? 'lg:col-span-5'
                                : 'lg:col-span-12 lg:max-w-md',
                        )}
                    >
                        <QrCardPreview
                            type={previewType}
                            title={
                                watchedValues.title ?? activeCard?.title ?? ''
                            }
                            badgeLabel={
                                watchedValues.badge_label ??
                                activeCard?.badge_label
                            }
                            showBadge={
                                watchedValues.show_badge ??
                                activeCard?.show_badge ??
                                true
                            }
                            showAccentBar={
                                watchedValues.show_accent_bar ??
                                activeCard?.show_accent_bar ??
                                true
                            }
                            subtitle={
                                watchedValues.subtitle ?? activeCard?.subtitle
                            }
                            footerNote={
                                watchedValues.footer_note ??
                                activeCard?.footer_note
                            }
                            logoPosition={
                                (watchedValues.logo_position ??
                                    activeCard?.logo_position ??
                                    'top_center') as QrLogoPosition
                            }
                            logoSource={
                                (watchedValues.logo_source ??
                                    activeCard?.logo_source ??
                                    'organization') as QrLogoSource
                            }
                            customLogoUrl={resolvedCustomLogoPreview}
                            accentColor={
                                watchedValues.accent_color ??
                                activeCard?.accent_color ??
                                '#0f766e'
                            }
                            printSize={
                                (watchedValues.print_size ??
                                    activeCard?.print_size ??
                                    'a6') as QrPrintSize
                            }
                            showOrgName={
                                watchedValues.show_org_name ??
                                activeCard?.show_org_name ??
                                true
                            }
                            showSlogan={
                                watchedValues.show_slogan ??
                                activeCard?.show_slogan ??
                                true
                            }
                            showPhone={
                                watchedValues.show_phone ??
                                activeCard?.show_phone ??
                                true
                            }
                            wifiSsid={
                                watchedValues.wifi_ssid ?? activeCard?.wifi_ssid
                            }
                            wifiPassword={
                                watchedValues.wifi_password ??
                                activeCard?.wifi_password
                            }
                            wifiSecurity={
                                watchedValues.wifi_security ??
                                activeCard?.wifi_security
                            }
                            qrSvg={
                                creatingNew
                                    ? previewType === 'booking'
                                        ? (online_booking?.qr_svg ?? null)
                                        : null
                                    : activeCard?.qr_svg
                            }
                            qrSvgHigh={
                                creatingNew
                                    ? previewType === 'booking'
                                        ? (online_booking?.qr_svg_high ?? null)
                                        : null
                                    : activeCard?.qr_svg_high
                            }
                            branding={branding}
                        />
                        {!can_manage && activeCard && (
                            <div className="mt-4 flex flex-wrap justify-center gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    disabled={exportingPng}
                                    onClick={() => void handleDownloadPng()}
                                >
                                    {exportingPng ? (
                                        <Loader2
                                            aria-hidden="true"
                                            className="animate-spin"
                                        />
                                    ) : (
                                        <Download aria-hidden="true" />
                                    )}
                                    <span>Download PNG</span>
                                </Button>
                                <Button asChild>
                                    <Link href={printQrCard.url(activeCard.id)}>
                                        <Printer aria-hidden="true" />
                                        <span>Print This Standee</span>
                                    </Link>
                                </Button>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <AlertDialog
                open={deleteTarget !== null}
                onOpenChange={(open) => {
                    if (!open && !deleting) {
                        setDeleteTarget(null);
                    }
                }}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Delete &ldquo;
                            {deleteTarget
                                ? displayLabelForCard(deleteTarget)
                                : ''}
                            &rdquo;?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            This QR card will be removed from QR Studio. Any
                            previously printed physical cards pointing to
                            external links or payment payloads will keep
                            working.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={deleting}>
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            disabled={deleting}
                            onClick={(e) => {
                                e.preventDefault();
                                handleConfirmDelete();
                            }}
                        >
                            {deleting && (
                                <Loader2 className="mr-1.5 size-4 animate-spin" />
                            )}
                            Delete Card
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
}
