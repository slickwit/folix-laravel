export type ExportQrPngOptions = {
    qrSvg: string;
    logoUrl?: string | null;
    filename: string;
};

function sanitizeFilename(raw: string): string {
    const cleaned = raw
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, '-')
        .replace(/^-+|-+$/g, '');

    return cleaned || 'folix-qr-card';
}

function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () =>
            reject(new Error('Could not load image for export.'));
        img.src = src;
    });
}

function blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                resolve(reader.result);
            } else {
                reject(new Error('Could not read logo data for export.'));
            }
        };
        reader.onerror = () =>
            reject(new Error('Could not read logo data for export.'));
        reader.readAsDataURL(blob);
    });
}

function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
): void {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
}

export async function exportQrPng({
    qrSvg,
    logoUrl,
    filename,
}: ExportQrPngOptions): Promise<void> {
    if (!qrSvg.trim()) {
        throw new Error('Save this QR card first before downloading a PNG.');
    }

    const canvasSize = 1024;
    const quietZone = 64;
    const qrSize = canvasSize - quietZone * 2; // 896px

    const canvas = document.createElement('canvas');
    canvas.width = canvasSize;
    canvas.height = canvasSize;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('Canvas export is not supported in this browser.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasSize, canvasSize);

    const qrBlob = new Blob([qrSvg], { type: 'image/svg+xml;charset=utf-8' });
    const qrObjectUrl = URL.createObjectURL(qrBlob);
    let outputObjectUrl: string | null = null;

    try {
        const qrImage = await loadImage(qrObjectUrl);
        ctx.drawImage(qrImage, quietZone, quietZone, qrSize, qrSize);

        if (logoUrl) {
            const response = await fetch(logoUrl, {
                credentials: 'same-origin',
            });

            if (!response.ok) {
                throw new Error('Could not fetch the center logo for export.');
            }

            const logoBlob = await response.blob();
            const logoDataUrl = await blobToDataUrl(logoBlob);
            const logoImage = await loadImage(logoDataUrl);

            // Size backing plate to 20% of QR width/height for Level H scan reliability.
            const plateSize = Math.round(qrSize * 0.2);
            const plateX = Math.round(quietZone + (qrSize - plateSize) / 2);
            const plateY = Math.round(quietZone + (qrSize - plateSize) / 2);

            drawRoundedRect(ctx, plateX, plateY, plateSize, plateSize, 20);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#e2e8f0';
            ctx.stroke();

            const innerPadding = 16;
            const maxLogoSize = plateSize - innerPadding * 2;
            const natW = logoImage.naturalWidth || 1;
            const natH = logoImage.naturalHeight || 1;
            const scale = Math.min(maxLogoSize / natW, maxLogoSize / natH);
            const drawW = natW * scale;
            const drawH = natH * scale;
            const drawX = plateX + (plateSize - drawW) / 2;
            const drawY = plateY + (plateSize - drawH) / 2;

            ctx.drawImage(logoImage, drawX, drawY, drawW, drawH);
        }

        const pngBlob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/png'),
        );

        if (!pngBlob) {
            throw new Error('Failed to generate PNG image.');
        }

        outputObjectUrl = URL.createObjectURL(pngBlob);
        const anchor = document.createElement('a');
        anchor.href = outputObjectUrl;
        anchor.download = `${sanitizeFilename(filename)}.png`;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
    } finally {
        URL.revokeObjectURL(qrObjectUrl);
        if (outputObjectUrl) {
            URL.revokeObjectURL(outputObjectUrl);
        }
    }
}
