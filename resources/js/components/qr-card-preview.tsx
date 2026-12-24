import { QrCode, Wifi } from 'lucide-react';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { cn } from '@/lib/utils';

export type QrCardType = 'intake' | 'payment' | 'link' | 'wifi';
export type QrLogoPosition = 'top_center' | 'top_left' | 'center_qr' | 'hidden';
export type QrPrintSize = 'a6' | 'a5' | 'a4';

export type QrCardBranding = {
    name: string;
    logo_url: string | null;
    logo_thumb_url: string | null;
    slogan: string | null;
    display_settings: {
        show_slogan_on_intake: boolean;
        show_slogan_on_qr: boolean;
        show_slogan_on_prints: boolean;
        show_slogan_in_sidebar: boolean;
    };
    phone: string | null;
    address: string | null;
};

export type QrCardPreviewProps = {
    type: QrCardType;
    title: string;
    subtitle?: string | null;
    footerNote?: string | null;
    logoPosition: QrLogoPosition;
    accentColor: string;
    printSize: QrPrintSize;
    showOrgName: boolean;
    showSlogan: boolean;
    showPhone: boolean;
    wifiSsid?: string | null;
    wifiPassword?: string | null;
    wifiSecurity?: string | null;
    qrSvg?: string | null;
    qrSvgHigh?: string | null;
    branding: QrCardBranding;
    className?: string;
    printMode?: boolean;
};

const TYPE_LABELS: Record<QrCardType, string> = {
    intake: 'Intake Form',
    payment: 'Scan to Pay',
    link: 'Quick Link',
    wifi: 'Guest Wi-Fi',
};

const PRINT_SIZE_CLASS: Record<QrPrintSize, string> = {
    a6: 'max-w-[340px]',
    a5: 'max-w-[390px]',
    a4: 'max-w-[440px]',
};

export function QrCardPreview({
    type,
    title,
    subtitle,
    footerNote,
    logoPosition,
    accentColor,
    printSize,
    showOrgName,
    showSlogan,
    showPhone,
    wifiSsid,
    wifiPassword,
    wifiSecurity,
    qrSvg,
    qrSvgHigh,
    branding,
    className,
    printMode = false,
}: QrCardPreviewProps) {
    const safeColor = /^#[0-9a-fA-F]{6}$/.test(accentColor)
        ? accentColor
        : '#0f766e';
    const hasLogo = Boolean(branding.logo_url);
    const activeLogoPosition: QrLogoPosition = hasLogo
        ? logoPosition
        : 'hidden';
    const sloganText =
        showSlogan && branding.slogan?.trim() ? branding.slogan.trim() : null;
    const phoneText =
        showPhone && branding.phone?.trim()
            ? formatPhPhoneDisplay(branding.phone.trim())
            : null;
    const svgToRender =
        activeLogoPosition === 'center_qr'
            ? qrSvgHigh || qrSvg || ''
            : qrSvg || '';

    return (
        <div
            className={cn(
                'mx-auto flex w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-sm',
                !printMode && PRINT_SIZE_CLASS[printSize],
                printMode && 'rounded-none border-slate-300 shadow-none',
                className,
            )}
            style={{ minHeight: printMode ? '100%' : '460px' }}
        >
            {/* Top accent bar */}
            <div
                className="h-2.5 w-full shrink-0"
                style={{ backgroundColor: safeColor }}
            />

            <div className="flex flex-1 flex-col items-center justify-between gap-4 px-6 py-6 text-center">
                {/* Header / Branding */}
                <div className="flex w-full flex-col items-center gap-2.5">
                    {activeLogoPosition === 'top_center' &&
                        branding.logo_url && (
                            <img
                                src={branding.logo_url}
                                alt={branding.name}
                                className="h-14 w-auto max-w-[180px] object-contain"
                            />
                        )}

                    {activeLogoPosition === 'top_left' && branding.logo_url ? (
                        <div className="flex w-full items-center gap-3 text-left">
                            <img
                                src={branding.logo_url}
                                alt={branding.name}
                                className="h-12 w-auto max-w-[110px] shrink-0 object-contain"
                            />
                            <div className="min-w-0 flex-1">
                                {showOrgName && (
                                    <p className="truncate text-sm font-bold text-slate-900">
                                        {branding.name}
                                    </p>
                                )}
                                {sloganText && (
                                    <p className="truncate text-xs text-slate-500 italic">
                                        {sloganText}
                                    </p>
                                )}
                            </div>
                        </div>
                    ) : (
                        <>
                            {showOrgName && (
                                <p className="text-sm font-bold tracking-tight text-slate-900">
                                    {branding.name}
                                </p>
                            )}
                            {sloganText && (
                                <p className="-mt-1.5 text-xs text-slate-500 italic">
                                    {sloganText}
                                </p>
                            )}
                        </>
                    )}

                    <span
                        className="inline-flex items-center rounded-full px-3 py-0.5 text-[11px] font-semibold tracking-wide text-white uppercase"
                        style={{ backgroundColor: safeColor }}
                    >
                        {TYPE_LABELS[type]}
                    </span>

                    <div className="space-y-1">
                        <h2 className="text-xl leading-tight font-bold text-slate-900">
                            {title.trim() || 'Untitled QR Card'}
                        </h2>
                        {subtitle?.trim() && (
                            <p className="mx-auto max-w-[260px] text-xs leading-relaxed text-slate-600">
                                {subtitle.trim()}
                            </p>
                        )}
                    </div>
                </div>

                {/* QR Block */}
                <div className="relative flex items-center justify-center rounded-2xl border-2 border-slate-100 bg-white p-3.5 shadow-xs">
                    {svgToRender ? (
                        <div
                            className="size-48 [&>svg]:h-full [&>svg]:w-full"
                            dangerouslySetInnerHTML={{ __html: svgToRender }}
                        />
                    ) : (
                        <div className="flex size-48 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-400">
                            <QrCode className="size-10" />
                            <span className="px-4 text-xs">
                                Save card to render live QR
                            </span>
                        </div>
                    )}

                    {activeLogoPosition === 'center_qr' &&
                        branding.logo_url &&
                        svgToRender && (
                            <div className="pointer-events-none absolute flex size-10 items-center justify-center rounded-lg border border-slate-200 bg-white p-1 shadow-xs">
                                <img
                                    src={branding.logo_url}
                                    alt=""
                                    className="h-full w-full object-contain"
                                />
                            </div>
                        )}
                </div>

                {/* Optional Wi-Fi Credentials */}
                {type === 'wifi' && wifiSsid?.trim() && (
                    <div className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-xs">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                            <Wifi className="size-3.5 text-slate-500" />
                            <span>Network: {wifiSsid.trim()}</span>
                        </div>
                        {wifiSecurity !== 'nopass' && wifiPassword?.trim() && (
                            <p className="mt-1 font-mono text-slate-700">
                                Password: <strong>{wifiPassword.trim()}</strong>
                            </p>
                        )}
                    </div>
                )}

                {/* Footer */}
                <div className="flex w-full flex-col items-center gap-1 border-t border-slate-100 pt-3">
                    {footerNote?.trim() && (
                        <p className="text-xs font-medium text-slate-700">
                            {footerNote.trim()}
                        </p>
                    )}
                    {phoneText && (
                        <p className="text-[11px] text-slate-500 tabular-nums">
                            {phoneText}
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}
