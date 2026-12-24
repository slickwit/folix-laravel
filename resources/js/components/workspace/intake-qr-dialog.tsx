import { Check, Copy, Download, Printer } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { useWorkspaceOrganization } from '@/hooks/use-workspace-organization';

type IntakeQrDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    url: string;
    qrSvg: string;
    formName?: string | null;
};

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function IntakeQrDialog({
    open,
    onOpenChange,
    url,
    qrSvg,
    formName,
}: IntakeQrDialogProps) {
    const { organization } = useWorkspaceOrganization();
    const [copied, setCopied] = useState(false);

    const orgName = organization?.name ?? 'Folix';
    const showSloganOnQr =
        organization?.displaySettings?.show_slogan_on_qr ?? true;
    const orgSlogan = showSloganOnQr
        ? organization?.slogan?.trim() || null
        : null;
    const orgLogoUrl = organization?.logoUrl || null;
    const orgLogoPreviewUrl =
        organization?.logoHeaderUrl || organization?.logoUrl || null;
    const fileSlug = organization?.slug ?? 'folix';
    const displayFormName = formName ?? 'Intake Form';

    const handleCopy = async () => {
        if (!navigator.clipboard) {
            return;
        }

        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
    };

    const handleDownload = () => {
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

    const handlePrint = () => {
        const printWindow = window.open('', '_blank', 'width=640,height=800');

        if (!printWindow) {
            return;
        }

        const safeOrgName = escapeHtml(orgName);
        const safeOrgSlogan = orgSlogan ? escapeHtml(orgSlogan) : null;
        const safeFormName = escapeHtml(displayFormName);
        const safeUrl = escapeHtml(url);
        const safeOrgLogoUrl = orgLogoUrl ? escapeHtml(orgLogoUrl) : null;
        const logoUrl = escapeHtml(
            `${window.location.origin}/images/folix-logo.png`,
        );

        printWindow.document.open();
        printWindow.document.write(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeOrgName} — Intake QR Standee</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #ffffff;
      color: #1c252e;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      padding: 32px;
    }
    .standee {
      width: 100%;
      max-width: 420px;
      border: 2px solid #e5e7eb;
      border-top: 6px solid #00a76f;
      border-radius: 24px;
      padding: 40px 32px 28px;
      text-align: center;
    }
    .org-logo {
      max-width: 180px;
      max-height: 72px;
      object-fit: contain;
      border-radius: 10px;
      margin: 0 auto 14px;
      display: block;
    }
    h1 { margin: 0 0 6px; font-size: 24px; font-weight: 700; }
    .slogan { margin: 0 0 8px; font-size: 13px; color: #475569; font-style: italic; }
    .subtitle { margin: 0 0 24px; font-size: 14px; color: #637381; }
    .qr {
      display: inline-flex;
      padding: 16px;
      border: 1px dashed #cbd5e1;
      border-radius: 16px;
      background: #ffffff;
    }
    .qr svg { width: 240px; height: 240px; display: block; }
    .scan-label { margin: 22px 0 6px; font-size: 18px; font-weight: 600; color: #007867; }
    .url { margin: 0 0 28px; font-size: 11px; color: #637381; word-break: break-all; }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: #637381;
      border-top: 1px dashed #e5e7eb;
      padding-top: 16px;
      width: 100%;
      justify-content: center;
    }
    .brand img { height: 22px; width: auto; }
    @media print {
      body { padding: 0; }
      .standee { border-color: #cbd5e1; }
    }
  </style>
</head>
<body>
  <div class="standee">
    ${safeOrgLogoUrl ? `<img class="org-logo" src="${safeOrgLogoUrl}" alt="${safeOrgName} logo" />` : ''}
    <h1>${safeOrgName}</h1>
    ${safeOrgSlogan ? `<p class="slogan">${safeOrgSlogan}</p>` : ''}
    <p class="subtitle">${safeFormName}</p>
    <div class="qr">${qrSvg}</div>
    <p class="scan-label">Scan to Check In</p>
    <p class="url">${safeUrl}</p>
    <div class="brand">
      <img src="${logoUrl}" alt="Folix" />
      <span>Powered by Folix</span>
    </div>
  </div>
</body>
</html>`);
        printWindow.document.close();
        printWindow.focus();
        printWindow.print();
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md">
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
                </DialogHeader>

                <div className="flex flex-col items-center gap-4">
                    {(orgLogoPreviewUrl || orgSlogan) && (
                        <div className="flex flex-col items-center gap-2 text-center">
                            {orgLogoPreviewUrl && (
                                <img
                                    src={orgLogoPreviewUrl}
                                    alt={`${orgName} logo`}
                                    className="h-12 max-w-40 rounded-xl border border-border/70 bg-white object-contain p-1 shadow-xs"
                                />
                            )}
                            <div className="space-y-0.5">
                                <p className="text-sm font-semibold text-foreground">
                                    {orgName}
                                </p>
                                {orgSlogan && (
                                    <p className="text-xs text-muted-foreground">
                                        {orgSlogan}
                                    </p>
                                )}
                            </div>
                        </div>
                    )}

                    <div
                        className="rounded-xl border bg-white p-4 shadow-xs [&_svg]:size-60"
                        aria-label={`QR code for ${displayFormName}`}
                        dangerouslySetInnerHTML={{ __html: qrSvg }}
                    />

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
                        onClick={handleDownload}
                        className="w-full sm:w-auto"
                    >
                        <Download aria-hidden="true" />
                        <span>Download SVG</span>
                    </Button>
                    <Button
                        type="button"
                        onClick={handlePrint}
                        className="w-full sm:w-auto"
                    >
                        <Printer aria-hidden="true" />
                        <span>Print Standee</span>
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
