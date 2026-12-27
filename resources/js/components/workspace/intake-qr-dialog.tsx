import { Link } from '@inertiajs/react';
import {
    Check,
    Copy,
    Download,
    Loader2,
    Printer,
    SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
    index as qrStudioIndex,
    intakeCard as fetchIntakeCard,
} from '@/actions/App/Http/Controllers/Workspace/QrCardController';
import {
    QrCardPreview,
    type QrCardBranding,
    type QrCardType,
    type QrLogoPosition,
    type QrLogoSource,
    type QrPrintSize,
} from '@/components/qr-card-preview';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';
import { exportQrPng } from '@/lib/export-qr-png';

type IntakeQrDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    url: string;
    qrSvg: string;
    formName?: string | null;
};

type SerializedIntakeQrCard = {
    id: string;
    type: QrCardType;
    title: string | null;
    badge_label: string | null;
    show_badge: boolean;
    show_accent_bar: boolean;
    subtitle: string | null;
    footer_note: string | null;
    logo_position: QrLogoPosition;
    logo_source: QrLogoSource;
    custom_logo_url: string | null;
    accent_color: string;
    print_size: QrPrintSize;
    show_org_name: boolean;
    show_slogan: boolean;
    show_phone: boolean;
    resolved_payload: string;
    qr_svg: string;
    qr_svg_high: string;
};

type IntakeCardResponse = {
    card: SerializedIntakeQrCard;
    branding: QrCardBranding;
    print_url: string;
};

export function IntakeQrDialog({
    open,
    onOpenChange,
    url,
    qrSvg,
    formName,
}: IntakeQrDialogProps) {
    const { organization } = useWorkspaceOrganization();
    const [copied, setCopied] = useState(false);
    const [loading, setLoading] = useState(false);
    const [studioData, setStudioData] = useState<IntakeCardResponse | null>(
        null,
    );
    const [exporting, setExporting] = useState(false);

    const orgName = organization?.name ?? 'Folix';
    const fileSlug = organization?.slug ?? 'folix';
    const displayFormName = formName ?? 'Intake Form';
    const isOwner = organization?.currentRole === 'owner';

    useEffect(() => {
        if (!open) {
            return;
        }

        const controller = new AbortController();
        setLoading(true);

        fetch(fetchIntakeCard.url(), {
            method: 'GET',
            headers: { Accept: 'application/json' },
            credentials: 'same-origin',
            signal: controller.signal,
        })
            .then(async (res) => {
                if (!res.ok) {
                    throw new Error('Could not load QR Studio card.');
                }
                return (await res.json()) as IntakeCardResponse;
            })
            .then((payload) => {
                if (!controller.signal.aborted) {
                    setStudioData(payload);
                    setLoading(false);
                }
            })
            .catch(() => {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            });

        return () => controller.abort();
    }, [open]);

    const card = studioData?.card ?? null;
    const branding = studioData?.branding ?? null;
    const matchesDefaultPayload =
        card !== null &&
        url.trim() !== '' &&
        card.resolved_payload.trim() === url.trim();

    const effectiveSvg = matchesDefaultPayload ? card.qr_svg : qrSvg;
    const effectiveSvgHigh = matchesDefaultPayload ? card.qr_svg_high : qrSvg;

    const resolvedLogoUrl =
        card && branding
            ? card.logo_source === 'custom' && card.custom_logo_url
                ? card.custom_logo_url
                : branding.logo_url
            : null;
    const usesCenterLogo =
        card !== null &&
        Boolean(resolvedLogoUrl) &&
        (card.logo_position === 'center_qr' || card.logo_position === 'both');

    const handleCopy = async () => {
        if (!navigator.clipboard) {
            return;
        }

        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
    };

    const handleDownloadRawSvg = () => {
        const blob = new Blob([qrSvg], { type: 'image/svg+xml;charset=utf-8' });
        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = `${fileSlug}-intake-qr.svg`;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        URL.revokeObjectURL(objectUrl);
    };

    const handleDownload = async () => {
        if (!card || !branding) {
            handleDownloadRawSvg();
            return;
        }

        setExporting(true);
        try {
            await exportQrPng({
                qrSvg: usesCenterLogo ? effectiveSvgHigh : effectiveSvg,
                logoUrl: usesCenterLogo ? resolvedLogoUrl : null,
                filename: `${fileSlug}-intake-qr`,
            });
        } catch (err) {
            toast.error(
                err instanceof Error ? err.message : 'Could not export PNG.',
            );
        } finally {
            setExporting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
                <DialogHeader>
                    <DialogTitle>Public Intake QR Code</DialogTitle>
                    <DialogDescription>
                        Display this at the front desk so walk-in visitors can
                        scan and check in on their phone for{' '}
                        <span className="font-medium text-foreground">
                            {orgName}
                        </span>
                        .
                    </DialogDescription>
                    {isOwner && (
                        <div className="pt-1">
                            <Link
                                href={qrStudioIndex()}
                                onClick={() => onOpenChange(false)}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary underline-offset-4 hover:underline"
                            >
                                <SlidersHorizontal
                                    aria-hidden="true"
                                    className="size-3.5"
                                />
                                <span>Customize in QR Studio</span>
                            </Link>
                        </div>
                    )}
                </DialogHeader>

                <div className="flex flex-col items-center gap-4">
                    {loading && !studioData ? (
                        <Skeleton className="mx-auto h-[420px] w-full max-w-[340px] rounded-2xl" />
                    ) : card && branding ? (
                        <QrCardPreview
                            type={card.type}
                            title={card.title}
                            badgeLabel={card.badge_label}
                            showBadge={card.show_badge}
                            showAccentBar={card.show_accent_bar}
                            subtitle={card.subtitle}
                            footerNote={card.footer_note}
                            logoPosition={card.logo_position}
                            logoSource={card.logo_source}
                            customLogoUrl={card.custom_logo_url}
                            accentColor={card.accent_color}
                            printSize={card.print_size}
                            showOrgName={card.show_org_name}
                            showSlogan={card.show_slogan}
                            showPhone={card.show_phone}
                            qrSvg={effectiveSvg}
                            qrSvgHigh={effectiveSvgHigh}
                            branding={branding}
                        />
                    ) : (
                        <div
                            className="rounded-xl border bg-white p-4 shadow-xs [&_svg]:size-60"
                            aria-label={`QR code for ${displayFormName}`}
                            dangerouslySetInnerHTML={{ __html: qrSvg }}
                        />
                    )}

                    <div className="flex w-full items-center gap-2 rounded-lg border border-dashed bg-muted/40 px-3 py-2">
                        <span className="min-w-0 flex-1 text-xs break-all text-muted-foreground">
                            {url}
                        </span>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleCopy}
                            className="shrink-0"
                        >
                            {copied ? (
                                <Check aria-hidden="true" />
                            ) : (
                                <Copy aria-hidden="true" />
                            )}
                            <span>{copied ? 'Copied' : 'Copy'}</span>
                        </Button>
                    </div>
                </div>

                <DialogFooter className="flex-col gap-2 sm:flex-row">
                    <Button
                        type="button"
                        variant="outline"
                        disabled={exporting}
                        onClick={() => void handleDownload()}
                        className="w-full sm:w-auto"
                    >
                        {exporting ? (
                            <Loader2
                                aria-hidden="true"
                                className="animate-spin"
                            />
                        ) : (
                            <Download aria-hidden="true" />
                        )}
                        <span>
                            {card && branding ? 'Download PNG' : 'Download SVG'}
                        </span>
                    </Button>
                    {studioData?.print_url && (
                        <Button asChild className="w-full sm:w-auto">
                            <a
                                href={studioData.print_url}
                                target="_blank"
                                rel="noreferrer"
                            >
                                <Printer aria-hidden="true" />
                                <span>Print Standee</span>
                            </a>
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
