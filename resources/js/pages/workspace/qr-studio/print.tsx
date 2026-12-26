import { Head } from '@inertiajs/react';
import { ArrowLeft, Download, Loader2, Printer } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
    QrCardPreview,
    type QrCardBranding,
    type QrCardType,
    type QrLogoPosition,
    type QrLogoSource,
    type QrPrintSize,
} from '@/components/qr-card-preview';
import { Button } from '@/components/ui/button';
import { exportQrPng } from '@/lib/export-qr-png';

type PrintQrCardProps = {
    card: {
        id: string;
        type: QrCardType;
        title: string | null;
        badge_label: string | null;
        show_badge: boolean;
        show_accent_bar: boolean;
        subtitle: string | null;
        footer_note: string | null;
        wifi_ssid: string | null;
        wifi_password: string | null;
        wifi_security: string | null;
        logo_position: QrLogoPosition;
        logo_source: QrLogoSource;
        custom_logo_url: string | null;
        accent_color: string;
        print_size: QrPrintSize;
        show_org_name: boolean;
        show_slogan: boolean;
        show_phone: boolean;
        qr_svg: string;
        qr_svg_high: string;
    };
    branding: QrCardBranding;
};

const SIZE_MM: Record<QrPrintSize, { width: string; height: string }> = {
    a6: { width: '105mm', height: '148mm' },
    a5: { width: '148mm', height: '210mm' },
    a4: { width: '210mm', height: '297mm' },
};

const SIZE_LABELS: Record<QrPrintSize, string> = {
    a6: 'A6 Desk Standee (105 × 148 mm)',
    a5: 'A5 Counter Card (148 × 210 mm)',
    a4: 'A4 Wall Poster (210 × 297 mm)',
};

export default function QrStudioPrint({ card, branding }: PrintQrCardProps) {
    const [exportingPng, setExportingPng] = useState(false);
    const dims = SIZE_MM[card.print_size] ?? SIZE_MM.a6;
    const displayTitle =
        card.title?.trim() || card.badge_label?.trim() || 'QR Standee';

    const resolvedLogoUrl =
        card.logo_source === 'custom' && card.custom_logo_url
            ? card.custom_logo_url
            : branding.logo_url;
    const hasCenterLogo =
        (card.logo_position === 'center_qr' || card.logo_position === 'both') &&
        Boolean(resolvedLogoUrl);

    const handleDownloadPng = async () => {
        setExportingPng(true);
        try {
            await exportQrPng({
                qrSvg: hasCenterLogo
                    ? card.qr_svg_high || card.qr_svg
                    : card.qr_svg,
                logoUrl: hasCenterLogo ? resolvedLogoUrl : null,
                filename: displayTitle,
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
        <div className="min-h-dvh bg-slate-100 text-slate-900 print:bg-white">
            <Head title={`Print — ${displayTitle}`} />

            <style>{`
                @page {
                    size: ${dims.width} ${dims.height};
                    margin: 0;
                }
                @media print {
                    * {
                        -webkit-print-color-adjust: exact !important;
                        print-color-adjust: exact !important;
                    }
                    html, body {
                        margin: 0 !important;
                        padding: 0 !important;
                        background: #ffffff !important;
                    }
                    .qr-print-sheet {
                        width: ${dims.width} !important;
                        height: ${dims.height} !important;
                        margin: 0 !important;
                        box-shadow: none !important;
                    }
                }
            `}</style>

            {/* Toolbar (hidden when printing) */}
            <div className="sticky top-0 z-10 border-b border-slate-200 bg-white px-4 py-3 print:hidden">
                <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
                        onClick={() => window.history.back()}
                    >
                        <ArrowLeft aria-hidden="true" className="size-4" />
                        <span>Back to QR Studio</span>
                    </Button>

                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                        <span className="text-xs text-slate-600">
                            {SIZE_LABELS[card.print_size]}
                        </span>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={exportingPng}
                            className="border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
                            onClick={() => void handleDownloadPng()}
                        >
                            {exportingPng ? (
                                <Loader2
                                    aria-hidden="true"
                                    className="size-4 animate-spin"
                                />
                            ) : (
                                <Download
                                    aria-hidden="true"
                                    className="size-4"
                                />
                            )}
                            <span>Download PNG</span>
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={() => window.print()}
                        >
                            <Printer aria-hidden="true" className="size-4" />
                            <span>Print / Save PDF</span>
                        </Button>
                    </div>
                </div>
            </div>

            {/* Standee Canvas */}
            <div className="flex items-center justify-center p-6 sm:p-10 print:p-0">
                <div
                    className="qr-print-sheet bg-white shadow-md"
                    style={{
                        width: dims.width,
                        minHeight: dims.height,
                    }}
                >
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
                        wifiSsid={card.wifi_ssid}
                        wifiPassword={card.wifi_password}
                        wifiSecurity={card.wifi_security}
                        qrSvg={card.qr_svg}
                        qrSvgHigh={card.qr_svg_high}
                        branding={branding}
                        printMode
                    />
                </div>
            </div>
        </div>
    );
}
