import { QrCode, Wifi } from 'lucide-react';
import { formatPhPhoneDisplay } from '@/lib/format-phone';
import { cn } from '@/lib/utils';

export type QrCardType =
    'intake' | 'booking' | 'payment' | 'link' | 'wifi' | 'custom';
export type QrLogoPosition =
    'top_center' | 'top_left' | 'center_qr' | 'both' | 'hidden';
export type QrLogoSource = 'organization' | 'custom';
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
    title?: string | null;
    badgeLabel?: string | null;
    showBadge?: boolean;
    showAccentBar?: boolean;
    subtitle?: string | null;
    footerNote?: string | null;
    logoPosition: QrLogoPosition;
    logoSource?: QrLogoSource;
    customLogoUrl?: string | null;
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
    booking: 'Book Online',
    payment: 'Scan to Pay',
    link: 'Quick Link',
    wifi: 'Guest Wi-Fi',
    custom: 'Scan Me',
};

const PRINT_SIZE_CLASS: Record<QrPrintSize, string> = {
    a6: 'max-w-[340px]',
    a5: 'max-w-[390px]',
    a4: 'max-w-[440px]',
};

export function QrCardPreview({
    type,
    title,
    badgeLabel,
    showBadge = true,
    showAccentBar = true,
    subtitle,
    footerNote,
    logoPosition,
    logoSource = 'organization',
    customLogoUrl,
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

    const resolvedLogoUrl =
        logoSource === 'custom' && customLogoUrl
            ? customLogoUrl
            : branding.logo_url;
    const activeLogoPosition: QrLogoPosition = resolvedLogoUrl
        ? logoPosition
        : 'hidden';
    const showHeaderTopCenter =
        activeLogoPosition === 'top_center' || activeLogoPosition === 'both';
    const showHeaderTopLeft = activeLogoPosition === 'top_left';
    const showCenterLogo =
        (activeLogoPosition === 'center_qr' || activeLogoPosition === 'both') &&
        Boolean(resolvedLogoUrl);

    const sloganText =
        showSlogan && branding.slogan?.trim() ? branding.slogan.trim() : null;
    const phoneText =
        showPhone && branding.phone?.trim()
            ? formatPhPhoneDisplay(branding.phone.trim())
            : null;
    const titleText = title?.trim() || null;
    const subtitleText = subtitle?.trim() || null;
    const footerText = footerNote?.trim() || null;
    const badgeText = showBadge
        ? badgeLabel?.trim() || TYPE_LABELS[type]
        : null;

    const hasHeader =
        showHeaderTopCenter ||
        showHeaderTopLeft ||
        showOrgName ||
        Boolean(sloganText) ||
        Boolean(badgeText) ||
        Boolean(titleText) ||
        Boolean(subtitleText);

    const hasFooter = Boolean(footerText) || Boolean(phoneText);

    const svgToRender = showCenterLogo ? qrSvgHigh || qrSvg || '' : qrSvg || '';

    return (
        <div
            className={cn(
                'mx-auto flex w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-sm',
                !printMode && PRINT_SIZE_CLASS[printSize],
                printMode && 'rounded-none border-slate-300 shadow-none',
                className,
            )}
            style={{
                minHeight: printMode
                    ? '100%'
                    : hasHeader || hasFooter
                      ? '440px'
                      : '320px',
            }}
        >
            {/* Optional top accent bar */}
            {showAccentBar && (
                <div
                    className="h-2.5 w-full shrink-0 [print-color-adjust:exact]"
                    style={{ backgroundColor: safeColor }}
                />
            )}

            <div
                className={cn(
                    'flex flex-1 flex-col items-center px-6 py-6 text-center',
                    hasHeader || hasFooter
                        ? 'justify-between gap-4'
                        : 'justify-center',
                )}
            >
                {/* Header / Branding (collapses cleanly when empty) */}
                {hasHeader && (
                    <div className="flex w-full flex-col items-center gap-2.5">
                        {showHeaderTopCenter && resolvedLogoUrl && (
                            <img
                                src={resolvedLogoUrl}
                                alt={branding.name}
                                className="h-14 w-auto max-w-[180px] object-contain"
                            />
                        )}

                        {showHeaderTopLeft && resolvedLogoUrl ? (
                            <div className="flex w-full items-center gap-3 text-left">
                                <img
                                    src={resolvedLogoUrl}
                                    alt={branding.name}
                                    className="h-12 w-auto max-w-[110px] shrink-0 object-contain"
                                />
                                {(showOrgName || sloganText) && (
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
                                )}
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

                        {badgeText && (
                            <span
                                className="inline-flex items-center rounded-full px-3 py-0.5 text-[11px] font-semibold tracking-wide text-white uppercase [print-color-adjust:exact]"
                                style={{ backgroundColor: safeColor }}
                            >
                                {badgeText}
                            </span>
                        )}

                        {(titleText || subtitleText) && (
                            <div className="space-y-1">
                                {titleText && (
                                    <h2 className="text-xl leading-tight font-bold text-slate-900">
                                        {titleText}
                                    </h2>
                                )}
                                {subtitleText && (
                                    <p className="mx-auto max-w-[260px] text-xs leading-relaxed text-slate-600">
                                        {subtitleText}
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* QR Block */}
                <div className="relative flex items-center justify-center rounded-2xl border-2 border-slate-100 bg-white p-3.5 shadow-xs [print-color-adjust:exact]">
                    {svgToRender ? (
                        <div className="relative size-48">
                            <div
                                className="size-full [&>svg]:h-full [&>svg]:w-full"
                                dangerouslySetInnerHTML={{
                                    __html: svgToRender,
                                }}
                            />
                            {showCenterLogo && resolvedLogoUrl && (
                                <div
                                    data-qr-center-logo="true"
                                    className="pointer-events-none absolute inset-0 m-auto flex h-[20%] w-[20%] items-center justify-center rounded-lg border border-slate-200/90 bg-white p-1 shadow-xs [print-color-adjust:exact]"
                                >
                                    <img
                                        src={resolvedLogoUrl}
                                        alt=""
                                        className="h-full w-full object-contain"
                                    />
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="flex size-48 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-400">
                            <QrCode className="size-10" />
                            <span className="px-4 text-xs">
                                Save card to render live QR
                            </span>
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

                {/* Footer (collapses cleanly when empty) */}
                {hasFooter && (
                    <div className="flex w-full flex-col items-center gap-1 border-t border-slate-100 pt-3">
                        {footerText && (
                            <p className="text-xs font-medium text-slate-700">
                                {footerText}
                            </p>
                        )}
                        {phoneText && (
                            <p className="text-[11px] text-slate-500 tabular-nums">
                                {phoneText}
                            </p>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
